import hashlib
import os
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import bcrypt
from dotenv import load_dotenv
from fastapi import Depends, HTTPException, Request, Response, status
import jwt
from sqlalchemy import update
from sqlalchemy.orm import Session

from database.db import get_db
from database.models import AccountStatusEvent, RefreshToken, User

load_dotenv()

# passlib's CryptContext is broken against bcrypt>=4.0 (reads a removed
# __about__.__version__ attr) — call bcrypt directly instead. See
# spec.md PostgreSQL migration notes.
JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY")
JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 30
REFRESH_TOKEN_EXPIRE_DAYS = 30


def _parse_bool_env(name: str, default: str) -> bool:
    return os.getenv(name, default).strip().lower() == "true"


COOKIE_SECURE = _parse_bool_env("COOKIE_SECURE", "false")

if not JWT_SECRET_KEY or len(JWT_SECRET_KEY.encode("utf-8")) < 32:
    raise RuntimeError(
        "JWT_SECRET_KEY missing or too short (<32 bytes) in backend/.env — "
        'generate one with: python -c "import secrets; print(secrets.token_hex(32))"'
    )


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str | None) -> bool:
    if not hashed_password:
        return False
    return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_password.encode("utf-8"))


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def admin_user_ids() -> frozenset[int]:
    configured = os.getenv("ADMIN_USER_IDS", "").strip()
    if not configured:
        return frozenset()
    ids = [item.strip() for item in configured.split(",")]
    if any(not item.isascii() or not item.isdecimal() or len(item) > 10
           or not 1 <= int(item) <= 2147483647 for item in ids):
        raise RuntimeError("ADMIN_USER_IDS must contain positive database IDs")
    return frozenset(map(int, ids))


def is_admin_user(user_id: int) -> bool:
    return user_id in admin_user_ids()


def _create_token(user_id: int, token_type: str, expires_delta: timedelta, session_version: int) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "type": token_type,
        "sv": session_version,
        "iat": now,
        "exp": now + expires_delta,
        "jti": uuid4().hex,
    }
    return jwt.encode(payload, JWT_SECRET_KEY, algorithm=JWT_ALGORITHM)


def create_access_token(user_id: int, session_version: int = 0) -> str:
    return _create_token(user_id, "access", timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES), session_version)


def create_refresh_token(user_id: int, session_version: int = 0) -> str:
    return _create_token(user_id, "refresh", timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS), session_version)


def _decode_token(token: str, expected_type: str) -> dict | None:
    """Decode and validate a JWT. Returns the subject, JTI and session version on
    success, or None on ANY validation failure — never raises, so callers
    turn every failure into a 401 uniformly."""
    try:
        payload = jwt.decode(token, JWT_SECRET_KEY, algorithms=[JWT_ALGORITHM])
    except jwt.PyJWTError:
        return None
    if payload.get("type") != expected_type:
        return None
    jti = payload.get("jti")
    if not jti:
        return None
    try:
        user_id = int(payload.get("sub"))
    except (TypeError, ValueError):
        return None
    version = payload.get("sv", 0)
    if type(version) is not int or version < 0:
        return None
    return {"user_id": user_id, "jti": jti, "session_version": version}


def _latest_suspension(db: Session, user_id: int) -> AccountStatusEvent | None:
    return (db.query(AccountStatusEvent).filter_by(target_user_id=user_id, new_status="suspended")
            .order_by(AccountStatusEvent.id.desc()).first())


def _suspended_account(reason: str | None) -> HTTPException:
    return HTTPException(403, detail={"code": "account_suspended", "reason": reason},
                         headers={"Cache-Control": "no-store"})


def check_account_session(db: Session, user: User | None, version: int) -> None:
    if user is not None and user.account_status == "suspended" and version in (
        user.session_version, user.session_version - 1
    ):
        event = _latest_suspension(db, user.id)
        raise _suspended_account(event.reason if event else None)
    if user is None or user.account_status != "active" or user.session_version != version:
        raise HTTPException(401, detail="Could not validate credentials")


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    token = request.cookies.get("access_token")
    unauthorized = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
    )
    if not token:
        raise unauthorized
    claims = _decode_token(token, expected_type="access")
    if claims is None:
        raise unauthorized
    user = db.get(User, claims["user_id"])
    check_account_session(db, user, claims["session_version"])
    return user


def set_auth_cookies(response: Response, access_token: str, refresh_token: str) -> None:
    response.set_cookie(
        key="access_token",
        value=access_token,
        max_age=ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        httponly=True,
        samesite="lax",
        secure=COOKIE_SECURE,
        path="/api",
    )
    response.set_cookie(
        key="refresh_token",
        value=refresh_token,
        max_age=REFRESH_TOKEN_EXPIRE_DAYS * 24 * 60 * 60,
        httponly=True,
        samesite="lax",
        secure=COOKIE_SECURE,
        path="/api/auth",
    )


def clear_auth_cookies(response: Response) -> None:
    response.delete_cookie("access_token", path="/api")
    response.delete_cookie("refresh_token", path="/api/auth")


def rotate_refresh_token(db: Session, raw_refresh_token: str) -> tuple[str, str] | None:
    """Atomically rotate a refresh token. Returns (new_access, new_refresh)
    on success, or None if the token is invalid/expired/already used. The
    compare-and-set UPDATE (revoked_at IS NULL AND expires_at > now) is
    what makes this safe under concurrent requests — not merely wrapping
    it in a transaction."""
    claims = _decode_token(raw_refresh_token, expected_type="refresh")
    if claims is None:
        return None

    user = db.get(User, claims["user_id"], with_for_update=True, populate_existing=True)
    if user is not None and user.account_status == "suspended" and claims["session_version"] == user.session_version - 1:
        event = _latest_suspension(db, user.id)
        # The status transition timestamps its event and outstanding refresh tokens together.
        revoked_by_suspension = event is not None and db.query(RefreshToken.id).filter(
            RefreshToken.user_id == user.id,
            RefreshToken.token_hash == hash_token(raw_refresh_token),
            RefreshToken.expires_at > datetime.now(timezone.utc),
            RefreshToken.revoked_at == event.created_at,
        ).first() is not None
        error = _suspended_account(event.reason) if revoked_by_suspension else None
        db.rollback()
        if error is not None:
            raise error
        return None
    if user is None or user.account_status != "active" or user.session_version != claims["session_version"]:
        db.rollback()
        return None
    now = datetime.now(timezone.utc)
    token_hash = hash_token(raw_refresh_token)
    result = db.execute(
        update(RefreshToken)
        .where(
            RefreshToken.token_hash == token_hash,
            RefreshToken.user_id == user.id,
            RefreshToken.revoked_at.is_(None),
            RefreshToken.expires_at > now,
        )
        .values(revoked_at=now)
        .returning(RefreshToken.user_id)
    )
    row = result.first()
    if row is None:
        db.rollback()
        return None

    user_id = row[0]
    new_access = create_access_token(user_id, user.session_version)
    new_refresh = create_refresh_token(user_id, user.session_version)
    db.add(
        RefreshToken(
            user_id=user_id,
            token_hash=hash_token(new_refresh),
            expires_at=now + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS),
        )
    )
    db.commit()
    return new_access, new_refresh


def revoke_refresh_token(db: Session, raw_refresh_token: str) -> None:
    """Best-effort revoke for logout. Never raises for a bad/missing/
    already-revoked token (hashing works on the raw string regardless of
    whether it's a valid JWT) — only a genuine DB failure propagates, and
    the caller (main.py's /logout) decides how to respond to that."""
    token_hash = hash_token(raw_refresh_token)
    db.execute(
        update(RefreshToken)
        .where(RefreshToken.token_hash == token_hash, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=datetime.now(timezone.utc))
    )
    db.commit()

"""Read and change ordinary accounts using the server's configured administrator IDs."""
from datetime import datetime, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy import or_, select, update
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from auth import admin_user_ids, get_current_user, is_admin_user
from csrf import verify_same_origin
from database.db import get_db
from database.models import AccountStatusEvent, RefreshToken, User


def require_admin(user: User = Depends(get_current_user)) -> User:
    if not is_admin_user(user.id):
        raise HTTPException(403, "Administrator access required")
    return user


router = APIRouter(prefix="/api/admin/users", dependencies=[Depends(require_admin)])
ACCOUNT_FIELDS = (User.id, User.display_name, User.email, User.account_status, User.session_version)
HISTORY_PAGE_SIZE = 25
MAX_DATABASE_ID = 2147483647
UserID = Annotated[int, Path(ge=1, le=MAX_DATABASE_ID)]
BeforeID = Annotated[int | None, Query(ge=1, le=MAX_DATABASE_ID)]


class AccountStatusChange(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["active", "suspended"]
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500, pattern=r"^[^\x00]*$")]
    expected_version: Annotated[int, Field(strict=True, ge=0, le=MAX_DATABASE_ID)]


def account_query():
    return select(*ACCOUNT_FIELDS).where(User.id.not_in(admin_user_ids()))


@router.get("")
def list_accounts(
    q: str = Query("", max_length=254, pattern=r"^[^\x00]*$"), limit: int = Query(25, ge=1, le=100),
    before_id: BeforeID = None, db: Session = Depends(get_db),
):
    query = account_query()
    term = q.strip()
    if term:
        query = query.where(or_(User.email.icontains(term, autoescape=True),
                                User.display_name.icontains(term, autoescape=True)))
    if before_id is not None:
        query = query.where(User.id < before_id)
    rows = db.execute(query.order_by(User.id.desc()).limit(limit + 1)).mappings().all()
    return {"status": "success", "data": {
        "items": [dict(row) for row in rows[:limit]],
        "next_before_id": rows[limit - 1]["id"] if len(rows) > limit else None,
    }}


@router.get("/{user_id}")
def account_detail(
    user_id: UserID, before_event_id: BeforeID = None, db: Session = Depends(get_db),
):
    account = db.execute(account_query().where(User.id == user_id)).mappings().one_or_none()
    if account is None:
        raise HTTPException(404, "Account not found")
    query = (select(AccountStatusEvent, User.display_name, User.email)
             .join(User, User.id == AccountStatusEvent.actor_user_id)
             .where(AccountStatusEvent.target_user_id == user_id))
    if before_event_id is not None:
        query = query.where(AccountStatusEvent.id < before_event_id)
    rows = db.execute(query.order_by(AccountStatusEvent.id.desc()).limit(HISTORY_PAGE_SIZE + 1)).all()
    events = []
    for event, name, email in rows[:HISTORY_PAGE_SIZE]:
        timestamp = event.created_at
        if timestamp.tzinfo is None:
            timestamp = timestamp.replace(tzinfo=timezone.utc)  # SQLite stores UTC without its offset.
        events.append({
            "id": event.id, "actor_user_id": event.actor_user_id, "actor_display_name": name, "actor_email": email,
            "previous_status": event.previous_status, "new_status": event.new_status,
            "reason": event.reason, "created_at": timestamp.astimezone(timezone.utc),
        })
    return {"status": "success", "data": {
        **account, "events": events, "next_before_event_id": events[-1]["id"] if len(rows) > HISTORY_PAGE_SIZE else None,
    }}


@router.post("/{user_id}/status", dependencies=[Depends(verify_same_origin)])
def change_account_status(
    user_id: UserID, change: AccountStatusChange, actor: User = Depends(require_admin), db: Session = Depends(get_db),
):
    previous = "active" if change.status == "suspended" else "suspended"
    try:
        # The conditional UPDATE acquires the target user's write lock first. PostgreSQL
        # rechecks its conditions after waiting for a concurrent status/refresh/login lock.
        result = db.execute(
            update(User).where(User.id == user_id, User.id.not_in(admin_user_ids()),
                               User.session_version == change.expected_version, User.account_status == previous)
            .values(account_status=change.status, session_version=User.session_version + 1)
            .returning(*ACCOUNT_FIELDS)
        ).mappings().one_or_none()
        if result is None:
            if db.execute(account_query().where(User.id == user_id)).first() is None:
                raise HTTPException(404, "Account not found")
            raise HTTPException(409, "Reload the latest account status before confirming")
        now = datetime.now(timezone.utc)
        db.execute(update(RefreshToken).where(RefreshToken.user_id == user_id, RefreshToken.revoked_at.is_(None))
                   .values(revoked_at=now))
        db.add(AccountStatusEvent(target_user_id=user_id, actor_user_id=actor.id, previous_status=previous,
                                  new_status=change.status, reason=change.reason, created_at=now))
        db.commit()
    except SQLAlchemyError as error:
        db.rollback()
        raise HTTPException(500, "Could not save account status") from error
    except HTTPException:
        db.rollback()
        raise
    return {"status": "success", "data": dict(result)}

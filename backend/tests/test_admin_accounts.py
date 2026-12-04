import importlib.util
import os
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from queue import Queue
from unittest.mock import patch
from uuid import uuid4

from alembic.migration import MigrationContext
from alembic.operations import Operations
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, select, text
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from admin_accounts import AccountStatusChange, change_account_status
from auth import create_access_token, create_refresh_token, hash_password, hash_token, rotate_refresh_token
from database.db import get_db
from database.models import AccountStatusEvent, Base, GenerateHistory, RefreshToken, User, UserIngredient
from main import app


class AccountMigrationTests(unittest.TestCase):
    def test_existing_accounts_and_owned_rows_survive_migration(self):
        path = Path(__file__).resolve().parents[1] / "alembic/versions/20261203_admin_accounts.py"
        spec = importlib.util.spec_from_file_location("account_migration", path)
        migration = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(migration)
        self.assertEqual(migration.down_revision, "e2f3a4b5c6d7")
        engine = create_engine("sqlite://")
        self.addCleanup(engine.dispose)
        with engine.begin() as conn:
            conn.exec_driver_sql("PRAGMA foreign_keys = ON")
            conn.exec_driver_sql("CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT)")
            conn.exec_driver_sql("INSERT INTO users VALUES (1, 'a'), (2, 'b')")
            for table in ("user_ingredients", "generate_history"):
                conn.exec_driver_sql(f"CREATE TABLE {table} (id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id), name TEXT)")
                conn.exec_driver_sql(f"INSERT INTO {table} VALUES (9, 2, 'original')")
            with Operations.context(MigrationContext.configure(conn)):
                migration.upgrade()
            conn.exec_driver_sql("INSERT INTO users (id,email) VALUES (3, 'c')")
            self.assertEqual(conn.exec_driver_sql("SELECT * FROM users ORDER BY id").all(),
                             [(1, "a", "active", 0), (2, "b", "active", 0), (3, "c", "active", 0)])
            for table in ("user_ingredients", "generate_history"):
                self.assertEqual(conn.exec_driver_sql(f"SELECT * FROM {table}").all(), [(9, 2, "original")])
            self.assertEqual(inspect(conn).get_indexes("account_status_events")[0]["column_names"],
                             ["target_user_id", "id"])


class AdminAccountEndpointTests(unittest.TestCase):
    url = "/api/admin/users"
    origin = {"Origin": "http://127.0.0.1:5173"}

    def setUp(self):
        self.engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
        self.addCleanup(self.engine.dispose)
        tables = (User, AccountStatusEvent, RefreshToken, UserIngredient, GenerateHistory)
        Base.metadata.create_all(self.engine, tables=[model.__table__ for model in tables])
        with Session(self.engine) as db:
            db.add_all([
                User(id=1, email="admin@example.test", display_name="Administrator"),
                User(id=2, email="one@example.test", display_name="น้ำ"),
                User(id=3, email="two@example.test", display_name="น้ำ"),
                User(id=4, email="nobody@example.test"), User(id=5, email="private@example.test"),
            ])
            db.commit()

        def test_db():
            with Session(self.engine) as db:
                yield db

        self.enterContext(patch.dict(app.dependency_overrides, {get_db: test_db}))
        self.enterContext(patch.dict(os.environ, {"ADMIN_USER_IDS": "1,5"}))
        self.client = TestClient(app, raise_server_exceptions=False)
        self.addCleanup(self.client.close)

    def sign_in(self, user_id=1):
        self.client.cookies.set("access_token", create_access_token(user_id))

    def change(self, status="suspended", reason="  ตรวจสอบ  ", version=0, user_id=2):
        return self.client.post(f"{self.url}/{user_id}/status", headers=self.origin,
                                json={"status": status, "reason": reason, "expected_version": version})

    def test_every_route_requires_active_admin_and_disables_caching(self):
        for user_id, expected in [(None, 401), (3, 403)]:
            if user_id:
                self.sign_in(user_id)
            for result in (self.client.get(self.url), self.client.get(self.url + "/2"), self.change()):
                self.assertEqual(result.status_code, expected)
                self.assertEqual(result.headers["cache-control"], "no-store")
        self.sign_in()
        for target in (1, 5, 99):
            self.assertEqual(self.client.get(f"{self.url}/{target}").status_code, 404)
            self.assertEqual(self.change(user_id=target).status_code, 404)
        response = self.client.post(self.url + "/2/status",
                                    json={"status": "suspended", "reason": "x", "expected_version": 0})
        self.assertEqual(response.status_code, 403)
        with patch.dict(os.environ, {"ADMIN_USER_IDS": ""}):
            self.assertEqual(self.client.get(self.url).status_code, 403)

    def test_search_cursor_duplicate_names_and_absent_names(self):
        self.sign_in()
        first = self.client.get(self.url, params={"limit": 2})
        self.assertEqual(first.headers["cache-control"], "no-store")
        data = first.json()["data"]
        self.assertEqual([row["id"] for row in data["items"]], [4, 3])
        self.assertIsNone(data["items"][0]["display_name"])
        self.assertEqual(data["next_before_id"], 3)
        rest = self.client.get(self.url, params={"limit": 2, "before_id": 3}).json()["data"]
        self.assertEqual([row["id"] for row in rest["items"]], [2])
        self.assertIsNone(rest["next_before_id"])
        for q, ids in [(" น้ำ ", [3, 2]), ("TWO@EX", [3]), ("%", []), ("_", [])]:
            rows = self.client.get(self.url, params={"q": q}).json()["data"]["items"]
            self.assertEqual([row["id"] for row in rows], ids)
        self.assertEqual(self.client.get(self.url, params={"limit": 101}).status_code, 422)
        for q in ("a" * 255, "a\x00b"):
            self.assertEqual(self.client.get(self.url, params={"q": q}).status_code, 422)
        for n in (0, 2147483648):
            self.assertEqual(self.client.get(f"{self.url}/{n}").status_code, 422)
            self.assertEqual(self.client.get(self.url, params={"before_id": n}).status_code, 422)
            self.assertEqual(self.client.get(self.url + "/2", params={"before_event_id": n}).status_code, 422)

    def seed_owned_data(self):
        with Session(self.engine) as db:
            for user_id, token in ((2, "first"), (2, "second"), (3, "other")):
                db.add(RefreshToken(user_id=user_id, token_hash=token,
                                    expires_at=datetime.now(timezone.utc) + timedelta(days=1)))
            db.add(UserIngredient(user_id=2, name="salt"))
            db.add(GenerateHistory(user_id=2, recipe_name="soup", source="generated"))
            db.commit()

    def test_transition_invalidates_sessions_and_preserves_owned_data(self):
        self.sign_in()
        self.seed_owned_data()
        for reason in (" \t ", "x" * 501, "a\x00b"):
            self.assertEqual(self.change(reason=reason).status_code, 422)
        self.assertEqual(self.change(status="active").status_code, 409)
        result = self.change()
        self.assertEqual(result.status_code, 200, result.text)
        self.assertEqual(result.json()["data"]["session_version"], 1)
        self.assertEqual(self.change().status_code, 409)
        self.assertEqual(self.change(status="active", version=0).status_code, 409)
        self.assertEqual(self.change(version=1).status_code, 409)
        restored = self.change(status="active", reason="confirmed", version=1).json()["data"]
        self.assertEqual((restored["session_version"], restored["account_status"]), (2, "active"))
        detail = self.client.get(self.url + "/2").json()["data"]
        self.assertEqual([e["new_status"] for e in detail["events"]], ["active", "suspended"])
        event = detail["events"][1]
        self.assertEqual((event["reason"], event["previous_status"]), ("ตรวจสอบ", "active"))
        self.assertEqual((event["actor_user_id"], event["actor_display_name"], event["actor_email"]),
                         (1, "Administrator", "admin@example.test"))
        self.assertIsNotNone(datetime.fromisoformat(event["created_at"]).tzinfo)
        with Session(self.engine) as db:
            self.assertEqual([(row.user_id, row.revoked_at is not None)
                              for row in db.scalars(select(RefreshToken).order_by(RefreshToken.id))],
                             [(2, True), (2, True), (3, False)])
            self.assertEqual(db.execute(select(UserIngredient.user_id, UserIngredient.name)).one(), (2, "salt"))
            self.assertEqual(db.execute(select(GenerateHistory.user_id, GenerateHistory.recipe_name)).one(), (2, "soup"))

    def test_history_keyset_filters_target_and_returns_older_events(self):
        self.sign_in()
        with Session(self.engine) as db:
            for n in range(28):
                previous, new = ("active", "suspended") if n % 2 == 0 else ("suspended", "active")
                db.add(AccountStatusEvent(target_user_id=2, actor_user_id=5, reason=str(n),
                                          previous_status=previous, new_status=new))
            db.add(AccountStatusEvent(target_user_id=3, actor_user_id=1, reason="private",
                                      previous_status="active", new_status="suspended"))
            db.commit()
        data = self.client.get(self.url + "/2").json()["data"]
        self.assertEqual([e["id"] for e in data["events"]], list(range(28, 3, -1)))
        self.assertEqual(data["next_before_event_id"], 4)
        older = self.client.get(self.url + "/2", params={"before_event_id": 4}).json()["data"]
        self.assertEqual([e["id"] for e in older["events"]], [3, 2, 1])
        self.assertIsNone(older["next_before_event_id"])

    def test_two_logged_in_devices_are_blocked_until_a_new_login(self):
        self.sign_in()
        password = "synthetic-account-password"
        with Session(self.engine) as db:
            db.get(User, 2).hashed_password = hash_password(password)
            db.commit()

        credentials = {"username": "one@example.test", "password": password}
        with TestClient(app) as first, TestClient(app) as second, TestClient(app) as signed_out:
            for device in (first, second, signed_out):
                self.assertEqual(device.post("/api/auth/login", data=credentials, headers=self.origin).status_code, 200)
            first_access = first.cookies.get("access_token")
            second_refresh = second.cookies.get("refresh_token")
            logged_out_refresh = signed_out.cookies.get("refresh_token")
            self.assertEqual(signed_out.post("/api/auth/logout", headers=self.origin).status_code, 200)
            self.assertEqual(self.change().status_code, 200)

            denied = first.patch("/api/user-profile/language", json={"locale": "en"}, headers=self.origin)
            self.assertEqual(denied.status_code, 403)
            self.assertEqual(denied.json()["detail"], {"code": "account_suspended", "reason": "ตรวจสอบ"})
            denied_refresh = second.post("/api/auth/refresh", headers=self.origin)
            self.assertEqual(denied_refresh.status_code, 403)
            self.assertEqual(denied_refresh.json()["detail"], denied.json()["detail"])
            self.assertIsNone(second.cookies.get("refresh_token"))
            no_reason = signed_out.post("/api/auth/refresh", headers={
                **self.origin, "Cookie": f"refresh_token={logged_out_refresh}",
            })
            self.assertEqual(no_reason.status_code, 401)
            rejected = first.post("/api/auth/login", data={**credentials, "password": "wrong"}, headers=self.origin)
            self.assertEqual(rejected.status_code, 401)
            suspended_login = first.post("/api/auth/login", data=credentials, headers=self.origin)
            self.assertEqual(suspended_login.status_code, 403)
            self.assertEqual(suspended_login.json()["detail"], denied.json()["detail"])

            self.assertEqual(self.change(status="active", reason="reviewed", version=1).status_code, 200)
            self.assertEqual(first.get("/api/auth/me", headers={"Cookie": f"access_token={first_access}"}).status_code, 401)
            stale_refresh = second.post("/api/auth/refresh", headers={**self.origin, "Cookie": f"refresh_token={second_refresh}"})
            self.assertEqual(stale_refresh.status_code, 401)
            login = first.post("/api/auth/login", data=credentials, headers=self.origin)
            self.assertEqual(login.status_code, 200)
            self.assertFalse(login.json()["data"]["is_admin"])
            self.assertEqual(first.get("/api/auth/me").json()["data"]["locale"], "th")

    def test_failed_audit_insert_rolls_back_version_status_and_token_revocation(self):
        self.sign_in()
        self.seed_owned_data()
        with self.engine.begin() as conn:
            conn.execute(text("CREATE TRIGGER refuse_event BEFORE INSERT ON account_status_events "
                              "BEGIN SELECT RAISE(ABORT, 'audit failure'); END"))
        failed = self.change()
        self.assertEqual(failed.status_code, 500)
        self.assertEqual(failed.headers["cache-control"], "no-store")
        with Session(self.engine) as db:
            target = db.get(User, 2)
            self.assertEqual((target.account_status, target.session_version), ("active", 0))
            self.assertEqual(db.query(AccountStatusEvent).count(), 0)
            self.assertEqual(db.query(RefreshToken).filter(RefreshToken.revoked_at.is_not(None)).count(), 0)


@unittest.skipUnless(os.getenv("RUN_PG_TESTS") == "1" and os.getenv("ADMIN_TEST_PG_URL"),
                     "requires a dedicated disposable PostgreSQL test database")
class AdminAccountPostgresTests(unittest.TestCase):
    def setUp(self):
        # A fresh schema per test keeps even repeated runs on the disposable database independent.
        url = os.environ["ADMIN_TEST_PG_URL"]
        schema = "account_test_" + uuid4().hex
        bootstrap = create_engine(url)
        self.addCleanup(bootstrap.dispose)
        with bootstrap.begin() as conn:
            conn.exec_driver_sql(f"CREATE SCHEMA {schema}")
        self.engine = create_engine(url, connect_args={"options": f"-c search_path={schema} -c lock_timeout=10000"})
        self.addCleanup(self.engine.dispose)
        tables = (User, AccountStatusEvent, RefreshToken)
        Base.metadata.create_all(self.engine, tables=[model.__table__ for model in tables])
        self.raw_refresh = create_refresh_token(2)
        with Session(self.engine) as db:
            db.add_all(User(id=n, email=f"{n}@example.test") for n in (1, 2, 3))
            db.flush()
            db.add(RefreshToken(user_id=2, token_hash=hash_token(self.raw_refresh),
                                expires_at=datetime.now(timezone.utc) + timedelta(days=1)))
            db.commit()
        self.enterContext(patch.dict(os.environ, {"ADMIN_USER_IDS": "1,3"}))

    def suspend(self, db, actor_id):
        change = AccountStatusChange(status="suspended", reason=f"review by {actor_id}", expected_version=0)
        return change_account_status(2, change, db.get(User, actor_id), db)

    def rotate(self, db):
        return rotate_refresh_token(db, self.raw_refresh)

    def complete_while_contended(self, first, second):
        # Wait for PostgreSQL itself to report that the second operation is blocked by the first.
        pid_queue = Queue()
        def blocked_operation():
            with Session(self.engine) as db:
                pid_queue.put(db.scalar(text("SELECT pg_backend_pid()")))
                return second(db)

        with ThreadPoolExecutor(max_workers=1) as pool, Session(self.engine) as holder:
            holder_pid = holder.scalar(text("SELECT pg_backend_pid()"))
            holder.get(User, 2, with_for_update=True)
            future = pool.submit(blocked_operation)
            waiting_pid = pid_queue.get(timeout=5)
            deadline = time.monotonic() + 5
            with self.engine.connect() as probe:
                while holder_pid not in probe.scalar(text("SELECT pg_blocking_pids(:pid)"), {"pid": waiting_pid}):
                    self.assertLess(time.monotonic(), deadline, "PostgreSQL did not observe the expected lock contention")
                    time.sleep(0.02)
            first_result = first(holder)
            return first_result, future

    def assert_suspended_once(self, actor_id):
        with Session(self.engine) as db:
            user = db.get(User, 2)
            self.assertEqual((user.account_status, user.session_version), ("suspended", 1))
            self.assertEqual(db.execute(select(AccountStatusEvent.actor_user_id)).scalars().all(), [actor_id])
            self.assertIsNone(db.scalar(select(RefreshToken.id).where(RefreshToken.revoked_at.is_(None))))

    def test_second_admin_cannot_repeat_the_first_admin_decision(self):
        _, other = self.complete_while_contended(lambda db: self.suspend(db, 1), lambda db: self.suspend(db, 3))
        with self.assertRaises(HTTPException) as conflict:
            other.result()
        self.assertEqual(conflict.exception.status_code, 409)
        self.assert_suspended_once(1)

    def test_suspension_revokes_even_a_just_rotated_token(self):
        pair, suspension = self.complete_while_contended(self.rotate, lambda db: self.suspend(db, 1))
        self.assertIsNotNone(pair)
        self.assertEqual(suspension.result()["data"]["session_version"], 1)
        self.assert_suspended_once(1)

    def test_refresh_waiting_for_suspension_cannot_issue_new_tokens(self):
        _, refresh = self.complete_while_contended(lambda db: self.suspend(db, 1), self.rotate)
        with self.assertRaises(HTTPException) as blocked:
            refresh.result()
        self.assertEqual(blocked.exception.detail, {"code": "account_suspended", "reason": "review by 1"})
        self.assert_suspended_once(1)

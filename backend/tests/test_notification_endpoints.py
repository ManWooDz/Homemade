import os
import sys
import unittest
from datetime import date, datetime, timedelta, timezone
from unittest.mock import patch

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool
from auth import create_access_token, get_current_user
from database.db import get_db
from database.models import Base, BaseRecipe, GenerateHistory, Notification, User, UserIngredient
from history_repository import insert_generate_history
from main import app
from notification_repository import history_save_notification, record_save_notification, sync_expiry_notifications
from test_notification_repository import TABLES

PREFERENCES_URL = "/api/notifications/preferences"
DEFAULT_PREFERENCES = {
    "expiry_enabled": True, "history_saved_enabled": True,
    "favorite_added_enabled": True, "expiry_lead_days": 3,
}


class NotificationEndpointTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        Base.metadata.create_all(self.engine, tables=TABLES)
        with Session(self.engine) as db:
            owner = User(email="owner@example.com")
            other = User(email="other@example.com")
            db.add_all([owner, other])
            db.flush()
            self.owner_id, self.other_id = owner.id, other.id
            db.add(UserIngredient(user_id=owner.id, name="Egg", expiry_date=date(2020, 1, 1)))
            db.commit()
        def get_test_db():
            with Session(self.engine) as db:
                yield db
        def get_test_user():
            with Session(self.engine) as db:
                user = db.get(User, self.owner_id)
                db.expunge(user)
                return user
        app.dependency_overrides[get_db] = get_test_db
        app.dependency_overrides[get_current_user] = get_test_user
        self.client = TestClient(app)
        self.origin = {"Origin": "http://127.0.0.1:5173"}

    def tearDown(self):
        self.client.close()
        app.dependency_overrides.clear()
        self.engine.dispose()

    def sync(self):
        return self.client.post("/api/notifications/sync", headers=self.origin)

    def preference_headers(self, account_id=None):
        return {**self.origin, "X-Homemade-Account": str(account_id if account_id is not None else self.owner_id)}

    def get_preferences(self, account_id=None):
        return self.client.get(PREFERENCES_URL, headers=self.preference_headers(account_id))

    def set_preferences(self, *, account_id=None, **changes):
        return self.client.put(PREFERENCES_URL, headers=self.preference_headers(account_id),
                               json={**DEFAULT_PREFERENCES, **changes})

    def test_preference_defaults_upsert_and_authenticated_account_isolation(self):
        app.dependency_overrides.pop(get_current_user)
        self.assertEqual(self.get_preferences().status_code, 401)
        self.assertEqual(self.set_preferences(expiry_lead_days=0).status_code, 401)
        self.client.cookies.set("access_token", create_access_token(self.owner_id))
        self.assertEqual(self.get_preferences().json(), {"status": "success", "data": DEFAULT_PREFERENCES})
        for days in (0, 30):
            expected = {**DEFAULT_PREFERENCES, "expiry_enabled": False, "expiry_lead_days": days}
            self.assertEqual(self.set_preferences(expiry_enabled=False, expiry_lead_days=days).json(),
                             {"status": "success", "data": expected})
            self.assertEqual(self.get_preferences().json()["data"], expected)
        self.client.cookies.set("access_token", create_access_token(self.other_id))
        self.assertEqual(self.get_preferences(self.other_id).json()["data"], DEFAULT_PREFERENCES)
        self.assertEqual(self.set_preferences(account_id=self.other_id, history_saved_enabled=False).status_code, 200)
        self.client.cookies.set("access_token", create_access_token(self.owner_id))
        self.assertEqual(self.get_preferences().json()["data"], expected)

    def test_preference_write_rejects_invalid_fields_and_origins(self):
        invalid = [
            {"expiry_enabled": "false"}, {"expiry_enabled": 0}, {"history_saved_enabled": None},
            {"favorite_added_enabled": "true"}, {"expiry_lead_days": "3"}, {"expiry_lead_days": 3.0},
            {"expiry_lead_days": False}, {"expiry_lead_days": -1}, {"expiry_lead_days": 31},
            {"user_id": self.other_id}, {"extra": "unexpected"},
        ]
        for change in invalid:
            with self.subTest(change=change):
                self.assertEqual(self.set_preferences(**change).status_code, 422)
        incomplete = {name: value for name, value in DEFAULT_PREFERENCES.items() if name != "expiry_enabled"}
        self.assertEqual(self.client.put(PREFERENCES_URL, headers=self.preference_headers(), json=incomplete).status_code, 422)
        for headers in ({}, {"Origin": "https://untrusted.example"}):
            response = self.client.put(PREFERENCES_URL, headers=headers, json=DEFAULT_PREFERENCES)
            self.assertEqual(response.status_code, 403)
        self.assertEqual(self.client.get(PREFERENCES_URL).status_code, 422)
        self.assertEqual(self.get_preferences().json()["data"], DEFAULT_PREFERENCES)

    def test_preferences_reject_requests_from_a_stale_tab_after_account_switch(self):
        app.dependency_overrides.pop(get_current_user)
        self.client.cookies.set("access_token", create_access_token(self.other_id))
        stale = self.preference_headers()
        self.assertEqual(self.client.get(PREFERENCES_URL, headers=stale).status_code, 409)
        self.assertEqual(self.client.put(PREFERENCES_URL, headers=stale,
                                         json={**DEFAULT_PREFERENCES, "expiry_enabled": False}).status_code, 409)
        self.assertEqual(self.get_preferences(self.other_id).json()["data"], DEFAULT_PREFERENCES)

    def test_disabled_expiry_retains_feed_and_reenable_uses_selected_bangkok_window(self):
        old_item = self.sync().json()["data"]["created_items"][0]
        self.client.put(f'/api/notifications/{old_item["id"]}/read', headers=self.origin)
        self.assertEqual(self.set_preferences(expiry_enabled=False, expiry_lead_days=0).status_code, 200)
        before_midnight = datetime(2026, 11, 27, 16, 59, 59, tzinfo=timezone.utc)
        with Session(self.engine) as db:
            db.add_all(UserIngredient(user_id=self.owner_id, name=name, expiry_date=expiry) for name, expiry in (
                ("Today", date(2026, 11, 27)), ("Tomorrow", date(2026, 11, 28)),
                ("Thirty days from tomorrow", date(2026, 12, 28)),
            ))
            db.commit()
            self.assertEqual(sync_expiry_notifications(db, self.owner_id, now=before_midnight),
                             {"created_items": [], "unread_count": 0})
        read_items = self.client.get("/api/notifications?state=read").json()["data"]["items"]
        self.assertEqual([record["id"] for record in read_items], [old_item["id"]])
        self.assertEqual(self.set_preferences(expiry_lead_days=0).status_code, 200)
        with Session(self.engine) as db:
            events = sync_expiry_notifications(db, self.owner_id, now=before_midnight)["created_items"]
            self.assertEqual([(notice["kind"], notice["payload"]["name"]) for notice in events], [("expiry_today", "Today")])
            next_day = before_midnight + timedelta(seconds=1)
            events = sync_expiry_notifications(db, self.owner_id, now=next_day)["created_items"]
            self.assertCountEqual([notice["kind"] for notice in events], ["expiry_today", "expiry_passed"])
            self.assertEqual(sync_expiry_notifications(db, self.owner_id, now=next_day)["created_items"], [])
        self.assertEqual(self.set_preferences(expiry_lead_days=30).status_code, 200)
        with Session(self.engine) as db:
            events = sync_expiry_notifications(db, self.owner_id, now=next_day)["created_items"]
            self.assertEqual([(notice["kind"], notice["payload"]["name"]) for notice in events],
                             [("expiry_near", "Thirty days from tomorrow")])

    def test_disabled_expiry_still_withdraws_old_reminders_after_date_edit(self):
        record = self.sync().json()["data"]["created_items"][0]
        self.assertEqual(self.set_preferences(expiry_enabled=False).status_code, 200)
        response = self.client.put(f'/api/user-ingredients/{record["target_id"]}', headers=self.origin,
                                   json={"name": "Egg", "category": "Other", "expiry_date": "2020-01-02",
                                         "quantity_amount": None, "quantity_unit": None})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(self.sync().json()["data"], {"created_items": [], "unread_count": 0})
        self.assertEqual(self.client.get("/api/notifications").json()["data"]["items"], [])

    def test_disabled_save_notices_preserve_history_and_both_favorites_without_backfill(self):
        old_item = self.sync().json()["data"]["created_items"][0]
        self.assertEqual(self.set_preferences(history_saved_enabled=False, favorite_added_enabled=False).status_code, 200)
        with Session(self.engine) as db:
            recipe = BaseRecipe(name="Omelet")
            db.add(recipe)
            db.commit()
            base_id = recipe.id
            history_id = insert_generate_history(db, user_id=self.owner_id, request_recipe={},
                                                final_output={"recipe_name": "Omelet"})
            self.assertEqual(db.get(GenerateHistory, history_id).recipe_name, "Omelet")
            self.assertIsNone(history_save_notification(db, self.owner_id, history_id))
        for path in (f"/api/base-favorites/{base_id}", f"/api/history/{history_id}/favorite"):
            result = self.client.put(path, headers=self.origin)
            self.assertEqual(result.status_code, 200)
            self.assertEqual(result.json(), {"status": "success", "data": {"is_favorite": True}, "notification": None})
        self.assertEqual(self.set_preferences().status_code, 200)
        self.assertEqual(self.client.get("/api/base-favorites").json()["data"], [base_id])
        history = self.client.get("/api/history").json()["data"]
        self.assertEqual([(row["id"], row["is_favorite"]) for row in history], [(history_id, True)])
        self.assertEqual(self.client.get("/api/notifications").json()["data"],
                         {"items": [old_item], "unread_count": 1, "next_before_id": None})

    def test_unfavorite_withdraws_read_and_unread_notices_for_both_sources(self):
        with Session(self.engine) as db:
            recipe = BaseRecipe(name="Omelet")
            db.add(recipe)
            db.commit()
            history_id = insert_generate_history(db, user_id=self.owner_id, request_recipe={},
                                                 final_output={"recipe_name": "Omelet"})
            base_id = recipe.id
            history_notice = history_save_notification(db, self.owner_id, history_id)
        base_path = f"/api/base-favorites/{base_id}"
        history_path = f"/api/history/{history_id}/favorite"
        base_notice = self.client.put(base_path, headers=self.origin).json()["notification"]
        ai_notice = self.client.put(history_path, headers=self.origin).json()["notification"]
        base_read_path = f'/api/notifications/{base_notice["id"]}/read'
        self.assertEqual(self.client.put(base_read_path, headers=self.origin).status_code, 200)

        self.assertEqual(self.client.delete(base_path, headers=self.origin).status_code, 200)
        self.assertEqual(self.client.delete(base_path, headers=self.origin).status_code, 200)
        self.assertEqual(self.client.get("/api/notifications?state=read").json()["data"]["items"], [])
        self.assertEqual(self.client.put(base_read_path, headers=self.origin).status_code, 404)
        before = self.client.get("/api/notifications").json()["data"]
        self.assertEqual(before["items"], [ai_notice, history_notice])
        self.assertEqual(before["unread_count"], 2)

        self.assertEqual(self.client.delete(history_path, headers=self.origin).status_code, 200)
        self.assertEqual(self.client.get("/api/notifications").json()["data"],
                         {"items": [history_notice], "unread_count": 1, "next_before_id": None})
        new_notice = self.client.put(base_path, headers=self.origin).json()["notification"]
        self.assertNotEqual(new_notice["id"], base_notice["id"])
        self.assertEqual(self.client.get("/api/notifications").json()["data"]["items"], [new_notice, history_notice])
        self.assertEqual(self.client.get("/api/notifications?state=read").json()["data"]["items"], [])
        with Session(self.engine) as db:
            for notice in (base_notice, ai_notice):
                self.assertIsNotNone(db.get(Notification, notice["id"]).withdrawn_at)

    def test_legacy_favorite_notice_stays_hidden_after_readd(self):
        with Session(self.engine) as db:
            recipe = BaseRecipe(name="Legacy omelet")
            db.add(recipe)
            db.flush()
            base_id = recipe.id
            legacy = record_save_notification(db, user_id=self.owner_id, kind="recipe_favorite_added",
                target_type="base_recipe", target_id=base_id, name=recipe.name)
            db.commit()
            legacy_id = legacy.id
        self.assertEqual(self.client.get("/api/notifications").json()["data"],
                         {"items": [], "unread_count": 0, "next_before_id": None})
        self.assertEqual(self.client.put(f"/api/notifications/{legacy_id}/read", headers=self.origin).status_code, 404)
        self.assertEqual(self.client.put("/api/notifications/read-all", headers=self.origin).status_code, 200)
        new_notice = self.client.put(f"/api/base-favorites/{base_id}", headers=self.origin).json()["notification"]
        self.assertEqual(self.client.get("/api/notifications").json()["data"]["items"], [new_notice])
        with Session(self.engine) as db:
            self.assertIsNone(db.get(Notification, legacy_id).read_at)
            self.assertIsNotNone(db.get(Notification, legacy_id).withdrawn_at)

    def test_sync_feed_read_and_read_all_are_cross_session_persistent(self):
        response = self.sync()
        self.assertEqual(response.status_code, 200)
        record = response.json()["data"]["created_items"][0]
        self.assertEqual(self.sync().json()["data"]["created_items"], [])
        self.assertEqual(self.client.get("/api/notifications").json()["data"]["unread_count"], 1)
        read = self.client.put(f'/api/notifications/{record["id"]}/read', headers=self.origin)
        self.assertIsNotNone(read.json()["data"]["read_at"])
        self.assertEqual(read.json()["unread_count"], 0)
        second = TestClient(app)
        self.assertEqual(second.get("/api/notifications?state=read").json()["data"]["items"][0]["id"], record["id"])
        second.close()
        self.assertEqual(self.client.put("/api/notifications/read-all", headers=self.origin).json()["data"]["unread_count"], 0)

    def test_unknown_or_other_owner_read_returns_404(self):
        record = self.sync().json()["data"]["created_items"][0]
        self.owner_id = self.other_id
        for record_id in (record["id"], 9999):
            self.assertEqual(self.client.put(f"/api/notifications/{record_id}/read", headers=self.origin).status_code, 404)
        self.assertEqual(self.client.get("/api/notifications").json()["data"]["items"], [])

    def test_auth_required_on_all_endpoints(self):
        app.dependency_overrides.pop(get_current_user)
        for method, path in (("get", "/api/notifications"), ("post", "/api/notifications/sync"), ("put", "/api/notifications/read-all"), ("put", "/api/notifications/1/read")):
            self.assertEqual(getattr(self.client, method)(path, headers=self.origin).status_code, 401)

    def test_same_origin_required_on_all_mutations(self):
        for path in ("/api/notifications/sync", "/api/notifications/read-all", "/api/notifications/1/read"):
            method = self.client.post if path.endswith("sync") else self.client.put
            self.assertEqual(method(path, headers={"Origin": "https://untrusted.example"}).status_code, 403)

    def test_invalid_limits_ids_and_state_are_rejected(self):
        for query in ("limit=0", "limit=51", "state=all", "before_id=0", "before_id=2147483648"):
            self.assertEqual(self.client.get("/api/notifications?" + query).status_code, 422)
        for value in ("0", "2147483648", "oops"):
            self.assertEqual(self.client.put(f"/api/notifications/{value}/read", headers=self.origin).status_code, 422)

    def test_failed_sync_or_reads_return_generic_retry_error(self):
        for method, path, target in (
            (self.client.get, "/api/notifications", "list_notifications"),
            (self.client.post, "/api/notifications/sync", "sync_expiry_notifications"),
            (self.client.put, "/api/notifications/read-all", "mark_all_read"),
            (self.client.put, "/api/notifications/1/read", "mark_read"),
        ):
            with patch("main." + target, side_effect=RuntimeError("private-secret")):
                response = method(path, headers=self.origin)
            self.assertEqual(response.status_code, 503)
            self.assertNotIn("private-secret", response.text)


if __name__ == "__main__":
    unittest.main()

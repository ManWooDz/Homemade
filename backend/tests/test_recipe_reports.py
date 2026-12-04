import os
import unittest
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from auth import create_access_token
from database.db import get_db
from database.models import Base, BaseRecipe, BaseRecipeRevision, GenerateHistory, Notification, User
from main import app


class RecipeReportTests(unittest.TestCase):
    origin = {"Origin": "http://127.0.0.1:5173"}
    public = "/api/recipe-reports"
    queue = "/api/admin/recipe-reports"

    def setUp(self):
        self.engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
        self.addCleanup(self.engine.dispose)
        Base.metadata.create_all(self.engine)
        with Session(self.engine) as db:
            db.add_all([User(id=1, email="admin@example.test"), User(id=2, email="reporter@example.test"),
                        User(id=3, email="other@example.test")])
            db.add_all([
                BaseRecipe(id=1, name="New title", revision=2, ingredients=["salt"], instructions=["New steps"]),
                BaseRecipe(id=2, name="Unpublished draft", status="draft", revision=0),
            ])
            db.flush()
            db.add_all([
                BaseRecipeRevision(base_recipe_id=1, revision=1, data={"name": "Old soup", "servings": 2,
                    "ingredients": ["salt"], "instructions": ["Use half a teaspoon"], "nutrition": {"calories": 900}}),
                BaseRecipeRevision(base_recipe_id=1, revision=2, data={"name": "New title", "ingredients": ["salt"],
                    "instructions": ["New steps"]}),
                GenerateHistory(id=7, user_id=2, source="generated", recipe_name="Saved soup",
                                recipe_data={"adjusted_ingredients": ["salt"], "instructions": ["Stir"]}),
            ])
            db.commit()

        def sessions():
            with Session(self.engine) as db:
                yield db

        self.enterContext(patch.dict(app.dependency_overrides, {get_db: sessions}))
        self.enterContext(patch.dict(os.environ, {"ADMIN_USER_IDS": "1"}))
        self.admin, self.owner, self.other, self.anon = [self.device(uid) for uid in (1, 2, 3, None)]

    def device(self, uid):
        browser = TestClient(app, raise_server_exceptions=False)
        self.addCleanup(browser.close)
        if uid:
            browser.cookies.set("access_token", create_access_token(uid))
            browser.headers["X-Homemade-Account"] = str(uid)
        return browser

    def report(self, **fields):
        return {"client_report_id": str(uuid4()), "source": "base_recipe", "source_id": 1, "source_revision": 1,
                "category": "amount", "description": "Incorrect amount", **fields}

    def submit(self, body, device=None):
        return (device or self.owner).post(self.public, headers=self.origin, json=body)

    def review(self, report_id, **changes):
        return self.admin.patch(f"{self.queue}/{report_id}/review", headers=self.origin,
                                json={"expected_version": 1, "status": "closed", "outcome": "escalated",
                                      "public_message": "Team is reviewing", "internal_note": "Private notes", **changes})

    def read(self, report_id):
        result = self.admin.get(f"{self.queue}/{report_id}")
        self.assertEqual(result.status_code, 200, result.text)
        return result.json()["data"]

    def test_base_snapshot_is_versioned_and_retries_do_not_duplicate(self):
        payload = self.report(displayed_snapshot={"name": "Old soup", "servings": 2, "ingredients": ["salt"],
                                                  "instructions": ["Use half a teaspoon"], "nutrition": {"calories": 10}})
        first = self.submit(payload)
        self.assertEqual(first.status_code, 201, first.text)
        again = self.submit(payload)
        self.assertEqual(again.status_code, 200, again.text)
        self.assertEqual(first.json(), again.json())
        self.assertEqual(self.submit({**payload, "description": "Different issue"}).status_code, 409)
        detail = self.read(first.json()["data"]["id"])
        self.assertEqual(detail["recipe_name"], "Old soup")
        self.assertEqual(detail["recipe_snapshot"]["instructions"], ["Use half a teaspoon"])
        self.assertIsNone(detail["recipe_snapshot"]["nutrition"])
        self.assertEqual(detail["displayed_snapshot"]["nutrition"], {"calories": 10})
        self.assertEqual(detail["snapshot_origin"], "base_revision")
        self.assertEqual(len(self.admin.get(self.queue).json()["data"]["items"]), 1)
        self.assertEqual(self.submit(self.report(source_id=2)).status_code, 404)
        self.assertEqual(self.submit(self.report(), self.anon).status_code, 401)
        self.assertEqual(self.owner.get(self.queue).status_code, 403)

    def test_generated_source_is_owner_only_and_unsaved_snapshot_is_marked(self):
        request = self.report(source="generated_recipe", source_id=7, source_revision=None)
        self.assertEqual(self.submit(request, self.other).status_code, 404)
        report = self.submit(request)
        self.assertEqual(report.status_code, 201, report.text)
        detail = self.read(report.json()["data"]["id"])
        self.assertEqual(detail["snapshot_origin"], "generated_history")
        self.assertEqual(detail["recipe_snapshot"]["name"], "Saved soup")

        data = self.report(source="generated_recipe", source_id=None, source_revision=None,
                           displayed_snapshot={"name": "Unsaved dish", "ingredients": ["lime"],
                                               "instructions": ["Mix"], "safety_warning": "Check carefully"})
        created = self.submit(data)
        self.assertEqual(created.status_code, 201, created.text)
        self.assertEqual(self.read(created.json()["data"]["id"])["snapshot_origin"], "user_snapshot")
        self.assertEqual(self.read(created.json()["data"]["id"])["recipe_snapshot"]["safety_warning"], "Check carefully")
        data["client_report_id"] = str(uuid4())
        data["displayed_snapshot"]["ingredients"] = ["a" * 1001]
        self.assertEqual(self.submit(data).status_code, 422)
        self.assertEqual(self.submit(self.report(source_revision=None)).status_code, 422)

    def test_stale_browser_cannot_save_a_report_under_a_different_account(self):
        response = self.owner.post(self.public, headers={**self.origin, "X-Homemade-Account": "3"},
                                   json=self.report())
        self.assertEqual(response.json()["detail"]["code"], "report_account_changed")
        self.assertEqual(self.admin.get(self.queue).json()["data"]["items"], [])

    def test_close_is_atomic_and_notifies_only_reporter(self):
        report_id = self.submit(self.report()).json()["data"]["id"]
        with patch("recipe_reports.record_report_notification", side_effect=RuntimeError("synthetic failure")):
            self.assertEqual(self.review(report_id).status_code, 500)
        self.assertEqual(self.read(report_id)["status"], "received")
        with Session(self.engine) as db:
            self.assertEqual(db.scalars(select(Notification)).all(), [])
        closed = self.review(report_id)
        self.assertEqual(closed.status_code, 200, closed.text)
        self.assertEqual(self.review(report_id).status_code, 409)
        feed = self.owner.get("/api/notifications").json()["data"]
        self.assertEqual(len(feed["items"]), 1)
        notice = feed["items"][0]
        self.assertEqual((notice["kind"], notice["target_type"], notice["target_id"]),
                         ("recipe_report_result", "recipe_report", report_id))
        self.assertEqual(notice["payload"], {"name": "Old soup", "outcome": "escalated", "message": "Team is reviewing"})
        self.assertEqual(self.other.get("/api/notifications").json()["data"]["items"], [])
        self.assertEqual(self.read(report_id)["internal_note"], "Private notes")

    def test_reviewing_updates_version_without_notifying_and_filters_queue(self):
        report = self.submit(self.report()).json()["data"]["id"]
        result = self.review(report, status="reviewing", outcome=None, public_message=None)
        self.assertEqual(result.status_code, 200, result.text)
        self.assertEqual(result.json()["data"]["version"], 2)
        self.assertEqual(self.owner.get("/api/notifications").json()["data"]["items"], [])
        self.assertEqual(len(self.admin.get(self.queue, params={"status": "reviewing"}).json()["data"]["items"]), 1)
        self.assertEqual(self.admin.get(self.queue, params={"source": "generated_recipe"}).json()["data"]["items"], [])
        self.assertEqual(self.review(report).status_code, 409)
        self.assertEqual(self.review(report, expected_version=2, outcome="no_issue").status_code, 200)

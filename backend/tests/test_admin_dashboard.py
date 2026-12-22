import os
import unittest
from datetime import datetime, timezone
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from auth import create_access_token
from database.db import get_db
from database.models import AccountStatusEvent, Base, BaseRecipe, BaseRecipeFavorite, GenerateHistory, RecipeReport, User
from main import app


class AdminDashboardTests(unittest.TestCase):
    url = "/api/admin/dashboard"

    def setUp(self):
        self.engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
        self.addCleanup(self.engine.dispose)
        models = (User, AccountStatusEvent, BaseRecipe, GenerateHistory, BaseRecipeFavorite, RecipeReport)
        Base.metadata.create_all(self.engine, tables=[model.__table__ for model in models])
        with Session(self.engine) as db:
            db.add_all([
                User(id=1, email="admin@example.test"),
                User(id=2, email="user@example.test"),
                User(id=3, email="suspended@example.test", account_status="suspended"),
            ])
            db.commit()

        def test_db():
            with Session(self.engine) as db:
                yield db

        self.enterContext(patch.dict(app.dependency_overrides, {get_db: test_db}))
        self.enterContext(patch.dict(os.environ, {"ADMIN_USER_IDS": "1,3"}))
        self.client = TestClient(app, raise_server_exceptions=False)
        self.addCleanup(self.client.close)

    def sign_in(self, user_id=1):
        self.client.cookies.set("access_token", create_access_token(user_id))

    def dashboard(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        self.assertEqual(response.json()["status"], "success")
        return response.json()["data"]

    def test_dashboard_requires_an_active_administrator(self):
        for user_id, expected in ((None, 401), (2, 403), (3, 403)):
            with self.subTest(user_id=user_id):
                if user_id is not None:
                    self.sign_in(user_id)
                response = self.client.get(self.url)
                self.assertEqual(response.status_code, expected)
                self.assertEqual(response.headers["Cache-Control"], "no-store")
                self.assertNotIn("data", response.json())

    def test_empty_activity_returns_zero_and_includes_all_accounts(self):
        self.sign_in()
        self.assertEqual(self.dashboard(), {
            "total_accounts": 3,
            "saved_ai_recipes": 0,
            "open_recipe_reports": 0,
            "popular_base_menus": [],
        })

    def test_counts_only_saved_ai_recipes_and_reports_still_open(self):
        now = datetime.now(timezone.utc)
        report = {
            "reporter_id": 2, "request_digest": "0" * 64, "recipe_name": "เมนูทดสอบ",
            "recipe_snapshot": {}, "category": "other", "description": "ตัวอย่าง",
        }
        with Session(self.engine) as db:
            db.add(BaseRecipe(id=1, name="เมนูทดสอบ"))
            db.add_all([
                GenerateHistory(user_id=2, source="generated", base_recipe_id=1, recipe_name="ปรับเมนูต้นแบบ"),
                GenerateHistory(user_id=3, source="generated", recipe_name="สูตร Custom Cooking"),
                GenerateHistory(user_id=2, source="base", base_recipe_id=1, recipe_name="เมนูต้นแบบ"),
                RecipeReport(**report, client_report_id="received", source="base_recipe",
                             source_id=1, source_revision=1, snapshot_origin="base_revision", status="received"),
                RecipeReport(**report, client_report_id="reviewing", source="generated_recipe",
                             snapshot_origin="user_snapshot", status="reviewing"),
                RecipeReport(**report, client_report_id="closed", source="generated_recipe",
                             snapshot_origin="user_snapshot", status="closed", outcome="escalated",
                             reviewer_id=1, reviewed_at=now),
            ])
            db.commit()

        self.sign_in()
        data = self.dashboard()
        self.assertEqual(data["saved_ai_recipes"], 2)
        self.assertEqual(data["open_recipe_reports"], 2)
        self.assertEqual(data["popular_base_menus"], [])

    def test_ranks_current_favorites_for_at_most_five_published_menus(self):
        with Session(self.engine) as db:
            db.add_all(BaseRecipe(id=menu_id, name=f"เมนู {menu_id}") for menu_id in range(1, 8))
            db.add_all([
                BaseRecipe(id=8, name="ร่าง", status="draft"),
                BaseRecipe(id=9, name="ปิดใช้", status="disabled"),
            ])
            db.add_all(BaseRecipeFavorite(user_id=2, base_recipe_id=menu_id) for menu_id in range(1, 7))
            db.add_all([
                BaseRecipeFavorite(user_id=1, base_recipe_id=6),
                BaseRecipeFavorite(user_id=1, base_recipe_id=8),
                BaseRecipeFavorite(user_id=1, base_recipe_id=9),
                BaseRecipeFavorite(user_id=2, base_recipe_id=9),
            ])
            db.commit()

        self.sign_in()
        self.assertEqual(self.dashboard()["popular_base_menus"], [
            {"id": menu_id, "name": f"เมนู {menu_id}", "favorite_count": count}
            for menu_id, count in [(6, 2), (1, 1), (2, 1), (3, 1), (4, 1)]
        ])

        with Session(self.engine) as db:
            favorite = db.scalar(select(BaseRecipeFavorite).where(
                BaseRecipeFavorite.user_id == 1, BaseRecipeFavorite.base_recipe_id == 6,
            ))
            db.delete(favorite)
            db.commit()

        self.assertEqual(self.dashboard()["popular_base_menus"], [
            {"id": menu_id, "name": f"เมนู {menu_id}", "favorite_count": 1}
            for menu_id in range(1, 6)
        ])

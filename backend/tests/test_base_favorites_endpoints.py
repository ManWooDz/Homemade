import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from base_favorites_repository import set_base_favorite
from database.db import get_db
from database.models import (
    Base,
    BaseRecipe,
    BaseRecipeFavorite,
    BaseRecipeIngredientLink,
    BaseRecipeRevision,
    Notification,
    NotificationPreference,
    RefreshToken,
    RecipeIngredientImage,
    User,
)
from main import app
from auth import hash_password


class BaseFavoritesTestCase(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite:///:memory:",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(
            self.engine,
            tables=[
                User.__table__, Notification.__table__, NotificationPreference.__table__,
                RefreshToken.__table__,
                BaseRecipe.__table__,
                BaseRecipeFavorite.__table__,
                BaseRecipeIngredientLink.__table__,
                BaseRecipeRevision.__table__,
                RecipeIngredientImage.__table__,
            ],
        )
        self.session_local = sessionmaker(bind=self.engine, autoflush=False, autocommit=False)

        def override_get_db():
            db = self.session_local()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = override_get_db
        self.origin = {"Origin": "http://127.0.0.1:5173"}
        with self.session_local() as db:
            for recipe_id in (1, 2, 3):
                db.add(
                    BaseRecipe(
                        id=recipe_id,
                        name=f"Recipe {recipe_id}",
                        tags=[],
                        ingredients=[],
                        nutrition={},
                        instructions=[],
                    )
                )
            db.commit()

    def tearDown(self):
        app.dependency_overrides.clear()

    def login(self, email, password="hunter22"):
        client = TestClient(app)
        with self.session_local() as db:
            db.add(User(email=email, hashed_password=hash_password(password)))
            db.commit()
        client.post("/api/auth/login", data={"username": email, "password": password}, headers=self.origin)
        return client

    def user_id(self, email):
        with self.session_local() as db:
            return db.execute(select(User.id).where(User.email == email)).scalar_one()

    def put(self, client, recipe_id, headers=None):
        return client.put(
            f"/api/base-favorites/{recipe_id}", headers=self.origin if headers is None else headers
        )

    def delete(self, client, recipe_id, headers=None):
        return client.delete(
            f"/api/base-favorites/{recipe_id}", headers=self.origin if headers is None else headers
        )

    def ids(self, client):
        res = client.get("/api/base-favorites")
        self.assertEqual(res.status_code, 200)
        return res.json()["data"]


class BaseFavoritesEndpointTests(BaseFavoritesTestCase):
    def setUp(self):
        super().setUp()
        self.alice = self.login("alice@example.com")

    def test_empty_list(self):
        res = self.alice.get("/api/base-favorites")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json(), {"status": "success", "data": []})

    def test_recipe_list_requires_login_and_returns_only_owned_visible_recipes(self):
        path = "/api/base-favorites/recipes"
        self.assertEqual(TestClient(app).get(path).status_code, 401)
        empty = self.alice.get(path)
        self.assertEqual(empty.status_code, 200)
        self.assertEqual(empty.headers["Cache-Control"], "no-store")
        self.assertEqual(empty.json(), {"status": "success", "data": []})

        bob = self.login("bob@example.com")
        self.assertEqual(self.put(self.alice, 1).status_code, 200)
        self.assertEqual(self.put(self.alice, 2).status_code, 200)
        self.assertEqual(self.put(bob, 3).status_code, 200)
        with self.session_local() as db:
            db.get(BaseRecipe, 2).status = "draft"
            db.commit()
        for client, ids in ((self.alice, [1]), (bob, [3])):
            response = client.get(path)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.headers["Cache-Control"], "no-store")
            self.assertEqual([row["id"] for row in response.json()["data"]], ids)
        self.assertEqual(self.alice.get("/api/base-favorites/2/recipe").status_code, 404)
        self.assertEqual(bob.get("/api/base-favorites/1/recipe").status_code, 404)

    def test_recipe_list_preserves_nine_favorites_order_and_disabled_snapshot(self):
        with self.session_local() as db:
            db.add_all(BaseRecipe(id=recipe_id, name=f"Recipe {recipe_id}", ingredients=[], instructions=[])
                       for recipe_id in range(4, 10))
            db.commit()
        order = [3, 1, 9, 2, 8, 4, 7, 5, 6]
        for recipe_id in order:
            self.assertEqual(self.put(self.alice, recipe_id).status_code, 200)

        snapshot = self.alice.get("/api/base-favorites/3/recipe").json()["data"]
        snapshot.update(status="disabled", availability="read_only", revision=2,
                        name="Saved menu", instructions=["Saved step"])
        with self.session_local() as db:
            db.get(BaseRecipe, 3).name = "Current row differs"
            for recipe_id in (3, 2):
                row = db.get(BaseRecipe, recipe_id)
                row.status = "disabled"
                row.revision = 2
            db.add_all([
                BaseRecipeRevision(base_recipe_id=3, revision=2, data={"public_recipe": snapshot}),
                BaseRecipeRevision(base_recipe_id=2, revision=1, data={"public_recipe": {"name": "Wrong revision"}}),
            ])
            db.commit()

        response = self.alice.get("/api/base-favorites/recipes")
        self.assertEqual(response.status_code, 200)
        recipes = response.json()["data"]
        self.assertEqual([row["id"] for row in recipes], order)
        self.assertEqual(recipes[0], snapshot)
        self.assertEqual((recipes[3]["name"], recipes[3]["availability"]), ("Recipe 2", "read_only"))
        self.assertEqual(recipes, [
            self.alice.get(f"/api/base-favorites/{recipe_id}/recipe").json()["data"] for recipe_id in order
        ])

    def test_put_adds_in_creation_order(self):
        res = self.put(self.alice, 1)
        self.assertEqual(res.status_code, 200)
        body = res.json()
        notice = body.pop("notification")
        self.assertEqual(body, {"status": "success", "data": {"is_favorite": True}})
        self.assertEqual((notice["kind"], notice["target_type"], notice["target_id"]), ("recipe_favorite_added", "base_recipe", 1))
        self.assertEqual(notice["payload"], {"name": "Recipe 1"})
        self.assertIsNone(notice["read_at"])
        self.assertEqual(self.ids(self.alice), [1])
        self.assertEqual(self.put(self.alice, 2).status_code, 200)
        self.assertEqual(self.ids(self.alice), [1, 2])

    def test_creation_order_not_recipe_id_order(self):
        self.put(self.alice, 3)
        self.put(self.alice, 1)
        self.assertEqual(self.ids(self.alice), [3, 1])

    def test_put_twice_is_idempotent(self):
        self.assertEqual(self.put(self.alice, 1).status_code, 200)
        self.assertEqual(self.put(self.alice, 1).status_code, 200)
        self.assertEqual(self.ids(self.alice), [1])

    def test_delete_removes_and_is_idempotent(self):
        self.put(self.alice, 1)
        res = self.delete(self.alice, 1)
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json(), {"status": "success", "data": {"is_favorite": False}, "notification": None})
        self.assertEqual(self.delete(self.alice, 1).status_code, 200)
        self.assertEqual(self.ids(self.alice), [])

    def test_unknown_recipe_put_404_delete_200(self):
        res = self.put(self.alice, 999)
        self.assertEqual(res.status_code, 404)
        self.assertEqual(res.json()["detail"], "Recipe not found")
        res = self.delete(self.alice, 999)
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json(), {"status": "success", "data": {"is_favorite": False}, "notification": None})
        self.assertEqual(self.ids(self.alice), [])

    def test_users_are_isolated(self):
        bob = self.login("bob@example.com")
        self.put(self.alice, 1)
        self.assertEqual(self.ids(bob), [])
        self.assertEqual(self.delete(bob, 1).status_code, 200)
        self.assertEqual(self.ids(self.alice), [1])
        self.assertEqual(self.put(bob, 1).status_code, 200)
        self.assertEqual(self.ids(bob), [1])
        self.assertEqual(self.ids(self.alice), [1])

    def test_requires_login(self):
        anon = TestClient(app)
        self.assertEqual(anon.get("/api/base-favorites").status_code, 401)
        self.assertEqual(self.put(anon, 1).status_code, 401)
        self.assertEqual(self.delete(anon, 1).status_code, 401)

    def test_writes_require_trusted_origin(self):
        self.assertEqual(self.put(self.alice, 1, headers={}).status_code, 403)
        self.assertEqual(self.delete(self.alice, 1, headers={}).status_code, 403)
        self.assertEqual(self.ids(self.alice), [])

    def test_id_bounds(self):
        for bad in (2147483648, 0):
            self.assertEqual(self.put(self.alice, bad).status_code, 422, bad)
            self.assertEqual(self.delete(self.alice, bad).status_code, 422, bad)
        self.assertEqual(self.put(self.alice, 2147483647).status_code, 404)
        self.assertEqual(self.delete(self.alice, 2147483647).status_code, 200)


class BaseFavoritesRepositoryTests(BaseFavoritesTestCase):
    def test_set_favorite_missing_recipe_returns_false_and_writes_nothing(self):
        self.login("alice@example.com")
        user_id = self.user_id("alice@example.com")
        with self.session_local() as db:
            self.assertFalse(set_base_favorite(db, user_id=user_id, base_recipe_id=999, favorite=True))
        with self.session_local() as db:
            self.assertEqual(db.execute(select(BaseRecipeFavorite)).scalars().all(), [])


if __name__ == "__main__":
    unittest.main()

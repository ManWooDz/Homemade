import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from auth import create_access_token
from database.db import get_db
from database.models import (
    Base, BaseRecipe, BaseRecipeIngredientLink, BaseRecipeRevision, GenerateHistory,
    IngredientNutrition, User,
)
from main import app


class CatalogEndpoints(unittest.TestCase):
    origin = {"Origin": "http://127.0.0.1:5173"}

    def setUp(self):
        self.engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
        self.addCleanup(self.engine.dispose)
        Base.metadata.create_all(self.engine)
        with Session(self.engine) as db:
            db.add_all((User(id=1, email="admin@example.test"), User(id=2, email="cook@example.test"),
                        User(id=3, email="other@example.test")))
            db.add(IngredientNutrition(id=1, ingredient_name="Fish sauce reference", unit_basis="100g",
                                       calories=90, protein_g=10, source="INMU", source_ref="reviewed example"))
            recipe = BaseRecipe(id=1, name="Legacy soup", ingredients=["เกลือเล็กน้อย (ตามชอบ)", "น้ำปลา"],
                                ingredient_quantities=[{"name": "น้ำปลา", "quantity_g": 20}],
                                instructions=["Add seasoning"], nutrition={}, servings=2)
            db.add(recipe)
            db.flush()
            db.add_all((
                BaseRecipeIngredientLink(id=1, base_recipe_id=1, position=0, original_name=recipe.ingredients[0]),
                BaseRecipeIngredientLink(id=2, base_recipe_id=1, position=1, original_name=recipe.ingredients[1],
                                         amount=20, unit="g"),
                GenerateHistory(user_id=2, source="generated", base_recipe_id=1, recipe_name="My soup",
                                recipe_data={"amount": "½ tsp"}),
            ))
            db.commit()

        def session():
            with Session(self.engine) as db:
                yield db

        self.enterContext(patch.dict(app.dependency_overrides, {get_db: session}))
        self.enterContext(patch.dict(os.environ, {"ADMIN_USER_IDS": "1"}))
        self.admin = self.client(1)
        self.cook = self.client(2)
        self.other = self.client(3)

    def client(self, user_id):
        client = TestClient(app)
        self.addCleanup(client.close)
        client.cookies.set("access_token", create_access_token(user_id))
        return client

    def create(self, name, *, aliases=(), units=("กรัม",), nutrition_id=None):
        result = self.admin.post("/api/admin/ingredients", headers=self.origin,
                                 json={"name": name, "aliases": aliases, "category": "Other",
                                       "units": units, "nutrition_id": nutrition_id})
        self.assertEqual(result.status_code, 201, result.text)
        return result.json()["data"]

    def review(self, items, revision=1, recipe_id=1):
        return self.admin.post(f"/api/admin/base-recipes/{recipe_id}/ingredient-links/review", headers=self.origin,
                               json={"expected_revision": revision, "items": items})

    def status(self, item, new_status, version=None):
        return self.admin.patch(f"/api/admin/ingredients/{item['id']}/status", headers=self.origin,
                                json={"expected_version": item["version"] if version is None else version,
                                      "status": new_status})

    def test_suggestions_require_explicit_review_and_keep_unreviewed_recipe_rows(self):
        salt = self.create("เกลือ", aliases=("Salt",))
        fish = self.create("น้ำปลา", aliases=("Fish sauce",), nutrition_id=1)
        self.assertEqual(self.cook.get("/api/admin/ingredients?q=salt").status_code, 403)
        details = self.admin.get("/api/admin/base-recipes/1/ingredient-links").json()["data"]
        self.assertEqual(details["items"][0]["suggestions"][0]["id"], salt["id"])
        self.assertIsNone(details["items"][0]["catalog_ingredient_id"])
        self.assertEqual(details["items"][1]["suggestions"][0]["nutrition"]["basis"], "100g")
        self.assertEqual(details["ingredient_quantities"][0]["quantity_g"], 20)

        confirmed = self.review([{"row_id": 2, "catalog_ingredient_id": fish["id"]}])
        self.assertEqual(confirmed.status_code, 200, confirmed.text)
        self.assertEqual(self.review([{"row_id": 1, "catalog_ingredient_id": salt["id"]}]).status_code, 409)
        recipe = self.cook.get("/api/recipes").json()["data"][0]
        self.assertEqual(recipe["revision"], 2)
        self.assertEqual(recipe["ingredients"][0]["name"], "เกลือเล็กน้อย (ตามชอบ)")
        self.assertEqual(recipe["ingredients"][0]["catalog_names"], [])
        self.assertIn("Fish sauce", recipe["ingredients"][1]["catalog_names"])
        self.assertEqual(recipe["nutrition"]["calories"], 9)
        self.assertNotEqual(recipe["nutrition"]["protein_g"], None)
        self.assertIsNone(recipe["nutrition"]["fat_g"])
        self.assertEqual(recipe["nutrition_calculation_status"], "limited")

    def test_retirement_checks_published_references_and_original_units(self):
        original = self.create("น้ำปลา")
        replacement = self.create("ซีอิ๊ว", units=("ช้อนโต๊ะ",))
        self.assertEqual(self.review([{"row_id": 2, "catalog_ingredient_id": original["id"]}]).status_code, 200)
        self.assertEqual(self.status(original, "pending_retirement").status_code, 200)
        options = self.cook.get("/api/ingredient-catalog").json()["data"]
        self.assertNotIn(original["id"], [row["id"] for row in options])
        blocked = self.status(original, "inactive", 2)
        self.assertEqual(blocked.json()["detail"]["references"][0]["recipe_id"], 1)
        response = self.review([{"row_id": 2, "catalog_ingredient_id": replacement["id"]}], revision=2)
        self.assertEqual(response.json()["detail"]["code"], "unsupported_ingredient_unit")
        response = self.review([{"row_id": 2, "catalog_ingredient_id": replacement["id"],
                                 "amount": 1, "unit": "ช้อนโต๊ะ"}], revision=2)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(self.status(original, "inactive", 2).status_code, 200)

    def test_fridge_links_allow_free_text_and_keep_inactive_existing_links(self):
        salt = self.create("เกลือ", aliases=("Salt",))
        fridge = "/api/user-ingredients"
        payload = {"name": "My Salt", "category": "Other", "catalog_ingredient_id": salt["id"]}
        created = self.cook.post(fridge, headers=self.origin, json=payload)
        self.assertEqual(created.json()["data"]["catalog_ingredient_id"], salt["id"], created.text)
        stock_id = created.json()["data"]["id"]
        self.assertEqual(self.status(salt, "pending_retirement").status_code, 200)
        self.assertEqual(self.status(salt, "inactive", 2).status_code, 200)
        self.assertEqual(self.cook.post(fridge, headers=self.origin, json=payload).status_code, 409)
        edit = {**payload, "name": "New brand name", "expiry_date": None, "quantity_amount": None, "quantity_unit": None}
        self.assertEqual(self.other.put(f"{fridge}/{stock_id}", headers=self.origin, json=edit).status_code, 404)
        kept = self.cook.put(f"{fridge}/{stock_id}", headers=self.origin, json=edit)
        self.assertEqual(kept.json()["data"]["catalog_ingredient_id"], salt["id"], kept.text)
        released = self.cook.put(f"{fridge}/{stock_id}", headers=self.origin,
                                 json={**edit, "catalog_ingredient_id": None})
        self.assertIsNone(released.json()["data"]["catalog_ingredient_id"])

    def test_publish_separates_draft_favorite_and_history(self):
        salt = self.create("เกลือ")
        path = "/api/admin/base-recipes"
        created = self.admin.post(path, headers=self.origin, json={"name": "New soup"})
        menu = created.json()["data"]
        self.assertEqual(menu["status"], "draft")
        self.assertNotIn(menu["id"], [row["id"] for row in self.cook.get("/api/recipes").json()["data"]])
        path += f"/{menu['id']}"
        draft = {"name": "Published soup", "servings": 1, "instructions": ["Add salt"], "source_ref": "Test source",
                 "ingredients": [{"catalog_ingredient_id": salt["id"], "note": "เล็กน้อย (ตามชอบ)"}]}
        saved = self.admin.put(path + "/draft", headers=self.origin, json={"expected_version": 0, "data": draft})
        self.assertEqual(saved.status_code, 200, saved.text)
        published = self.admin.post(path + "/publish", headers=self.origin,
                                    json={"expected_revision": 0, "expected_version": 1})
        self.assertEqual(published.status_code, 200, published.text)
        recipe_id = menu["id"]
        favorite = f"/api/base-favorites/{recipe_id}"
        self.assertEqual(self.cook.put(favorite, headers=self.origin).status_code, 200)
        self.assertEqual(self.other.get(favorite + "/recipe").status_code, 404)
        favorite_data = self.cook.get(favorite + "/recipe").json()["data"]
        self.assertEqual(favorite_data["nutrition_calculation_reasons"], ["quantity_to_taste: เกลือ"])
        self.assertIsNone(favorite_data["nutrition"])

        saved = self.admin.put(path + "/draft", headers=self.origin,
                               json={"expected_version": 2, "data": {**draft, "name": "Unpublished edits"}})
        self.assertEqual(saved.status_code, 200, saved.text)
        self.assertEqual(self.cook.get(favorite + "/recipe").json()["data"]["name"], "Published soup")
        disabled = self.admin.post(path + "/disable", headers=self.origin, json={"expected_revision": 1})
        self.assertEqual(disabled.status_code, 200, disabled.text)
        self.assertIn(recipe_id, self.cook.get("/api/base-favorites").json()["data"])
        last = self.cook.get(favorite + "/recipe").json()["data"]
        self.assertEqual((last["name"], last["availability"]), ("Published soup", "read_only"))
        self.assertEqual(self.other.put(favorite, headers=self.origin).status_code, 404)
        renamed = self.admin.patch(f"/api/admin/ingredients/{salt['id']}", headers=self.origin,
                                   json={"name": "Sea salt", "category": "Other", "units": ["กรัม"],
                                         "expected_version": salt["version"]})
        self.assertEqual(renamed.status_code, 200, renamed.text)
        self.assertEqual(self.cook.get(favorite + "/recipe").json()["data"], last)

        generation = {"recipe": {"id": recipe_id, "name": "client value"}, "ingredients": ["เกลือ"],
                      "preferences": {}, "base_recipe_revision": 1}
        self.assertEqual(self.cook.post("/api/generate-recipe-text", headers=self.origin, json=generation)
                         .json()["detail"]["code"], "base_recipe_unavailable")
        with Session(self.engine) as db:
            self.assertEqual(db.scalar(select(GenerateHistory)).recipe_data["amount"], "½ tsp")
            self.assertEqual(db.get(BaseRecipeRevision, (recipe_id, 1)).data["name"], "Published soup")

    def test_base_generation_reads_server_recipe_and_checks_revision(self):
        body = {"recipe": {"id": 1, "name": "Client-supplied title"}, "ingredients": ["น้ำปลา"],
                "preferences": {}, "base_recipe_revision": 2}
        url = "/api/generate-recipe-text"
        response = self.cook.post(url, headers=self.origin, json=body)
        self.assertEqual(response.status_code, 409, response.text)
        self.assertEqual(response.json()["detail"]["code"], "base_recipe_changed")
        with patch("main.run_generation_with_validation", return_value=(None, [])) as generate:
            body.pop("base_recipe_revision")
            self.cook.post(url, headers=self.origin, json=body)
        self.assertEqual(generate.call_args.args[4]["name"], "Legacy soup")

    def test_generation_uses_catalog_identity_from_owned_fridge_row(self):
        ingredient = self.create("น้ำปลา", aliases=("Nam pla",))
        stock = self.cook.post("/api/user-ingredients", headers=self.origin,
                               json={"name": "My brand", "catalog_ingredient_id": ingredient["id"]})
        item_id = stock.json()["data"]["id"]
        body = {"recipe": {"name": "Custom Recipe from Fridge"}, "preferences": {},
                "ingredients": [{"name": "My brand", "fridge_ingredient_id": item_id}]}
        with patch("main.run_generation_with_validation", return_value=(None, [])) as generate:
            self.cook.post("/api/generate-recipe-text", headers=self.origin, json=body)
            self.assertEqual(generate.call_args.args[1], ["น้ำปลา"])
            generate.reset_mock()
            result = self.other.post("/api/generate-recipe-text", headers=self.origin, json=body)
            self.assertEqual(result.json()["code"], "fridge_selection_stale")
            generate.assert_not_called()
            alias_stock = self.cook.post("/api/user-ingredients", headers=self.origin, json={"name": "Nam pla"})
            alias_id = alias_stock.json()["data"]["id"]
            alias_request = {**body, "recipe": {"id": 1}, "base_recipe_revision": 1,
                             "ingredients": [{"name": "Nam pla", "fridge_ingredient_id": alias_id}]}
            self.cook.post("/api/generate-recipe-text", headers=self.origin, json=alias_request)
            self.assertEqual(generate.call_args.args[1], ["น้ำปลา"])

    def test_saved_draft_must_be_rebased_after_replacing_a_published_ingredient(self):
        old = self.create("น้ำปลา")
        new = self.create("ซีอิ๊ว")
        path = "/api/admin/base-recipes/1"
        self.assertEqual(self.review([{"row_id": 2, "catalog_ingredient_id": old["id"]}]).status_code, 200)
        edited = {"name": "Revised soup", "servings": 2, "source_ref": "Source", "instructions": ["Cook"],
                  "ingredients": [{"catalog_ingredient_id": old["id"], "amount": 20, "unit": "g"}]}
        saved = self.admin.put(path + "/draft", headers=self.origin,
                               json={"expected_revision": 2, "expected_version": 0, "data": edited})
        self.assertEqual(saved.json()["data"]["base_revision"], 2)
        self.assertEqual(self.review([{"row_id": 2, "catalog_ingredient_id": new["id"]}], revision=2).status_code, 200)
        self.assertTrue(self.admin.get(path + "/draft").json()["data"]["stale"])
        self.assertEqual(self.admin.post(path + "/publish", headers=self.origin,
                                         json={"expected_revision": 3, "expected_version": 1})
                         .json()["detail"]["code"], "base_recipe_draft_stale")
        edited["ingredients"][0]["catalog_ingredient_id"] = new["id"]
        rebased = self.admin.put(path + "/draft", headers=self.origin,
                                 json={"expected_revision": 3, "expected_version": 1, "data": edited, "rebase": True})
        self.assertFalse(rebased.json()["data"]["stale"])
        self.assertEqual(self.admin.post(path + "/publish", headers=self.origin,
                                         json={"expected_revision": 3, "expected_version": 2}).status_code, 200)

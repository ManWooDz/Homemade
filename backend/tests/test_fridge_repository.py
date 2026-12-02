import os
import sys
import unittest
from datetime import date, timedelta
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from database.models import Notification, Base, User, UserIngredient
from fridge_repository import delete_user_ingredient, insert_user_ingredient, list_user_ingredients, update_user_ingredient


class FridgeRepositoryTests(unittest.TestCase):
    def test_add_time_migration_keeps_date_only_rows_and_requires_a_date(self):
        from alembic.migration import MigrationContext
        from alembic.operations import Operations
        path = Path(__file__).resolve().parents[1] / "alembic/versions/20261201_user_ingredient_expiry_time.py"
        spec = spec_from_file_location("expiry_time_migration", path)
        migration = module_from_spec(spec)
        spec.loader.exec_module(migration)
        self.assertEqual(migration.down_revision, "d1e2f3a4b5c6")
        engine = create_engine("sqlite:///:memory:")
        with engine.begin() as conn:
            conn.execute(text("CREATE TABLE user_ingredients (id INTEGER PRIMARY KEY, expiry_date DATE)"))
            conn.execute(text("INSERT INTO user_ingredients VALUES (1, '2026-10-15'), (2, NULL)"))
            with Operations.context(MigrationContext.configure(conn)):
                migration.upgrade()
            columns = {col["name"]: col for col in inspect(conn).get_columns("user_ingredients")}
            self.assertTrue(columns["expiry_time"]["nullable"])
            self.assertEqual(conn.execute(text("SELECT * FROM user_ingredients ORDER BY id")).all(),
                             [(1, "2026-10-15", None), (2, None, None)])
            with self.assertRaises(IntegrityError):
                conn.execute(text("UPDATE user_ingredients SET expiry_time = '00:00' WHERE id = 2"))
        engine.dispose()

    def test_time_order_within_date_and_relink_preserves_time(self):
        values = {"user_id": self.user_id, "name": "milk", "category": "Other", "image": None}
        today = date(2026, 12, 2)
        entered = [insert_user_ingredient(self.db, **values, expiry_date=today, expiry_time=clock)
                   for clock in (None, "11:10", "00:00", "11:10", "23:59")]
        other_date = insert_user_ingredient(self.db, **values, expiry_date=today + timedelta(days=1), expiry_time="00:00")
        self.assertEqual([item["id"] for item in list_user_ingredients(self.db, self.user_id)],
                         [entered[i]["id"] for i in (2, 1, 3, 4, 0)] + [other_date["id"]])
        relinked = update_user_ingredient(self.db, user_id=self.user_id, ingredient_id=entered[2]["id"], values=None,
                                          new_binding={"barcode": "8859568700769", "product_name": "milk", "sets": []})
        self.assertEqual((relinked["expiry_date"], relinked["expiry_time"]), (today.isoformat(), "00:00"))

    def test_barcode_binding_is_private_and_versioned_on_rename(self):
        snapshot = {"barcode": "8859568700769", "product_name": "Product A", "sets": []}
        created = insert_user_ingredient(
            self.db, user_id=self.user_id, name="milk", category="Other", image=None,
            nutrition_data={"calories": 42}, barcode_binding=snapshot,
        )
        product = created["barcode_product"]
        self.assertEqual((product["barcode"], product["name"], product["active"]),
                         (snapshot["barcode"], "Product A", True))
        self.assertEqual(created["nutrition_data"], {"calories": 42})
        values = {"name": "milk", "category": "Other", "expiry_date": None,
                  "quantity_amount": 1, "quantity_unit": "ลิตร"}
        updated = update_user_ingredient(self.db, user_id=self.user_id, ingredient_id=created["id"], values=values)
        self.assertEqual(updated["barcode_product"], product)
        values["name"] = "milk alternative"
        renamed = update_user_ingredient(self.db, user_id=self.user_id, ingredient_id=created["id"], values=values)
        self.assertFalse(renamed["barcode_product"]["active"])
        self.assertNotEqual(renamed["barcode_product"]["revision"], product["revision"])
        self.assertEqual(renamed["nutrition_data"], created["nutrition_data"])

    def test_update_preserves_legacy_quantity_and_product_provenance(self):
        row = UserIngredient(user_id=self.user_id, name="egg", category="Other", quantity="legacy", image="original.png", nutrition_data={"calories": 42})
        self.db.add(row)
        self.db.commit()
        values = {"name": "renamed", "category": "Vegetables", "expiry_date": None, "quantity_amount": None, "quantity_unit": None}
        self.assertIsNone(update_user_ingredient(self.db, user_id=self.user_id + 1, ingredient_id=row.id, values=values))
        result = update_user_ingredient(self.db, user_id=self.user_id, ingredient_id=row.id, values=values)
        self.assertEqual(result["name"], "renamed")
        self.assertEqual(row.quantity, "legacy")
        self.assertEqual(row.image, "original.png")
        self.assertEqual(row.nutrition_data, {"calories": 42})

    def setUp(self):
        engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(engine, tables=[User.__table__, Notification.__table__, UserIngredient.__table__])
        self.db = Session(engine)
        user = User(email="test@example.com")
        self.db.add(user)
        self.db.commit()
        self.user_id = user.id

    def tearDown(self):
        self.db.close()

    def test_legacy_quantity_is_preserved_but_not_exposed(self):
        row = UserIngredient(
            user_id=self.user_id, name="egg", category="Other", quantity="12 pieces", image="egg.png"
        )
        self.db.add(row)
        self.db.commit()

        result = list_user_ingredients(self.db, self.user_id)

        self.assertEqual(result[0]["name"], "egg")
        self.assertNotIn("quantity", result[0])
        stored = self.db.get(UserIngredient, result[0]["id"])
        self.assertEqual(stored.quantity, "12 pieces")

    def test_new_presence_row_stores_null_quantity(self):
        result = insert_user_ingredient(
            self.db,
            user_id=self.user_id,
            name="holy basil leaves",
            category="Vegetables",
            image="basil.png",
        )

        self.assertNotIn("quantity", result)
        stored = self.db.get(UserIngredient, result["id"])
        self.assertIsNone(stored.quantity)

    def test_delete_scopes_to_owning_user(self):
        other_user = User(email="other@example.com")
        self.db.add(other_user)
        self.db.commit()

        created = insert_user_ingredient(
            self.db, user_id=self.user_id, name="tofu", category="Other", image=None
        )

        self.assertFalse(
            delete_user_ingredient(self.db, user_id=other_user.id, ingredient_id=created["id"])
        )
        self.assertTrue(
            delete_user_ingredient(self.db, user_id=self.user_id, ingredient_id=created["id"])
        )

    def test_insert_stores_and_exposes_nutrition_data(self):
        nutrition = {"basis": "per_100g_or_ml", "calories": 42.0, "protein_g": 0.0, "carbs_g": 10.6, "fat_g": 0.0}
        result = insert_user_ingredient(
            self.db,
            user_id=self.user_id,
            name="cola",
            category="Other",
            image=None,
            nutrition_data=nutrition,
        )
        self.assertEqual(result["nutrition_data"], nutrition)
        stored = self.db.get(UserIngredient, result["id"])
        self.assertEqual(stored.nutrition_data, nutrition)

    def test_insert_without_nutrition_data_exposes_null(self):
        result = insert_user_ingredient(
            self.db, user_id=self.user_id, name="salt", category="Other", image=None
        )
        self.assertIsNone(result["nutrition_data"])

    def test_insert_stores_and_exposes_quantity(self):
        result = insert_user_ingredient(
            self.db,
            user_id=self.user_id,
            name="rice",
            category="Other",
            image=None,
            quantity_amount=2.5,
            quantity_unit="กก.",
        )
        self.assertEqual(result["quantity_amount"], 2.5)
        self.assertEqual(result["quantity_unit"], "กก.")

    def test_insert_without_quantity_exposes_null(self):
        result = insert_user_ingredient(
            self.db, user_id=self.user_id, name="pepper", category="Other", image=None
        )
        self.assertIsNone(result["quantity_amount"])
        self.assertIsNone(result["quantity_unit"])

    def test_insert_stores_and_exposes_expiry_date(self):
        expiry = date.today() + timedelta(days=5)
        result = insert_user_ingredient(
            self.db,
            user_id=self.user_id,
            name="milk",
            category="Other",
            image=None,
            expiry_date=expiry,
        )
        self.assertEqual(result["expiry_date"], expiry.isoformat())

    def test_insert_without_expiry_date_exposes_null(self):
        result = insert_user_ingredient(
            self.db, user_id=self.user_id, name="rice", category="Other", image=None
        )
        self.assertIsNone(result["expiry_date"])

    def test_list_orders_by_nearest_expiry_first_nulls_last(self):
        today = date.today()
        # Inserted deliberately out of the order they should come back in,
        # so the test can't pass on insertion order alone.
        insert_user_ingredient(
            self.db, user_id=self.user_id, name="no-expiry-item", category="Other", image=None
        )
        insert_user_ingredient(
            self.db,
            user_id=self.user_id,
            name="expires-later",
            category="Other",
            image=None,
            expiry_date=today + timedelta(days=10),
        )
        insert_user_ingredient(
            self.db,
            user_id=self.user_id,
            name="already-expired",
            category="Other",
            image=None,
            expiry_date=today - timedelta(days=1),
        )
        insert_user_ingredient(
            self.db,
            user_id=self.user_id,
            name="expires-soonest",
            category="Other",
            image=None,
            expiry_date=today + timedelta(days=1),
        )

        result = list_user_ingredients(self.db, self.user_id)

        self.assertEqual(
            [r["name"] for r in result],
            ["already-expired", "expires-soonest", "expires-later", "no-expiry-item"],
        )


if __name__ == "__main__":
    unittest.main()

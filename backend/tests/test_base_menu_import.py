import unittest

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from database.import_thai_base_menus import apply_drafts, review_rows
from database.models import Base, BaseRecipe, BaseRecipeDraft, BaseRecipeRevision


class ThaiBaseMenuImportTests(unittest.TestCase):
    def test_report_accounts_for_variants_non_menus_and_unstructured_sources(self):
        fish = "# ปลาทอด\n## เครื่องปรุง\n- ปลา 1 ตัว\n## น้ำจิ้ม\n- น้ำปลา\n## วิธีทอด\nทอดปลา"
        records = review_rows([
            ("ปลาทอด", fish), ("ปลาทอด", fish.replace("ทอดปลา", "ทอดไฟแรง")),
            ("การเทียบสำรับเป็นชุด", "# การจัดสำรับ"),
            ("เกี๊ยวกุ้ง", "# เกี๊ยวกุ้ง"), ("ไข่ดาว", "# ไข่ดาว\n## วิธีทำ\nทอดไข่"),
            ("ปลาทอดราดน้ำปลา", fish),
        ])
        self.assertEqual([row.number for row in records], [1, 2, 3, 4, 5, 6])
        self.assertEqual([row.status for row in records], [
            "review_same_title", "review_same_title", "reference_material", "review_original_source",
            "review_recipe_text", "draft_candidate",
        ])
        self.assertEqual(records[5].ingredients, ("ปลา 1 ตัว", "น้ำจิ้ม — น้ำปลา"))
        self.assertEqual(records[5].instructions, ("วิธีทอด", "ทอดปลา"))

    def test_apply_requires_an_initialized_menu_catalog(self):
        engine = create_engine("sqlite://")
        self.addCleanup(engine.dispose)
        Base.metadata.create_all(engine)
        records = review_rows([("ปลาทอด", "# ปลาทอด\n## เครื่องปรุง\n- ปลา\n## วิธีทอด\nทอดปลา")])
        with Session(engine) as db:
            with self.assertRaisesRegex(ValueError, "Initialize the base-menu catalog"):
                apply_drafts(db, records)
            self.assertEqual(db.scalars(select(BaseRecipe)).all(), [])

    def test_repeat_keeps_admin_edit_and_legacy_identity(self):
        engine = create_engine("sqlite://")
        self.addCleanup(engine.dispose)
        Base.metadata.create_all(engine)
        records = review_rows([
            ("ปลาทอด", "# ปลาทอด\n## เครื่องปรุง\n- ปลา 1 ตัว\n## วิธีทอด\nทอดปลา"),
            ("กุ้งทอด", "# กุ้งทอด\n## เครื่องปรุง\n- กุ้ง\n## วิธีทอด\nทอดกุ้ง"),
        ])
        with Session(engine) as db:
            db.add(BaseRecipe(id=41, name="กุ้งทอด", status="published", revision=3))
            db.add(BaseRecipeRevision(base_recipe_id=41, revision=3, data={"name": "กุ้งทอด"}))
            db.commit()

            first = apply_drafts(db, records)
            self.assertEqual([row["status"] for row in first], ["created", "name_conflict"])
            self.assertEqual(first[1]["recipe_id"], 41)
            recipe_id = first[0]["recipe_id"]
            db.commit()
            draft = db.get(BaseRecipeDraft, recipe_id)
            self.assertIsNone(draft.data["servings"])
            self.assertEqual(draft.data["ingredients"], [{
                "catalog_ingredient_id": None, "amount": None, "unit": None, "note": "ข้อความต้นทาง: ปลา 1 ตัว",
            }])
            self.assertIn("แถว 1", draft.data["source_ref"])
            draft.data = {**draft.data, "servings": 3}
            draft.version = 2
            db.get(BaseRecipe, recipe_id).name = "ปลาทอด (แอดมินแก้แล้ว)"
            db.commit()

            self.assertEqual(apply_drafts(db, records)[0], {"number": 1, "status": "already_imported", "recipe_id": recipe_id})
            db.commit()
            self.assertEqual(db.get(BaseRecipeDraft, recipe_id).data["servings"], 3)
            self.assertEqual(db.get(BaseRecipeDraft, recipe_id).version, 2)
            self.assertEqual(db.get(BaseRecipe, 41).revision, 3)
            self.assertEqual(db.get(BaseRecipe, recipe_id).status, "draft")
            self.assertEqual(len(db.scalars(select(BaseRecipe)).all()), 2)
            self.assertIsNone(db.get(BaseRecipeRevision, (recipe_id, 1)))

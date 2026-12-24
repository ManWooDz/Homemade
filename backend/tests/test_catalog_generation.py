import json
from pathlib import Path
import unittest
from unittest.mock import Mock, patch

from main import validate_recipe
from nutrition.calculator import FridgeNutritionContext, compute_recipe_nutrition
from nutrition.lookup import MacroValues, NutritionMatch
from nutrition.parser import parse_ingredient_string
from recipe_checks import catalog_title_index, check_core, check_ingredients, check_logic
from recipe_instructions import instruction_registry, normalize_generated_recipe


def recipe(names, steps, title="Sample Dish"):
    return normalize_generated_recipe({
        "recipe_name": title, "servings": 1, "diet_tags": ["Dinner"],
        "safety_warning": "คำเตือน", "adjusted_ingredients": [name + " 10 กรัม" for name in names],
        "instructions": [{"action": action, "ingredients": ingredients, "targets": targets, "excluded": []}
                         for action, ingredients, targets in steps],
        "nutrition": {"basis": "per_serving", "calories": 100, "protein_g": 10, "fat_g": 5, "carbs_g": 2},
    }, names, require_workflow=True)


class CatalogGenerationTests(unittest.TestCase):
    def test_core_checks_every_name_in_the_299_item_catalog_release(self):
        catalog = Path(__file__).resolve().parents[2] / "catalog"
        entries = json.loads((catalog / "approved-2026-12-12.json").read_text(encoding="utf-8"))["items"]
        selected = json.loads((catalog / "selected-references.json").read_text(encoding="utf-8"))
        entries.update({name: data for name, data in selected.items() if "aliases" in data})
        for manifest in catalog.glob("additions-*.json"):
            for entry in json.loads(manifest.read_text(encoding="utf-8")):
                entries[entry["name"]] = entry
        # The release renames the ingredient when linking the published menus.
        shoyu = entries.pop("โชยุ")
        shoyu["aliases"].append("โชยุ")
        entries["โชยุ (ถั่วเหลืองและข้าวสาลี)"] = shoyu
        labels = {name: {name, *data.get("aliases", ())} for name, data in entries.items()}
        self.assertEqual(len(labels), 299)
        self.assertEqual(sum(map(len, labels.values())), 473)
        index = catalog_title_index(
            (ingredient_id, label) for ingredient_id, names in enumerate(labels.values(), 1) for label in names
        )
        for ingredient, names in labels.items():
            for name in names:
                with self.subTest(ingredient=ingredient, name=name):
                    candidate = {"recipe_name": name, "adjusted_ingredients": [ingredient + " 100 กรัม"]}
                    self.assertEqual(check_core(candidate, [ingredient], title_catalog=index), (True, "OK"))
                    candidate["adjusted_ingredients"] = []
                    self.assertIn("Missing named ingredient", check_core(candidate, [ingredient], title_catalog=index)[1])

    def test_core_catalog_prefers_full_names_and_keeps_varieties_distinct(self):
        index = catalog_title_index([
            (1, "เห็ดหอม"), (1, "shiitake mushroom"), (2, "เห็ดหอมแห้ง"), (2, "dried shiitake mushroom"),
            (3, "มะเขือเทศ"), (3, "tomato"), (4, "มะเขือเทศตากแห้ง"), (4, "sun-dried tomato"),
            (5, "shared name"), (6, "shared name"),
        ])
        for title, ingredient, expected in (
            ("Shiitake Mushrooms", "เห็ดหอม", True),
            ("Dried Shiitake Mushrooms", "เห็ดหอม", False),
            ("Tomatoes", "มะเขือเทศ", True),
            ("Sun-Dried Tomatoes", "มะเขือเทศ", False),
        ):
            with self.subTest(title=title):
                candidate = {"recipe_name": title, "adjusted_ingredients": [ingredient + " 100 กรัม"]}
                self.assertEqual(check_core(candidate, [ingredient], title_catalog=index)[0], expected)
        candidate = {"recipe_name": "Shared Name", "adjusted_ingredients": ["shared name 100 g"]}
        self.assertIn("Ambiguous named ingredient", check_core(candidate, ["shared name"], title_catalog=index)[1])

    def test_specific_raw_ingredients_still_require_explicit_cooking(self):
        for name in ("กุ้งดิบแกะเปลือก", "เนื้อสันในวัว", "หมูสับ", "ไข่ไก่"):
            with self.subTest(name=name):
                serve = ("serve", [], ["i1"])
                for steps in ([serve], [("heat", ["i1"], []), serve], [serve, ("boil", ["i1"], [])]):
                    self.assertFalse(check_logic(recipe([name], steps))[0])
                self.assertTrue(check_logic(recipe([name], [("boil", ["i1"], []), serve]))[0])
                self.assertFalse(check_logic(recipe([name, "ผักชี"], [("serve", [], ["i2"])]))[0])

    def test_chicken_breast_and_fish_require_cooking_before_serving(self):
        serve = ("serve", [], ["i1"])
        heat = ("heat", ["i1"], [])
        cook = ("boil", ["i1"], [])
        for name in (
            "อกไก่", "chicken breast", "อกไก่ดิบลอกหนัง", "raw boneless skinless chicken breast",
            "อกไก่ลอกหนัง", "skinless chicken breast", "ปลา", "fish",
        ):
            for steps in ([serve], [heat, serve], [serve, cook], [cook, serve]):
                with self.subTest(name=name, actions=[step[0] for step in steps]):
                    result = validate_recipe(recipe([name], steps), [name], {})
                    if steps == [cook, serve]:
                        self.assertEqual(result["status"], "pass", result)
                    else:
                        self.assertEqual(result["status"], "fail", result)
                        self.assertIn("Missing explicit cooking before serving", result["reason"])

    def test_cooked_chicken_and_fish_can_be_served_directly(self):
        for name in ("อกไก่ต้ม", "ปลาสุก", "cooked chicken breast", "cooked fish"):
            with self.subTest(name=name):
                result = validate_recipe(recipe([name], [("serve", [], ["i1"])]), [name], {})
                self.assertEqual(result["status"], "pass", result)

    def test_no_adding_broth_to_already_served_noodles(self):
        names = ["เส้นราเมนสด", "น้ำซุปกระดูกหมูทงคตสึ"]
        serve = ("serve", [], ["i1"])
        add = ("add", ["i2"], ["i1"])
        self.assertFalse(check_logic(recipe(names, [serve, add, serve]))[0])
        self.assertTrue(check_logic(recipe(names, [add, serve]))[0])

    def test_title_references_do_not_permit_ingredient_substitution(self):
        for specific, general in (("เส้นราเมนสด", "ramen"), ("คีนัวสุก", "quinoa"),
                                  ("เนยสดจืด", "butter"), ("กุ้งดิบแกะเปลือก", "shrimps"),
                                  ("เนื้อสันในวัว", "beef"), ("มะกอกคาลามาตาแกะเมล็ดในน้ำเกลือ", "olives")):
            with self.subTest(specific=specific):
                dish = recipe([specific], [("boil", ["i1"], [])], general)
                self.assertTrue(check_core(dish, [specific])[0])
                self.assertFalse(check_ingredients(dish, [general])[0])
                self.assertFalse(check_core(dict(dish, recipe_name="Chicken"), [specific])[0])

    def test_soybean_oil_must_be_used_before_frying(self):
        names = ["น้ำมันถั่วเหลือง", "หมูสับ"]
        fry = ("stir_fry", ["i2"], [])
        self.assertTrue(check_logic(recipe(names, [("heat", ["i1"], []), fry]))[0])
        self.assertFalse(check_logic(recipe(names, [fry]))[0])
        self.assertFalse(check_logic(recipe(["น้ำมันหอย", "หมูสับ"], [("heat", ["i1"], []), fry]))[0])

    def test_wrong_oil_reference_gives_id_without_accepting_substitution(self):
        names = ["น้ำมันพืช", "หมูสับ"]
        oil = next(k for k, v in instruction_registry(names).items() if v == "oil")
        with self.assertRaisesRegex(ValueError, "i1=น้ำมันพืช"):
            recipe(names, [("heat", [oil], []), ("stir_fry", ["i2"], [])])

    def test_catalog_reference_precedes_name_lookup_and_zero_constants(self):
        for name in ("เกลือ", "น้ำปลา", "โชยุ (ถั่วเหลืองและข้าวสาลี)", "ซอสมะขามเปียกเข้มข้น คนอร์ (มีแป้งสาลี)"):
            with self.subTest(name=name):
                raw = name + " 20 กรัม"
                match = NutritionMatch(42, MacroValues(100, 7, 1, 2), "USDA", "fixture", None, None, "100g")
                context = FridgeNutritionContext(nutrition_id=42, catalog_name=name)
                with patch("nutrition.calculator.match_ingredient_id", return_value=match) as lookup:
                    result = compute_recipe_nutrition(None, [raw], [], 2, None, fridge_context={raw: context})
                lookup.assert_called_once_with(None, 42)
                self.assertEqual(result.nutrition["calories"], 10)
                self.assertEqual(result.ingredient_evidence[0]["source_ref"], "fixture")
                if "(" in name:
                    self.assertEqual(parse_ingredient_string(raw).parse_status, "unparsed")
                    self.assertEqual(parse_ingredient_string(name + " (extra) 10 กรัม", catalog_name=name).parse_status, "unparsed")

    def test_catalog_volume_uses_ml_only_and_never_feeds_ml_to_gram_estimator(self):
        match = NutritionMatch(42, MacroValues(32, 4.14, None, 0), "INMU", "N134", None, None, "100ml")
        context = FridgeNutritionContext(nutrition_id=42, catalog_name="ซีอิ๊วขาว")
        estimator = Mock()
        for amount, calories in [("8.4 มล.", 2.7), ("0.1 ลิตร", 32), ("10 กรัม", None)]:
            raw = "ซีอิ๊วขาว " + amount
            with patch("nutrition.calculator.match_ingredient_id", return_value=match):
                result = compute_recipe_nutrition(None, [raw], [], 1, estimator,
                    fridge_context={raw: context}, target_keys=("calories", "carbs_g"))
            self.assertEqual(result.nutrition["calories"], calories)
            self.assertIsNone(result.target_nutrients["carbs_g"]["actual"])
            if calories:
                self.assertEqual(result.ingredient_evidence[0]["converted_quantity"]["unit"], "ml")
            estimator.estimate.assert_not_called()

    def test_selected_labels_override_catalog_macros(self):
        raw = "น้ำปลา 20 กรัม"
        macros = dict(calories=25, protein_g=1, carbs_g=3, fat_g=1)
        manual = dict(active=True, basis={"kind": "100g"}, **macros)
        barcode = {"barcode": "8859568700769", "product_name": "Example", "sets": [{
            "label_source": "packaging", "carbohydrate_kind": "total",
            "basis": {"quantity": 100, "unit": "g"}, "macros": macros}]}
        for fields, source in (({"manual_label": manual}, "manual_product_label"),
                               ({"barcode": barcode}, "product_label")):
            context = FridgeNutritionContext(nutrition_id=42, catalog_name="น้ำปลา", **fields)
            with patch("nutrition.calculator.match_ingredient_id") as lookup:
                result = compute_recipe_nutrition(None, [raw], [], 1, None, fridge_context={raw: context})
                lookup.assert_not_called()
            self.assertEqual(result.nutrition["calories"], 5)
            self.assertEqual(result.ingredient_evidence[0]["source"], source)

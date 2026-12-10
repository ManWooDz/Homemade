from copy import deepcopy
import json
import unittest

from recipe_instructions import (
    generation_schema, instruction_registry, normalize_generated_recipe,
    instruction_uses, public_recipe,
)
from recipe_checks import check_ingredients, check_logic


def wire_recipe():
    return {"recipe_name": "Spinach Salad", "servings": 1,
            "estimated_total_time": {"min_minutes": 5, "max_minutes": 10},
            "adjusted_ingredients": ["ผักปวยเล้ง 100 กรัม", "แตงกวา 50 กรัม"],
            "instructions": [{"action": "mix", "ingredients": ["i1", "i2"], "targets": [], "excluded": []}],
            "diet_tags": ["Thai"], "safety_warning": "ระวังความร้อน",
            "nutrition": {"basis": "per_serving", "calories": 100, "protein_g": 2, "carbs_g": 10, "fat_g": 5}}


SELECTED = ["spinach", "cucumber"]


class StructuredInstructionTests(unittest.TestCase):
    def test_total_time_is_preserved_without_changing_input(self):
        raw = wire_recipe()
        original = deepcopy(raw)
        recipe = normalize_generated_recipe(raw, SELECTED)
        self.assertEqual(public_recipe(recipe)["estimated_total_time"], raw["estimated_total_time"])
        self.assertEqual(raw, original)
        time_schema = generation_schema(SELECTED)["properties"]["estimated_total_time"]["anyOf"]
        self.assertEqual(time_schema[1], {"type": "null"})
        self.assertFalse(time_schema[0]["additionalProperties"])
        self.assertEqual(time_schema[0]["properties"]["min_minutes"]["minimum"], 1)

    def test_missing_or_invalid_total_time_alone_becomes_unknown(self):
        for value in (None, {}, [], "15–20", {"min_minutes": 1},
                      {"min_minutes": 20, "max_minutes": 10},
                      {"min_minutes": 1, "max_minutes": 5, "text": "extra"}):
            with self.subTest(value=value):
                raw = wire_recipe()
                raw["estimated_total_time"] = value
                original = deepcopy(raw)
                self.assertIsNone(normalize_generated_recipe(raw, SELECTED)["estimated_total_time"])
                self.assertEqual(raw, original)
        for value in (True, 0, -1, 1.5, "5", float("nan"), float("inf"), 2**53, 10**400):
            for key in ("min_minutes", "max_minutes"):
                with self.subTest(value=value, key=key):
                    raw = wire_recipe()
                    raw["estimated_total_time"][key] = value
                    self.assertIsNone(normalize_generated_recipe(raw, SELECTED)["estimated_total_time"])
        raw = wire_recipe()
        raw.pop("estimated_total_time")
        self.assertIsNone(normalize_generated_recipe(raw, SELECTED)["estimated_total_time"])
        for key in ("servings", "nutrition", "safety_warning"):
            with self.subTest(missing=key):
                invalid = {**raw, "estimated_total_time": "bad"}
                invalid.pop(key)
                with self.assertRaises(ValueError):
                    normalize_generated_recipe(invalid, SELECTED)

    def test_mix_has_no_kale_false_positive_and_preserves_public_strings(self):
        raw = wire_recipe()
        original = deepcopy(raw)
        recipe = normalize_generated_recipe(raw, SELECTED)
        self.assertEqual(raw, original)
        self.assertIn("คลุกเคล้า", recipe["instructions"][0])
        self.assertEqual(check_logic(recipe), (True, "OK"))
        self.assertEqual(check_ingredients(recipe, SELECTED), (True, "OK"))
        self.assertEqual(instruction_uses(recipe)[0], ["spinach", "cucumber"])
        shown = public_recipe(recipe)
        self.assertNotIn("_instruction_plan", shown)
        self.assertTrue(all(isinstance(step, str) for step in shown["instructions"]))
        json.dumps(shown, ensure_ascii=False)

    def test_excluded_known_food_does_not_require_a_declaration(self):
        raw = wire_recipe()
        raw["instructions"][0]["excluded"] = ["i3"]
        recipe = normalize_generated_recipe(raw, SELECTED + ["shrimp"])
        self.assertIn("ไม่ใส่", recipe["instructions"][0])
        self.assertNotIn("shrimp", instruction_uses(recipe)[0])
        self.assertTrue(check_logic(recipe)[0])

    def test_unknown_undeclared_and_conflicting_ids_are_rejected(self):
        for change in [
            {"ingredients": ["i999"]},
            {"ingredients": ["i3"]},
            {"ingredients": ["i1"], "excluded": ["i1"]},
            {"ingredients": ["i1", "i1"]},
            {"excluded": ["i999"]},
        ]:
            with self.subTest(change=change):
                raw = wire_recipe()
                raw["instructions"][0].update(change)
                with self.assertRaises(ValueError):
                    normalize_generated_recipe(raw, SELECTED + ["shrimp"])

    def test_free_text_foreign_scripts_and_hidden_food_fields_are_rejected(self):
        for steps in [
            ["คลุกผักแล้วใส่ทุเรียน"],
            [{"action": "mix", "ingredients": ["i1"], "excluded": [], "text": "เติมทุเรียน"}],
            [{"action": "เติมทุเรียน", "ingredients": ["i1"], "excluded": []}],
            [{"action": "mix", "ingredients": ["ทุเรียน"], "excluded": []}],
            [{"action": "mix", "ingredients": ["i1"], "excluded": [], "detail": "加入虾"}],
        ]:
            raw = wire_recipe()
            raw["instructions"] = steps
            with self.subTest(steps=steps), self.assertRaises(ValueError):
                normalize_generated_recipe(raw, SELECTED)
        raw = wire_recipe()
        raw["safety_warning"] = "ระวัง 开"
        with self.assertRaises(ValueError):
            normalize_generated_recipe(raw, SELECTED)

    def test_custom_selected_food_and_thai_action_junctions(self):
        for name in ["ทุเรียน", "dragon fruit", "cherry tomatoes", "เต้าหู้ทอด", "fried tofu"]:
            raw = wire_recipe()
            raw["recipe_name"] = "Prepared Food"
            raw["adjusted_ingredients"] = [name + " 100 กรัม"]
            raw["instructions"] = [{"action": "cut", "ingredients": ["i1"], "excluded": []}]
            recipe = normalize_generated_recipe(raw, [name])
            self.assertEqual(check_logic(recipe), (True, "OK"))
            self.assertTrue(check_ingredients(recipe, [name])[0])

    def test_oil_rules_still_require_declared_and_used_oil(self):
        raw = wire_recipe()
        raw["instructions"][0]["action"] = "stir_fry"
        self.assertFalse(check_logic(normalize_generated_recipe(raw, SELECTED))[0])
        refs = instruction_registry(SELECTED)
        oil_id = next(key for key, value in refs.items() if value == "oil")
        raw["adjusted_ingredients"].append("น้ำมัน 1 ช้อนโต๊ะ")
        self.assertFalse(check_logic(normalize_generated_recipe(raw, SELECTED))[0])
        raw["instructions"][0]["ingredients"].append(oil_id)
        self.assertTrue(check_logic(normalize_generated_recipe(raw, SELECTED))[0])
        raw["instructions"][0].update(action="air_fry", ingredients=["i1"])
        self.assertTrue(check_logic(normalize_generated_recipe(raw, SELECTED))[0])

    def test_forged_or_mutated_internal_plan_cannot_bypass_checks(self):
        recipe = normalize_generated_recipe(wire_recipe(), SELECTED)
        recipe["instructions"][0] += " แล้วเติมทุเรียน"
        with self.assertRaises(ValueError):
            instruction_uses(recipe)
        self.assertFalse(check_ingredients(recipe, SELECTED)[0])
        raw = wire_recipe()
        raw["_instruction_plan"] = []
        with self.assertRaises(ValueError):
            normalize_generated_recipe(raw, SELECTED)

    def test_timing_is_numeric_and_unknown_step_fields_fail_closed(self):
        for value in [True, -1, 0, float("nan"), float("inf"), "จนเป็นสีน้ำตาล"]:
            raw = wire_recipe()
            raw["instructions"][0]["minutes"] = value
            with self.subTest(value=value), self.assertRaises(ValueError):
                normalize_generated_recipe(raw, SELECTED)
        raw = wire_recipe()
        raw["instructions"][0].update(action="bake", minutes=2, temperature_c=180)
        recipe = normalize_generated_recipe(raw, SELECTED)
        self.assertIn("2 นาที", recipe["instructions"][0])
        self.assertIn("180", recipe["instructions"][0])

    def test_salad_steps_read_naturally_without_arbitrary_timing(self):
        selected = ["เคล", "อะโวคาโด", "มะเขือเทศเชอร์รี", "คีนัว", "เมล็ดฟักทอง"]
        raw = wire_recipe()
        raw.update(recipe_name="Quinoa Salad",
                   adjusted_ingredients=[name + " 50 กรัม" for name in selected],
                   instructions=[
                       {"action": "cut", "ingredients": ["i2", "i3"], "targets": [], "excluded": [], "minutes": 3},
                       {"action": "add", "ingredients": ["i4", "i2", "i3", "i5"], "targets": ["i1"], "excluded": [], "minutes": 1},
                       {"action": "serve", "ingredients": [], "targets": ["i1"], "excluded": [], "minutes": 1},
                   ])
        recipe = normalize_generated_recipe(raw, selected, require_workflow=True)
        self.assertEqual(public_recipe(recipe)["instructions"], [
            "หั่นอะโวคาโด แล้วผ่าครึ่งมะเขือเทศเชอร์รี",
            "ใส่คีนัว อะโวคาโด มะเขือเทศเชอร์รี และเมล็ดฟักทองลงไปรวมกับเคล",
            "จัดเสิร์ฟ",
        ])
        self.assertEqual(instruction_uses(recipe), [
            ["avocado", "cherry tomatoes"],
            ["quinoa", "avocado", "cherry tomatoes", "pumpkin seeds", "kale"],
            ["kale"],
        ])
        self.assertEqual(public_recipe(recipe)["estimated_total_time"], raw["estimated_total_time"])

    def test_kale_salad_uses_the_requested_preparation_and_seasoning_wording(self):
        selected = ["kale", "quinoa", "avocado", "cherry tomatoes", "olive oil", "salt", "black pepper"]
        raw = wire_recipe()
        raw.update(recipe_name="Superfood Kale and Quinoa Salad",
                   adjusted_ingredients=["เคล 2 ถ้วยตวง", "คีนัว 1/2 ถ้วยตวง", "อะโวคาโด 1/2 ผล",
                                         "มะเขือเทศเชอร์รี 1/2 ถ้วยตวง", "น้ำมันมะกอก 1 ช้อนโต๊ะ",
                                         "เกลือ เล็กน้อย", "พริกไทยดำ เล็กน้อย"])
        raw["instructions"] = [
            {"action": "mix", "ingredients": ["i5", "i1"], "targets": [], "excluded": []},
            {"action": "slice", "ingredients": ["i4", "i3"], "targets": [], "excluded": []},
            {"action": "add", "ingredients": ["i2", "i3", "i4"], "targets": ["i1"], "excluded": []},
            {"action": "season", "ingredients": ["i7", "i6"], "targets": ["i1"], "excluded": []},
        ]
        recipe = normalize_generated_recipe(raw, selected)
        self.assertEqual(public_recipe(recipe)["instructions"], [
            "คลุกผักเคลกับน้ำมันมะกอกให้ทั่ว",
            "หั่นอะโวคาโด แล้วผ่าครึ่งมะเขือเทศเชอร์รี",
            "ใส่คีนัว อะโวคาโด และมะเขือเทศเชอร์รีลงไปรวมกับเคล",
            "ปรุงรสสลัดด้วยเกลือและพริกไทยดำ",
        ])
        self.assertEqual(instruction_uses(recipe), [
            ["olive oil", "kale"],
            ["cherry tomatoes", "avocado"],
            ["quinoa", "avocado", "cherry tomatoes", "kale"],
            ["black pepper", "salt", "kale"],
        ])
        self.assertTrue(check_ingredients(recipe, selected)[0])
        self.assertTrue(check_logic(recipe)[0])

    def test_seasoning_only_the_kale_before_combining_does_not_name_the_salad(self):
        selected = ["kale", "quinoa", "avocado", "cherry tomatoes", "salt", "black pepper"]
        raw = wire_recipe()
        raw.update(recipe_name="Quinoa Kale Salad",
                   adjusted_ingredients=["เคล 2 ถ้วยตวง", "คีนัว 1/2 ถ้วยตวง", "อะโวคาโด 1/2 ผล",
                                         "มะเขือเทศเชอร์รี 1/2 ถ้วยตวง", "เกลือ เล็กน้อย", "พริกไทยดำ เล็กน้อย"])
        raw["instructions"] = [
            {"action": "season", "ingredients": ["i5", "i6"], "targets": ["i1"], "excluded": []},
            {"action": "add", "ingredients": ["i2", "i3", "i4"], "targets": ["i1"], "excluded": []},
        ]
        recipe = normalize_generated_recipe(raw, selected)
        self.assertEqual(recipe["instructions"][0], "ปรุงรสเคลด้วยเกลือและพริกไทยดำ")

    def test_combined_salad_addition_keeps_food_and_seasoning_in_separate_validated_steps(self):
        selected = ["kale", "quinoa", "avocado", "cherry tomatoes", "salt", "black pepper", "pumpkin seeds"]
        raw = wire_recipe()
        raw.update(recipe_name="Superfood Quinoa and Kale Salad",
                   adjusted_ingredients=["เคล 50 กรัม", "คีนัว 50 กรัม", "อะโวคาโด 100 กรัม",
                                         "มะเขือเทศเชอร์รี 50 กรัม", "เกลือเล็กน้อย", "พริกไทยดำเล็กน้อย"])
        raw["instructions"] = [
            {"action": "cut", "ingredients": ["i3", "i4"], "targets": [], "excluded": []},
            {"action": "add", "ingredients": ["i2", "i5", "i3", "i4", "i6"], "targets": ["i1"], "excluded": ["i7"]},
        ]
        original = deepcopy(raw)
        recipe = normalize_generated_recipe(raw, selected)
        self.assertEqual(recipe["instructions"], [
            "หั่นอะโวคาโด แล้วผ่าครึ่งมะเขือเทศเชอร์รี",
            "ใส่คีนัว อะโวคาโด และมะเขือเทศเชอร์รีลงไปรวมกับเคล โดยไม่ใส่เมล็ดฟักทอง",
            "ปรุงรสสลัดด้วยเกลือและพริกไทยดำ",
        ])
        self.assertEqual(instruction_uses(recipe), [
            ["avocado", "cherry tomatoes"],
            ["quinoa", "avocado", "cherry tomatoes", "kale"],
            ["salt", "black pepper", "kale"],
        ])
        self.assertTrue(check_ingredients(recipe, selected)[0])
        self.assertTrue(check_logic(recipe)[0])
        self.assertEqual(raw, original)
        self.assertEqual(recipe["adjusted_ingredients"], raw["adjusted_ingredients"])

        raw["adjusted_ingredients"].pop()
        with self.assertRaisesRegex(ValueError, "Undeclared ingredient in step 2: i6=พริกไทยดำ"):
            normalize_generated_recipe(raw, selected)

    def test_combined_addition_with_only_one_seasoning_remains_one_step(self):
        selected = ["kale", "quinoa", "avocado", "cherry tomatoes", "salt"]
        raw = wire_recipe()
        raw.update(recipe_name="Quinoa Kale Salad",
                   adjusted_ingredients=["เคล 50 กรัม", "คีนัว 50 กรัม", "อะโวคาโด 100 กรัม",
                                         "มะเขือเทศเชอร์รี 50 กรัม", "เกลือเล็กน้อย"])
        raw["instructions"] = [
            {"action": "add", "ingredients": ["i2", "i3", "i4", "i5"], "targets": ["i1"], "excluded": []},
        ]
        recipe = normalize_generated_recipe(raw, selected)
        self.assertEqual(recipe["instructions"], ["ใส่คีนัว อะโวคาโด มะเขือเทศเชอร์รี และเกลือลงไปรวมกับเคล"])
        self.assertEqual(instruction_uses(recipe), [["quinoa", "avocado", "cherry tomatoes", "salt", "kale"]])

    def test_step_metadata_is_displayed_only_where_useful(self):
        for action in ("wash", "mix", "beat", "drain", "set_aside", "rest", "marinate", "heat", "boil"):
            with self.subTest(action=action):
                raw = wire_recipe()
                raw["instructions"][0].update(action=action, minutes=2, temperature_c=180)
                [text] = normalize_generated_recipe(raw, SELECTED)["instructions"]
                self.assertEqual("2 นาที" in text, action in ("rest", "marinate", "heat", "boil"))
                self.assertEqual("180 องศาเซลเซียส" in text, action in ("heat", "boil"))

    def test_boiling_quinoa_in_water_only_describes_quinoa_as_getting_cooked(self):
        selected = ["quinoa", "water"]
        raw = wire_recipe()
        raw.update(recipe_name="Cooked Quinoa", adjusted_ingredients=["คีนัว 50 กรัม", "น้ำเปล่า 120 มิลลิลิตร"],
                   instructions=[{"action": "boil", "ingredients": ["i1", "i2"], "targets": [],
                                  "excluded": [], "minutes": 12, "temperature_c": 100}])
        recipe = normalize_generated_recipe(raw, selected)
        self.assertEqual(public_recipe(recipe)["instructions"], ["ต้มคีนัวในน้ำเปล่า ประมาณ 12 นาที หรือจนคีนัวสุก"])
        self.assertEqual(instruction_uses(recipe), [["quinoa", "water"]])
        self.assertTrue(check_ingredients(recipe, selected)[0])
        self.assertTrue(check_logic(recipe)[0])

    def test_boiling_in_water_without_a_duration_keeps_the_cooking_cue(self):
        selected = ["quinoa", "water"]
        raw = wire_recipe()
        raw.update(adjusted_ingredients=["คีนัว 50 กรัม", "น้ำเปล่า 120 มิลลิลิตร"],
                   instructions=[{"action": "boil", "ingredients": ["i2", "i1"], "targets": [], "excluded": []}])
        self.assertEqual(normalize_generated_recipe(raw, selected)["instructions"], ["ต้มคีนัวในน้ำเปล่าจนคีนัวสุก"])
        raw["instructions"][0]["temperature_c"] = 98
        self.assertEqual(normalize_generated_recipe(raw, selected)["instructions"],
                         ["ต้มคีนัวในน้ำเปล่า ที่อุณหภูมิ 98 องศาเซลเซียส จนคีนัวสุก"])

    def test_boiling_only_water_uses_the_boiling_cue(self):
        raw = wire_recipe()
        raw.update(adjusted_ingredients=["น้ำเปล่า 120 มิลลิลิตร"],
                   instructions=[{"action": "boil", "ingredients": ["i1"], "targets": [], "excluded": []}])
        self.assertEqual(normalize_generated_recipe(raw, ["water"])["instructions"], ["ต้มน้ำเปล่าให้เดือด"])

    def test_serving_retains_garnish_and_identifies_separate_food(self):
        for action, expected in (
            ("serve", "จัดเสิร์ฟผักปวยเล้งพร้อมแตงกวา"),
            ("serve_separately", "จัดเสิร์ฟผักปวยเล้งแยกต่างหาก พร้อมแตงกวา"),
        ):
            with self.subTest(action=action):
                raw = wire_recipe()
                raw["instructions"][0].update(action=action, ingredients=["i2"], targets=["i1"])
                self.assertEqual(normalize_generated_recipe(raw, SELECTED)["instructions"], [expected])

    def test_topping_names_the_salad_or_the_referenced_food(self):
        selected = ["kale", "pumpkin seeds"]
        for name, target in (("Superfood Quinoa and Kale Salad", "สลัด"), ("Prepared Kale", "เคล")):
            with self.subTest(name=name):
                raw = wire_recipe()
                raw.update(recipe_name=name, adjusted_ingredients=["เคล 50 กรัม", "เมล็ดฟักทอง 15 กรัม"],
                           instructions=[{"action": "serve_topped", "ingredients": ["i2"], "targets": ["i1"],
                                          "excluded": [], "minutes": 1}])
                recipe = normalize_generated_recipe(raw, selected)
                self.assertEqual(public_recipe(recipe)["instructions"], [f"โรยเมล็ดฟักทองบน{target} แล้วจัดเสิร์ฟ"])
                self.assertEqual(instruction_uses(recipe), [["pumpkin seeds", "kale"]])
                self.assertTrue(check_ingredients(recipe, selected)[0])

    def test_pepper_variants_remain_distinct_and_need_their_own_declarations(self):
        registry = instruction_registry(SELECTED)
        for declared, used in (("pepper", "black pepper"), ("black pepper", "pepper")):
            with self.subTest(declared=declared, used=used):
                refs = {name: ref for ref, name in registry.items()}
                labels = {"pepper": "พริกไทย", "black pepper": "พริกไทยดำ"}
                line = labels[declared] + " เล็กน้อย"
                raw = wire_recipe()
                raw["adjusted_ingredients"].append(line)
                raw["instructions"][0].update(action="season", ingredients=[refs[used]], targets=["i1"])
                with self.assertRaisesRegex(ValueError, rf"Undeclared ingredient in step 1: {refs[used]}={labels[used]}.*{refs[declared]}={labels[declared]}"):
                    normalize_generated_recipe(raw, SELECTED)
                raw["instructions"][0]["ingredients"] = [refs[declared]]
                recipe = normalize_generated_recipe(raw, SELECTED)
                self.assertEqual(instruction_uses(recipe), [[declared, "spinach"]])

    def test_shared_schema_defines_actions_ids_and_no_raw_step_text(self):
        schema = generation_schema(SELECTED)
        shapes = schema["properties"]["instructions"]["items"]["anyOf"]
        self.assertTrue(any("mix" in shape["properties"]["action"]["enum"] for shape in shapes))
        for shape in shapes:
            self.assertFalse(shape["additionalProperties"])
            self.assertIn("i1", shape["properties"]["ingredients"]["items"]["enum"])
            self.assertNotIn("text", shape["properties"])

    def test_flavor_tracks_inherited_mixture_and_additions_after_frying(self):
        from recipe_checks import check_flavor
        raw = wire_recipe()
        raw.update(recipe_name="Pad Kra Pao", adjusted_ingredients=["นมวัว 50 กรัม", "น้ำปลา 5 กรัม"])
        selected = ["cow milk", "fish sauce"]
        raw["instructions"] = [{"action": "mix", "ingredients": ["i1", "i2"], "excluded": []},
                               {"action": "stir_fry", "ingredients": [], "excluded": []}]
        self.assertFalse(check_flavor(normalize_generated_recipe(raw, selected))[0])
        raw["instructions"] = [{"action": "stir_fry", "ingredients": ["i1"], "excluded": []},
                               {"action": "add", "ingredients": ["i2"], "excluded": []}]
        self.assertFalse(check_flavor(normalize_generated_recipe(raw, selected))[0])
        raw["instructions"].insert(1, {"action": "serve_separately", "ingredients": [], "excluded": []})
        self.assertTrue(check_flavor(normalize_generated_recipe(raw, selected))[0])

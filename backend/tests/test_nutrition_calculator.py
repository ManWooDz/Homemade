# backend/tests/test_nutrition_calculator.py
import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from database.models import Base, IngredientNutrition, IngredientNutritionAlias
from nutrition.calculator import (
    FridgeNutritionContext, compute_from_quantities, compute_quantities_nutrition, compute_recipe_nutrition,
)
from nutrition.lookup import MacroValues, NutritionMatch
from nutrition.curated_aliases import apply_curated_aliases
from nutrition.llm_fallback import NutritionLLMEstimator
from nutrition.seed_usda import USDA_PROXY_NOTES
from test_nutrition_evidence import synthetic_match


class ComputeRecipeNutritionTests(unittest.TestCase):
    def test_target_coverage_keeps_unrounded_protein_when_calories_have_no_usable_estimate(self):
        self._add("fixture tofu", "เต้าหู้", protein_g=50.008, carbs_g=2, fat_g=1)
        self.no_op_estimator.estimate.return_value = [MacroValues(float("nan"), 99, 12, 12)]

        result = compute_recipe_nutrition(self.db, ["เต้าหู้ 100g"], [], 2, self.no_op_estimator,
                                          target_keys=("calories", "protein_g"))

        self.assertEqual(result.nutrition["protein_g"], 25.0)
        self.assertEqual(result.target_nutrients, {
            "calories": {"actual": None, "source": None, "missing_ingredients": ["เต้าหู้"]},
            "protein_g": {"actual": 25.004, "source": "reference", "missing_ingredients": []},
        })
        self.no_op_estimator.estimate.assert_called_once_with(["เต้าหู้"])

    def test_target_estimation_batches_ingredients_and_fills_only_missing_fields(self):
        tofu = self._add("fixture tofu", "เต้าหู้", protein_g=20, carbs_g=2, fat_g=1)
        basil = self._add("fixture basil", "โหระพา", calories=80, protein_g=1, fat_g=0)
        self.no_op_estimator.estimate.return_value = [MacroValues(140, 99, 20, 9), MacroValues(40, 2, 6, 0)]

        result = compute_recipe_nutrition(self.db, ["เต้าหู้ 100g", "โหระพา 50g", "ข่า 50g"], [], 2,
                                          self.no_op_estimator, target_keys=("calories", "protein_g"))

        self.no_op_estimator.estimate.assert_called_once_with(["เต้าหู้", "ข่า"])
        self.assertEqual(result.target_nutrients, {
            "calories": {"actual": 100, "source": "ai_estimate", "missing_ingredients": []},
            "protein_g": {"actual": 10.75, "source": "ai_estimate", "missing_ingredients": []},
        })
        self.assertEqual(result.nutrition["carbs_g"], 2.5)
        self.assertEqual(result.ingredient_evidence[0]["source"], "INMU")
        self.assertEqual(result.ingredient_evidence[0]["ai_estimated_nutrients"], ["calories"])
        self.assertEqual(result.ingredient_evidence[2]["source"], "llm_estimate")
        self.db.refresh(tofu)
        self.db.refresh(basil)
        self.assertIsNone(tofu.calories)
        self.assertIsNone(basil.carbs_g)

    def test_target_provenance_distinguishes_reference_protein_from_estimated_calories(self):
        self._add("fixture tofu", "เต้าหู้", protein_g=20, carbs_g=2, fat_g=1)
        self.no_op_estimator.estimate.return_value = [MacroValues(140, 99, 20, 9)]

        result = compute_recipe_nutrition(self.db, ["เต้าหู้ 100g", "กุ้ง 100g"], [], 1, self.no_op_estimator,
                                          target_keys=("calories", "protein_g"))

        self.assertEqual(result.target_nutrients, {
            "calories": {"actual": 230, "source": "ai_estimate", "missing_ingredients": []},
            "protein_g": {"actual": 40, "source": "reference", "missing_ingredients": []},
        })

    def test_target_batch_keeps_an_aligned_usable_item_when_an_estimate_is_malformed(self):
        self._add("fixture tofu", "เต้าหู้", protein_g=20, carbs_g=2, fat_g=1)
        self._add("fixture basil", "โหระพา", calories=80, carbs_g=2, fat_g=0)
        client = MagicMock()
        client.models.generate_content.return_value = SimpleNamespace(
            text=f'[null, {{"calories": {10**309}, "protein_g": 2}}]',
        )
        with patch("nutrition.llm_fallback.create_client", return_value=client):
            estimator = NutritionLLMEstimator()

        result = compute_recipe_nutrition(self.db, ["เต้าหู้ 100g", "โหระพา 100g"], [], 1, estimator,
                                          target_keys=("calories", "protein_g"))

        client.models.generate_content.assert_called_once()
        self.assertEqual(result.target_nutrients, {
            "calories": {"actual": None, "source": None, "missing_ingredients": ["เต้าหู้"]},
            "protein_g": {"actual": 22, "source": "ai_estimate", "missing_ingredients": []},
        })

    def test_unresolved_amounts_never_count_as_zero_toward_targets(self):
        result = compute_recipe_nutrition(self.db, ["กุ้ง 100g", "ข่า 1 หัว", "เกลือเล็กน้อย", "ข่า 2 หัว"], [], 1,
                                          self.no_op_estimator, target_keys=("calories", "protein_g"))

        self.assertEqual(result.nutrition["calories"], 90.0)
        missing = {"actual": None, "source": None, "missing_ingredients": ["ข่า", "เกลือ"]}
        self.assertEqual(result.target_nutrients, {"calories": missing, "protein_g": missing})
        self.no_op_estimator.estimate.assert_not_called()

    def test_zero_with_known_amount_is_a_reference_target_value(self):
        result = compute_recipe_nutrition(self.db, ["เกลือ 5g"], [], 1, self.no_op_estimator,
                                          fridge_context={}, target_keys=("protein_g",))

        self.assertIsNone(result.nutrition["protein_g"])
        self.assertEqual(result.target_nutrients, {
            "protein_g": {"actual": 0.0, "source": "reference", "missing_ingredients": []},
        })
        self.assertEqual(result.ingredient_evidence[0]["source"], "hardcoded_zero")
        self.no_op_estimator.estimate.assert_not_called()

    def test_overflowing_estimate_leaves_only_that_target_unavailable(self):
        self.no_op_estimator.estimate.return_value = [MacroValues(1e308, 2, 2, 0)]

        result = compute_recipe_nutrition(self.db, ["ข่า 1000g"], [], 1, self.no_op_estimator,
                                          target_keys=("calories", "protein_g"))

        self.assertEqual(result.target_nutrients, {
            "calories": {"actual": None, "source": None, "missing_ingredients": ["ข่า"]},
            "protein_g": {"actual": 20, "source": "ai_estimate", "missing_ingredients": []},
        })

    def test_with_peel_cucumber_manifest_uses_one_source_for_names_and_portions_and_prefers_labels(self):
        import json
        from pathlib import Path
        legacy = self._add("cucumber", "cucumber", calories=10, protein_g=.59, carbs_g=2.16, fat_g=.16)
        legacy.source, legacy.source_ref = "USDA", "169225"
        whole = self._add("cucumber, with peel, raw", "cucumber, with peel, raw", calories=15, protein_g=.65, carbs_g=3.63, fat_g=.11)
        whole.source, whole.source_ref, whole.portion_grams = "USDA", "168409", {"ถ้วย": 104}
        self.db.commit()
        path = Path(__file__).resolve().parents[1] / "nutrition/data/curated_aliases.json"
        entries = [entry for entry in json.loads(path.read_text(encoding="utf-8")) if entry["alias"] in {"cucumber", "แตงกวา"}]
        self.assertEqual(len(entries), 2)
        apply_curated_aliases(self.db, entries)
        for name in ("cucumber", "แตงกวา"):
            result = compute_recipe_nutrition(self.db, [name + " 100 กรัม"], [], 1, self.no_op_estimator)
            self.assertEqual(result.nutrition["calories"], 15)
            self.assertEqual(result.ingredient_evidence[0]["source_ref"], "168409")
            self.assertEqual(result.protein_status, "estimated")
        cup = compute_recipe_nutrition(self.db, ["แตงกวา 1 ถ้วย"], [], 1, self.no_op_estimator)
        self.assertEqual(cup.nutrition["calories"], 15.6)
        self.assertEqual(cup.ingredient_evidence[0]["converted_quantity"], {"amount": 104, "unit": "g"})
        self.assertTrue(cup.partially_estimated)
        count = compute_recipe_nutrition(self.db, ["แตงกวา 1 ลูก"], [], 1, self.no_op_estimator)
        self.assertEqual(count.protein_status, "insufficient_data")
        raw = "แตงกวา 100 กรัม"
        label = {"barcode": "8859568700769", "product_name": "Synthetic cucumber fixture", "sets": [{
            "label_source": "packaging", "carbohydrate_kind": "total", "basis": {"quantity": 100, "unit": "g"},
            "macros": {"calories": 20, "protein_g": 1, "carbs_g": 3, "fat_g": 0}}]}
        selected = compute_recipe_nutrition(self.db, [raw], [], 1, self.no_op_estimator,
                                            fridge_context={raw: FridgeNutritionContext(barcode=label)})
        self.assertEqual(selected.nutrition["calories"], 20)
        self.assertEqual(selected.ingredient_evidence[0]["source"], "product_label")
        self.no_op_estimator.estimate.assert_not_called()

    def test_literal_chashu_name_resolves_quantity_without_losing_proxy_or_label_precedence(self):
        name = "pork belly (chashu)"
        row = self._add(name, name, calories=100, protein_g=10, carbs_g=12, fat_g=2)
        row.source, row.source_ref = "USDA", "167812"
        row.derivation = {"proxy": USDA_PROXY_NOTES[name]}
        self.db.commit()
        raw = name + " 60 กรัม"
        generated = compute_recipe_nutrition(self.db, [raw], [], 1, self.no_op_estimator)
        explicit = compute_quantities_nutrition(self.db, [{"name": name, "quantity_g": 60}], 1)
        self.assertEqual(generated.nutrition, explicit.nutrition)
        self.assertEqual(generated.ingredient_evidence[0]["reason"], "proxy_composition")
        self.assertEqual(generated.protein_status, "estimated")
        unknown = compute_recipe_nutrition(self.db, [name + " 1 ชิ้น"], [], 1, self.no_op_estimator)
        self.assertEqual(unknown.protein_status, "insufficient_data")
        self.assertEqual(unknown.ingredient_evidence[0]["reason"], "quantity_unresolved")
        label = {"barcode": "8859568700769", "product_name": "Synthetic parser fixture", "sets": [{
            "label_source": "packaging", "carbohydrate_kind": "total", "basis": {"quantity": 100, "unit": "g"},
            "macros": {"calories": 200, "protein_g": 20, "carbs_g": 24, "fat_g": 4}}]}
        selected = compute_recipe_nutrition(self.db, [raw], [], 1, self.no_op_estimator,
                                            fridge_context={raw: FridgeNutritionContext(barcode=label)})
        self.assertEqual(selected.nutrition["calories"], 120)
        self.assertEqual(selected.nutrition["protein_g"], 12)
        self.assertEqual(selected.protein_status, "calculated")
        self.assertEqual(selected.ingredient_evidence[0]["source"], "product_label")
        self.no_op_estimator.estimate.assert_not_called()

    def test_chashu_ramen_proxy_reasons_preserve_totals_and_product_label_precedence(self):
        for name, source_ref in [("ramen noodles", "171177"), ("pork belly (chashu)", "167812")]:
            self.assertIn(name, USDA_PROXY_NOTES)
            row = self._add(name, name, calories=100, protein_g=10, carbs_g=12, fat_g=2)
            row.source, row.source_ref = "USDA", source_ref
            row.derivation = {"proxy": USDA_PROXY_NOTES[name]}
        self.db.commit()
        base = compute_quantities_nutrition(self.db, [
            {"name": "ramen noodles", "quantity_g": 100},
            {"name": "pork belly (chashu)", "quantity_g": 100}], 1)
        self.assertEqual(base.nutrition["calories"], 200)
        self.assertIn("proxy_composition", base.partially_estimated_reasons)
        raw = "ramen noodles 100 กรัม"
        generated = compute_recipe_nutrition(self.db, [raw], [], 1, self.no_op_estimator)
        self.assertEqual(generated.nutrition["calories"], 100)
        self.assertEqual(generated.protein_status, "estimated")
        self.assertEqual(generated.ingredient_evidence[0]["reason"], "proxy_composition")
        label = {"barcode": "8859568700769", "product_name": "Synthetic fixture", "sets": [{
            "label_source": "packaging", "carbohydrate_kind": "total", "basis": {"quantity": 100, "unit": "g"},
            "macros": {"calories": 60, "protein_g": 3, "carbs_g": 6, "fat_g": 2}}]}
        selected = compute_recipe_nutrition(self.db, [raw], [], 1, self.no_op_estimator,
                                            fridge_context={raw: FridgeNutritionContext(barcode=label)})
        self.assertEqual(selected.nutrition["calories"], 60)
        self.assertEqual(selected.protein_status, "calculated")
        self.assertEqual(selected.ingredient_evidence[0]["source"], "product_label")
        self.assertFalse(selected.partially_estimated)
        self.no_op_estimator.estimate.assert_not_called()

    def test_protein_completeness_is_independent_of_other_macros_and_subtotals(self):
        self._add("fixture incomplete calories", "เต้าหู้", protein_g=20, carbs_g=1, fat_g=1)
        for lines, status, protein in (
            (["เต้าหู้ 100 กรัม", "น้ำเปล่า"], "estimated", 10),
            (["เต้าหู้ 100 กรัม", "อะโวคาโด 1 ลูก"], "insufficient_data", 10),
        ):
            with self.subTest(lines=lines):
                result = compute_recipe_nutrition(self.db, lines, [], 2, self.no_op_estimator)
                self.assertEqual(result.nutrition["protein_g"], protein)
                self.assertEqual(result.protein_status, status)

    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(self.engine, tables=[IngredientNutrition.__table__, IngredientNutritionAlias.__table__])
        self.db = Session(self.engine)
        self.shrimp = self._add("กุ้งก้ามกราม, สด", "กุ้ง", calories=90.0, protein_g=20.0, carbs_g=0.0, fat_g=1.0)
        self.garlic = self._add("กระเทียม, สด", "กระเทียม", calories=150.0, protein_g=6.0, carbs_g=33.0, fat_g=0.5)
        self.no_op_estimator = MagicMock()
        self.no_op_estimator.estimate.return_value = []

    def _add(self, full_name, alias, **macros):
        row = IngredientNutrition(ingredient_name=full_name, unit_basis="100g", source="INMU", **macros)
        self.db.add(row)
        self.db.flush()
        self.db.add(IngredientNutritionAlias(alias=alias, ingredient_nutrition_id=row.id))
        self.db.commit()
        return row

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def test_matched_and_resolved_ingredients_sum_correctly(self):
        result = compute_recipe_nutrition(self.db, ["กุ้ง 200 กรัม"], ["1. ผัดกุ้งกับกระเทียม"], servings=2, llm_estimator=self.no_op_estimator)
        self.assertEqual(result.nutrition["calories"], 90.0)
        self.assertTrue(result.partially_estimated)
        self.assertEqual(result.partially_estimated_reasons, ["DB identity/composition source unverified: กุ้ง"])

    def test_ordinary_recipe_keeps_its_numeric_policy_and_reports_per_item_evidence(self):
        result = compute_recipe_nutrition(self.db, ["กุ้ง 2 dL", "อะโวคาโด 1 ลูก"], [], 2, self.no_op_estimator)
        self.assertEqual(result.nutrition["calories"], 90)
        shrimp, avocado = result.ingredient_evidence
        self.assertEqual((shrimp["source"], shrimp["method"], shrimp["reason"]),
                         ("INMU", "water_density_approximation", "quantity_conversion_unverified"))
        self.assertEqual(shrimp["converted_quantity"], {"amount": 200, "unit": "g"})
        self.assertEqual((avocado["status"], avocado["reason"]), ("incomplete", "quantity_unresolved"))

    def test_generic_potato_uses_curated_raw_alias_with_explicit_assumption(self):
        import json
        from pathlib import Path
        from nutrition.curated_aliases import apply_curated_aliases

        potato = self._add("มันฝรั่ง, ดิบ", "มันฝรั่ง, ดิบ", source_ref="B11",
                           calories=70, protein_g=2.5, carbs_g=14.6, fat_g=0.2)
        manifest = Path(__file__).resolve().parents[1] / "nutrition" / "data" / "curated_aliases.json"
        rows = [row for row in json.loads(manifest.read_text(encoding="utf-8")) if row["food_code"] == "B11"]
        aliases = {"มันฝรั่ง", "potato", "potatoes"}
        self.assertEqual({row["alias"] for row in rows}, aliases)
        apply_curated_aliases(self.db, rows)
        for alias in sorted(aliases):
            with self.subTest(alias=alias):
                result = compute_recipe_nutrition(self.db, [f"{alias} 400 กรัม"], [], 2, self.no_op_estimator)
                self.assertEqual(result.nutrition["calories"], 140)
                self.assertTrue(result.partially_estimated)
                evidence, = result.ingredient_evidence
                self.assertEqual((evidence["source_ref"], evidence["reason"]),
                                 (potato.source_ref, "assumed_raw_potato_weight"))
        self.no_op_estimator.estimate.assert_not_called()

    def test_product_label_volume_preserves_the_recipe_unit_and_per_serving_amount(self):
        label = {"barcode": "8859568700769", "product_name": "Milk A", "sets": [{
            "label_source": "packaging", "carbohydrate_kind": "total", "basis": {"quantity": 100, "unit": "ml"},
            "macros": {"calories": 60, "protein_g": 3, "carbs_g": 6, "fat_g": 2},
        }]}
        for raw in ("นมจืด 200 mL", "นมจืด 0.2 L", "นมจืด 2 dL", "นมจืด 20 cL"):
            with self.subTest(raw=raw):
                result = compute_recipe_nutrition(self.db, [raw], [], 2, self.no_op_estimator,
                                                  fridge_context={raw: FridgeNutritionContext(barcode=label)})
                self.assertEqual(result.nutrition["calories"], 60)
                self.assertFalse(result.partially_estimated)
                evidence, = result.ingredient_evidence
                self.assertEqual(evidence["raw"], raw)
                self.assertEqual(evidence["converted_quantity"], {"amount": 200, "unit": "ml"})
        self.no_op_estimator.estimate.assert_not_called()

    def test_no_usable_macro_stays_unknown_in_fridge_recipe_subtotal(self):
        raw = "ผลิตภัณฑ์ทดลอง 50 กรัม"
        label = {"barcode": "8859568700769", "product_name": "Fixture product", "sets": []}
        self.no_op_estimator.estimate.return_value = [MacroValues(40, None, None, 0)]
        result = compute_recipe_nutrition(self.db, [raw], [], 1, self.no_op_estimator,
                                          fridge_context={raw: FridgeNutritionContext(barcode=label)})
        self.assertEqual(result.nutrition, {"basis": "per_serving", "calories": 20, "protein_g": None,
                                            "carbs_g": None, "fat_g": 0})
        self.assertTrue(result.partially_estimated)

    def test_duplicate_ingredient_lines_are_both_summed(self):
        result = compute_recipe_nutrition(self.db, ["กระเทียม 50 กรัม", "กระเทียม 50 กรัม"], ["1. ทำอาหาร"], servings=1, llm_estimator=self.no_op_estimator)
        self.assertEqual(result.nutrition["calories"], 150.0)

    def test_vague_quantity_on_a_real_ingredient_contributes_zero_and_flags(self):
        result = compute_recipe_nutrition(self.db, ["กระเทียมเล็กน้อย"], ["1. ทำอาหาร"], servings=1, llm_estimator=self.no_op_estimator)
        self.assertEqual(result.nutrition["calories"], 0.0)
        self.assertTrue(result.partially_estimated)

    def test_zero_nutrition_constant_with_vague_quantity_flags_both_uncertainties(self):
        result = compute_recipe_nutrition(self.db, ["เกลือเล็กน้อย"], ["1. ทำอาหาร"], servings=1, llm_estimator=self.no_op_estimator)
        self.assertEqual(result.nutrition["calories"], 0.0)
        self.assertTrue(result.partially_estimated)
        self.assertTrue(any("hardcoded zero" in r for r in result.partially_estimated_reasons))
        self.assertTrue(any("quantity not determined" in r for r in result.partially_estimated_reasons))
        self.no_op_estimator.estimate.assert_not_called()

    def test_zero_nutrition_constant_with_a_real_quantity_also_works(self):
        result = compute_recipe_nutrition(self.db, ["เกลือ 5 กรัม"], ["1. ทำอาหาร"], servings=1, llm_estimator=self.no_op_estimator)
        self.assertEqual(result.nutrition["calories"], 0.0)
        self.assertTrue(result.partially_estimated)
        self.assertEqual(len(result.partially_estimated_reasons), 1)

    def test_unmatched_name_with_global_unit_uses_llm_fallback(self):
        estimator = MagicMock()
        estimator.estimate.return_value = [MacroValues(calories=40.0, protein_g=1.0, carbs_g=8.0, fat_g=0.1)]
        result = compute_recipe_nutrition(self.db, ["ใบมะกรูด 10 กรัม"], ["1. ทำอาหาร"], servings=1, llm_estimator=estimator)
        estimator.estimate.assert_called_once_with(["ใบมะกรูด"])
        self.assertEqual(result.nutrition["calories"], 4.0)
        self.assertTrue(result.partially_estimated)

    def test_deep_fry_flags_in_addition_to_row_uncertainty(self):
        result = compute_recipe_nutrition(self.db, ["กุ้ง 200 กรัม"], ["1. ทอดกุ้งในน้ำมันร้อน"], servings=1, llm_estimator=self.no_op_estimator)
        self.assertTrue(result.partially_estimated)
        self.assertTrue(any("deep-fry" in r for r in result.partially_estimated_reasons))

    def test_stir_fry_alone_does_not_trigger_deep_fry_flag(self):
        result = compute_recipe_nutrition(self.db, ["กุ้ง 200 กรัม"], ["1. ผัดกุ้งกับกระเทียม"], servings=1, llm_estimator=self.no_op_estimator)
        self.assertFalse(any("deep-fry" in r for r in result.partially_estimated_reasons))

    def test_matched_row_with_missing_macro_sums_known_macros_and_flags(self):
        pork = IngredientNutrition(
            ingredient_name="เนื้อหมู, สับ", unit_basis="100g", source="INMU", source_ref="F132",
            calories=None, protein_g=20.0, carbs_g=2.0, fat_g=10.0,
        )
        self.db.add(pork)
        self.db.flush()
        self.db.add(IngredientNutritionAlias(alias="หมูสับ", ingredient_nutrition_id=pork.id))
        self.db.commit()

        result = compute_recipe_nutrition(self.db, ["หมูสับ 200 กรัม"], ["1. ผัดหมู"], servings=1, llm_estimator=self.no_op_estimator)

        self.assertEqual(result.nutrition["protein_g"], 40.0)
        self.assertEqual(result.nutrition["carbs_g"], 4.0)
        self.assertEqual(result.nutrition["fat_g"], 20.0)
        self.assertEqual(result.nutrition["calories"], 0.0)
        self.assertTrue(result.partially_estimated)
        self.assertIn("missing or invalid calories in DB row F132: หมูสับ", result.partially_estimated_reasons)

    def test_llm_fallback_that_returned_nothing_is_not_worded_as_a_real_estimate(self):
        estimator = MagicMock()
        estimator.estimate.return_value = [MacroValues(None, None, None, None)]
        result = compute_recipe_nutrition(self.db, ["ใบมะกรูด 10 กรัม"], ["1. ทำอาหาร"], servings=1, llm_estimator=estimator)
        self.assertTrue(result.partially_estimated)
        self.assertEqual(result.partially_estimated_reasons, ["could not estimate composition (no usable LLM result): ใบมะกรูด"])

    def test_llm_fallback_real_estimate_keeps_llm_estimate_wording(self):
        estimator = MagicMock()
        estimator.estimate.return_value = [MacroValues(calories=40.0, protein_g=None, carbs_g=8.0, fat_g=0.1)]
        result = compute_recipe_nutrition(self.db, ["ใบมะกรูด 10 กรัม"], ["1. ทำอาหาร"], servings=1, llm_estimator=estimator)
        self.assertEqual(result.partially_estimated_reasons, ["LLM_ESTIMATE composition: ใบมะกรูด"])

    def test_proxy_and_project_fill_methods_flag_without_losing_totals(self):
        for derivation, expected in (
            ({"proxy": "synthetic substitute"}, "proxy composition (synthetic substitute)"),
            ({"energy_kcal": "atwater"}, "project-filled energy_kcal (atwater)"),
            ({"carbs_g": "by_difference"}, "project-filled carbs_g (by_difference)"),
            ({"carbs_g": "by_difference_clamped"}, "project-filled carbs_g (by_difference_clamped)"),
        ):
            with self.subTest(derivation=derivation):
                self.shrimp.derivation = derivation
                self.db.commit()
                result = compute_recipe_nutrition(self.db, ["กุ้ง 100 กรัม"], [], 1, self.no_op_estimator)
                self.assertEqual(result.nutrition["calories"], 90)
                self.assertTrue(result.partially_estimated)
                self.assertTrue(any(expected in r for r in result.partially_estimated_reasons))
                self.no_op_estimator.estimate.assert_not_called()

    def test_source_ref_and_publisher_calculation_are_not_project_fill_proof(self):
        self.shrimp.source_ref = "synthetic-source"
        self.shrimp.derivation = {"publisher_method": "atwater"}
        self.db.commit()
        result = compute_recipe_nutrition(self.db, ["กุ้ง 100 กรัม"], [], 1, self.no_op_estimator)
        self.assertEqual(result.nutrition["calories"], 90)
        self.assertTrue(result.partially_estimated)
        self.assertFalse(any("project-filled" in r or "proxy composition" in r for r in result.partially_estimated_reasons))

    def test_estimated_volume_and_uncited_portion_keep_numbers_and_method(self):
        for portions, method, calories in (
            (None, "water_density_approximation", 27),
            ({"ช้อนโต๊ะ": 12.5}, "ingredient_portion", 22.5),
        ):
            with self.subTest(portions=portions):
                self.shrimp.portion_grams = portions
                self.db.commit()
                result = compute_recipe_nutrition(self.db, ["กุ้ง 2 ช้อนโต๊ะ"], [], 1, self.no_op_estimator)
                self.assertEqual(result.nutrition["calories"], calories)
                self.assertTrue(any(method in r for r in result.partially_estimated_reasons))

    def test_volume_reference_uses_same_amount_by_alias_and_id(self):
        name = "ซีอิ๊วขาว"
        row = self._add("Synthetic soy sauce", name, calories=40, protein_g=2, fat_g=0)
        row.unit_basis = "100ml"
        binding = FridgeNutritionContext(catalog_name=name, nutrition_id=row.id)
        for amount, milliliters, calories in (("30 มล.", 30, 12), ("0.1 ลิตร", 100, 40), ("1 ช้อนโต๊ะ", 15, 6)):
            raw = f"{name} {amount}"
            for context in (None, {raw: binding}):
                with self.subTest(amount=amount, by_id=context is not None):
                    self.no_op_estimator.reset_mock()
                    result = compute_recipe_nutrition(self.db, [raw], [], 1, self.no_op_estimator,
                        fridge_context=context, target_keys=("calories", "carbs_g"))
                    self.assertEqual(result.nutrition["calories"], calories)
                    self.assertEqual(result.target_nutrients, {
                        "calories": {"actual": calories, "source": "reference", "missing_ingredients": []},
                        "carbs_g": {"actual": None, "source": None, "missing_ingredients": [name]},
                    })
                    trace = result.ingredient_evidence[0]
                    self.assertEqual(trace["basis"], {"quantity": 100, "unit": "ml"})
                    self.assertEqual(trace["converted_quantity"], {"amount": milliliters, "unit": "ml"})
                    self.assertEqual(trace["method"], "volume")
                    self.assertEqual(trace["status"], "incomplete")
                    self.assertEqual(trace["reason"], "macro_incomplete")
                    self.assertTrue(result.partially_estimated)
                    self.no_op_estimator.estimate.assert_not_called()

    def test_volume_reference_cannot_use_mass_for_a_nutrition_target(self):
        name = "ซีอิ๊วขาว"
        row = self._add("Synthetic soy sauce", name, calories=40, protein_g=2, carbs_g=3, fat_g=0)
        row.unit_basis = "100ml"
        raw = name + " 30 กรัม"
        binding = FridgeNutritionContext(catalog_name=name, nutrition_id=row.id)
        for context, reason in (({}, "unsupported_nutrition_basis"), ({raw: binding}, "quantity_unresolved")):
            with self.subTest(by_id=bool(context)):
                self.no_op_estimator.reset_mock()
                result = compute_recipe_nutrition(self.db, [raw], [], 1, self.no_op_estimator,
                    fridge_context=context, target_keys=("calories",))
                trace = result.ingredient_evidence[0]
                self.assertIsNone(result.nutrition["calories"])
                self.assertIsNone(result.target_nutrients["calories"]["actual"])
                self.assertEqual(trace["reason"], reason)
                self.assertEqual(trace["status"], "incomplete")
                self.assertNotIn("converted_quantity", trace)
                self.no_op_estimator.estimate.assert_not_called()

    def test_unknown_basis_is_skipped_without_llm(self):
        for basis in ("unknown", None):
            with self.subTest(basis=basis):
                match = NutritionMatch(1, MacroValues(90, 20, 0, 1), "INMU", "synthetic", None, None, basis)
                with patch("nutrition.calculator.match_ingredient", return_value=match):
                    result = compute_recipe_nutrition(self.db, ["กุ้ง 100 กรัม"], [], 1, self.no_op_estimator)
                self.assertEqual(result.nutrition["calories"], 0)
                self.assertTrue(any("unsupported macro basis" in r for r in result.partially_estimated_reasons))
                self.no_op_estimator.estimate.assert_not_called()

    def test_invalid_macros_do_not_poison_valid_fields(self):
        for value in (True, "90", -1, float("nan"), float("inf"), 10 ** 400):
            with self.subTest(value=value):
                match = NutritionMatch(1, MacroValues(value, 20, 0, 1), "INMU", "synthetic", None, None, "100g")
                with patch("nutrition.calculator.match_ingredient", return_value=match):
                    result = compute_recipe_nutrition(self.db, ["กุ้ง 100 กรัม"], [], 1, self.no_op_estimator)
                self.assertEqual(result.nutrition["calories"], 0)
                self.assertEqual(result.nutrition["protein_g"], 20)
                self.assertTrue(any("missing or invalid calories" in r for r in result.partially_estimated_reasons))

    def test_numeric_zero_is_not_a_missing_macro(self):
        result = compute_recipe_nutrition(self.db, ["กุ้ง 0 กรัม"], [], 1, self.no_op_estimator)
        self.assertEqual(result.nutrition["calories"], 0)
        self.assertFalse(any("missing or invalid" in r for r in result.partially_estimated_reasons))
        self.assertTrue(result.partially_estimated)

    def test_zero_constants_with_volume_or_unknown_unit_remain_partial(self):
        for raw, expected in (("น้ำเปล่า 1 ช้อนโต๊ะ", "water_density_approximation"), ("เกลือ 1 หยิบ", "quantity not determined")):
            with self.subTest(raw=raw):
                result = compute_recipe_nutrition(self.db, [raw], [], 1, self.no_op_estimator)
                self.assertEqual(result.nutrition["calories"], 0)
                self.assertTrue(any(expected in r for r in result.partially_estimated_reasons))
                self.no_op_estimator.estimate.assert_not_called()

    def test_invalid_portion_skips_contribution_without_llm(self):
        self.shrimp.portion_grams = {"กรัม": -1}
        self.db.commit()
        result = compute_recipe_nutrition(self.db, ["กุ้ง 100 กรัม"], [], 1, self.no_op_estimator)
        self.assertEqual(result.nutrition["calories"], 0)
        self.assertTrue(result.partially_estimated)
        self.no_op_estimator.estimate.assert_not_called()

    def test_short_llm_result_flags_every_unestimated_ingredient(self):
        estimator = MagicMock()
        estimator.estimate.return_value = [MacroValues(40, 1, 8, 0)]
        result = compute_recipe_nutrition(self.db, ["ใบมะกรูด 10 กรัม", "ข่า 10 กรัม"], [], 1, estimator)
        self.assertEqual(result.nutrition["calories"], 4)
        self.assertIn("could not estimate composition (no usable LLM result): ข่า", result.partially_estimated_reasons)

    def test_empty_llm_result_cannot_claim_fully_grounded(self):
        result = compute_recipe_nutrition(self.db, ["ใบมะกรูด 10 กรัม"], [], 1, self.no_op_estimator)
        self.assertTrue(result.partially_estimated)
        self.assertEqual(result.nutrition["calories"], 0)

    def test_invalid_llm_macros_are_filtered(self):
        estimator = MagicMock()
        estimator.estimate.return_value = [MacroValues(float("nan"), 1, -8, True)]
        result = compute_recipe_nutrition(self.db, ["ใบมะกรูด 10 กรัม"], [], 1, estimator)
        self.assertEqual(result.nutrition["calories"], 0)
        self.assertEqual(result.nutrition["protein_g"], 0.1)
        self.assertEqual(result.nutrition["carbs_g"], 0)
        self.assertEqual(result.nutrition["fat_g"], 0)
        self.assertTrue(result.partially_estimated)

    def test_invalid_servings_raise_before_estimation(self):
        for servings in (True, 0, -1, float("nan"), float("inf")):
            with self.subTest(servings=servings), self.assertRaises(ValueError):
                compute_recipe_nutrition(self.db, ["ใบมะกรูด 10 กรัม"], [], servings, self.no_op_estimator)
        self.no_op_estimator.estimate.assert_not_called()

    def test_arithmetic_overflow_cannot_escape_as_infinite_nutrition(self):
        match = NutritionMatch(1, MacroValues(1e308, 20, 0, 1), "INMU", "synthetic", None, None, "100g")
        with patch("nutrition.calculator.match_ingredient", return_value=match), self.assertRaises(ValueError):
            compute_recipe_nutrition(self.db, ["กุ้ง 1000 กรัม"], [], 1, self.no_op_estimator)

    def test_per_serving_overflow_raises(self):
        with self.assertRaisesRegex(ValueError, "per-serving"):
            compute_recipe_nutrition(self.db, ["กุ้ง 100 กรัม"], [], 1e-308, self.no_op_estimator)

    def test_explicit_ascii_mass_units_use_existing_numeric_calculation(self):
        for raw in ("กุ้ง 200g", "กุ้ง 0.2kg", "กุ้ง 200000mg"):
            with self.subTest(raw=raw):
                result = compute_recipe_nutrition(self.db, [raw], [], 2, self.no_op_estimator)
                self.assertEqual(result.nutrition["calories"], 90)
                self.assertTrue(result.partially_estimated)
                self.no_op_estimator.estimate.assert_not_called()

    def test_synthetic_complete_evidence_and_mass_are_non_partial(self):
        match = synthetic_match()
        with patch("nutrition.calculator.match_ingredient", return_value=match):
            result = compute_recipe_nutrition(self.db, ["sample 200g"], [], 2, self.no_op_estimator)
        self.assertEqual(result.nutrition["calories"], 100)
        self.assertFalse(result.partially_estimated)
        self.assertEqual(result.partially_estimated_reasons, [])
        self.no_op_estimator.estimate.assert_not_called()

    def test_real_in_memory_lookup_preserves_synthetic_qualification(self):
        match = synthetic_match(alias="กุ้ง", full_name=self.shrimp.ingredient_name)
        self.shrimp.source_ref = match.source_ref
        for field in ("calories", "protein_g", "carbs_g", "fat_g"):
            setattr(self.shrimp, field, getattr(match.macros, field))
        self.shrimp.derivation = match.derivation
        self.db.commit()
        result = compute_recipe_nutrition(self.db, ["กุ้ง 100g"], [], 1, self.no_op_estimator)
        self.assertFalse(result.partially_estimated)
        self.assertEqual(result.nutrition["calories"], 100)

    def test_identity_composition_and_quantity_each_gate_qualification(self):
        for failure in ("identity", "macros", "quantity", "binding"):
            with self.subTest(failure=failure):
                match = synthetic_match()
                raw = "sample 100g"
                evidence = match.derivation["nutrition_evidence"]
                if failure == "identity":
                    evidence["identity"][0]["relation"] = "assumed"
                elif failure == "macros":
                    evidence["macros"][0]["origin"] = "project_imputed"
                elif failure == "quantity":
                    raw = "sample 1 ช้อนโต๊ะ"
                else:
                    match.source_ref = "changed"
                with patch("nutrition.calculator.match_ingredient", return_value=match):
                    result = compute_recipe_nutrition(self.db, [raw], [], 1, self.no_op_estimator)
                self.assertTrue(result.partially_estimated)
                self.assertGreater(result.nutrition["calories"], 0)

    def test_only_used_cited_portion_controls_gram_qualification(self):
        match = synthetic_match(portions={"ฟอง": 50, "ช้อนโต๊ะ": 12})
        evidence = match.derivation["nutrition_evidence"]
        evidence["portions"][1]["amount"] = 0
        with patch("nutrition.calculator.match_ingredient", return_value=match):
            cited = compute_recipe_nutrition(self.db, ["sample 2 ฟอง"], [], 1, self.no_op_estimator)
            uncited = compute_recipe_nutrition(self.db, ["sample 1 ช้อนโต๊ะ"], [], 1, self.no_op_estimator)
            mass = compute_recipe_nutrition(self.db, ["sample 100g"], [], 1, self.no_op_estimator)
        self.assertFalse(cited.partially_estimated)
        self.assertFalse(mass.partially_estimated)
        self.assertEqual(cited.nutrition["calories"], 100)
        self.assertTrue(uncited.partially_estimated)
        self.assertEqual(uncited.nutrition["calories"], 12)

    def test_estimate_markers_and_volume_basis_cannot_be_promoted(self):
        for markers, basis in (({"proxy": "synthetic substitute"}, "100g"),
                               ({"energy_kcal": "atwater"}, "100g"),
                               ({"carbs_g": "by_difference_clamped"}, "100g"), ({}, "100ml")):
            with self.subTest(markers=markers, basis=basis):
                match = synthetic_match(markers=markers, basis=basis)
                with patch("nutrition.calculator.match_ingredient", return_value=match):
                    result = compute_recipe_nutrition(self.db, ["sample 100g"], [], 1, self.no_op_estimator)
                self.assertTrue(result.partially_estimated)
                self.assertEqual(result.nutrition["calories"], 0 if basis == "100ml" else 100)

    def test_empty_zero_and_unparsed_inputs_do_not_waive_evidence(self):
        empty = compute_recipe_nutrition(self.db, [], [], 1, self.no_op_estimator)
        self.assertTrue(empty.partially_estimated)
        self.assertEqual(empty.nutrition["calories"], 0)
        match = synthetic_match()
        match.derivation = None
        with patch("nutrition.calculator.match_ingredient", return_value=match):
            zero = compute_recipe_nutrition(self.db, ["sample 0g"], [], 1, self.no_op_estimator)
        self.assertTrue(zero.partially_estimated)
        with patch("nutrition.calculator.match_ingredient", return_value=synthetic_match()):
            unparsed = compute_recipe_nutrition(self.db, ["sample 100g", "sample (raw) 100g"], [], 1, self.no_op_estimator)
        self.assertTrue(unparsed.partially_estimated)
        self.no_op_estimator.estimate.assert_not_called()

    def test_cooking_constants_and_mixed_recipes_still_partial(self):
        for raws, instructions in ((["sample 100g"], ["ทอด sample"]),
                                   (["sample 100g", "เกลือ 0g"], []),
                                   (["sample 100g", "other 100g"], [])):
            with self.subTest(raws=raws, instructions=instructions):
                verified = synthetic_match()
                legacy = synthetic_match(alias="other")
                legacy.derivation = None
                with patch("nutrition.calculator.match_ingredient", side_effect=lambda db, name: verified if name == "sample" else legacy):
                    result = compute_recipe_nutrition(self.db, raws, instructions, 1, self.no_op_estimator)
                self.assertTrue(result.partially_estimated)

    def test_publisher_published_calculation_can_qualify(self):
        match = synthetic_match()
        match.derivation["nutrition_evidence"]["macros"][0]["publisher_method"] = "source-published calculation"
        with patch("nutrition.calculator.match_ingredient", return_value=match):
            result = compute_recipe_nutrition(self.db, ["sample 100g"], [], 1, self.no_op_estimator)
        self.assertFalse(result.partially_estimated)

    def test_rejected_quantities_or_notes_skip_lookup_and_estimator(self):
        for raw in ("กุ้ง (สด) 200g", "กุ้ง 1,000 กรัม", "กุ้ง -5 กรัม", "กุ้ง 1 1/2g", "กุ้ง200g", "กุ้ง " + "9" * 400 + "g"):
            with self.subTest(raw=raw), patch("nutrition.calculator.match_ingredient") as lookup:
                result = compute_recipe_nutrition(self.db, [raw], [], 1, self.no_op_estimator)
                self.assertEqual(result.nutrition["calories"], 0)
                self.assertTrue(result.partially_estimated)
                lookup.assert_not_called()
                self.no_op_estimator.estimate.assert_not_called()


class ComputeFromQuantitiesTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(self.engine, tables=[IngredientNutrition.__table__, IngredientNutritionAlias.__table__])
        self.db = Session(self.engine)
        self.row = IngredientNutrition(ingredient_name="kale", unit_basis="100g", source="USDA", calories=49.0, protein_g=4.3, carbs_g=8.8, fat_g=0.9)
        self.db.add(self.row)
        self.db.flush()
        self.db.add(IngredientNutritionAlias(alias="kale", ingredient_nutrition_id=self.row.id))
        self.db.commit()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def test_computes_from_pre_parsed_name_quantity_pairs(self):
        result = compute_from_quantities(self.db, [{"name": "kale", "quantity_g": 100.0}], servings=1)
        self.assertEqual(result["calories"], 49.0)

    def test_unsupported_basis_raises_value_error_for_seed_fallback(self):
        self.row.unit_basis = "100ml"
        self.db.commit()
        with self.assertRaisesRegex(ValueError, "unsupported macro basis"):
            compute_from_quantities(self.db, [{"name": "kale", "quantity_g": 100}], 1)

    def test_invalid_quantity_raises_even_for_zero_constant(self):
        for name in ("kale", "เกลือ"):
            for value in (True, "100", -1, float("nan"), float("inf")):
                with self.subTest(name=name, value=value), self.assertRaisesRegex(ValueError, "invalid gram quantity"):
                    compute_from_quantities(self.db, [{"name": name, "quantity_g": value}], 1)

    def test_invalid_macros_raise_instead_of_returning_poisoned_totals(self):
        match = NutritionMatch(1, MacroValues(float("inf"), 1, 1, 1), "USDA", "synthetic", None, None, "100g")
        with patch("nutrition.calculator.match_ingredient", return_value=match), self.assertRaisesRegex(ValueError, "calories"):
            compute_from_quantities(self.db, [{"name": "kale", "quantity_g": 100}], 1)

    def test_zero_quantity_and_zero_constants_remain_numeric_only(self):
        result = compute_from_quantities(self.db, [{"name": "kale", "quantity_g": 0}, {"name": "เกลือ", "quantity_g": 5}], 1)
        self.assertEqual(result["calories"], 0)

    def test_invalid_servings_raise(self):
        with self.assertRaises(ValueError):
            compute_from_quantities(self.db, [{"name": "kale", "quantity_g": 100}], 0)

    def test_unmatched_name_raises_instead_of_silently_contributing_zero(self):
        with self.assertRaises(ValueError) as ctx:
            compute_from_quantities(self.db, [{"name": "unobtainium", "quantity_g": 100.0}], servings=1)
        self.assertIn("unobtainium", str(ctx.exception))

    def test_matched_row_with_missing_macro_raises_instead_of_silently_contributing_zero(self):
        row = IngredientNutrition(
            ingredient_name="incomplete row", unit_basis="100g", source="INMU", source_ref="X1",
            calories=100.0, protein_g=5.0, carbs_g=None, fat_g=1.0,
        )
        self.db.add(row)
        self.db.flush()
        self.db.add(IngredientNutritionAlias(alias="halfdata", ingredient_nutrition_id=row.id))
        self.db.commit()

        with self.assertRaises(ValueError) as ctx:
            compute_from_quantities(
                self.db,
                [{"name": "kale", "quantity_g": 100.0}, {"name": "halfdata", "quantity_g": 50.0}],
                servings=1,
            )
        self.assertIn("halfdata", str(ctx.exception))
        self.assertIn("carbs_g", str(ctx.exception))


if __name__ == "__main__":
    unittest.main()

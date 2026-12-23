import unittest
from copy import deepcopy
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch
from pydantic import ValidationError

from main import (
    GenerateRecipeTextRequest,
    call_agentic_llm,
    check_nutrition,
    generate_recipe_text,
    save_generate_history,
    validate_recipe,
)
from nutrition.calculator import NutritionResult, compute_recipe_nutrition
from nutrition.lookup import MacroValues, NutritionMatch
from test_nutrition_evidence import synthetic_match

_STUB_NUTRITION_RESULT = NutritionResult(
    nutrition={"basis": "per_serving", "calories": 1.0, "protein_g": 1.0, "carbs_g": 1.0, "fat_g": 1.0},
    partially_estimated=False,
    partially_estimated_reasons=[],
)


VALID_RECIPE = {
    "recipe_name": "Holy Basil Pork",
    "servings": 2,
    "adjusted_ingredients": [
        "หมูสับ 200 กรัม",
        "ใบกะเพรา 1 ถ้วย",
        "น้ำมัน 1 ช้อนโต๊ะ",
    ],
    "diet_tags": ["Thai"],
    "nutrition": {
        "basis": "per_serving",
        "calories": 420,
        "protein_g": 28,
        "carbs_g": 18,
        "fat_g": 24,
    },
    "instructions": [
        "1. ตั้งกระทะใส่น้ำมันแล้วผัดหมูให้สุก",
        "2. ใส่ใบกะเพรา",
    ],
    "safety_warning": "ระวังความร้อนขณะประกอบอาหาร",
}

TEST_USER = SimpleNamespace(id=7, account_status="active", session_version=0)
TEST_DB = MagicMock()  # stands in for the request Session; handler calls db.close()


async def call_handler(request):
    return await generate_recipe_text(request, current_user=TEST_USER, db=TEST_DB)


class GenerateRecipeHandlerTests(unittest.IsolatedAsyncioTestCase):
    def test_nutrition_bounds_reject_invalid_inputs_before_generation(self):
        body = self.make_request().model_dump()
        for target in ({}, {"carbs_g": {"min": 1}}, {"calories": {}}, {"protein_g": None},
                       {"protein_g": {"min": None, "max": 25}}, {"calories": {"min": 7, "max": 6}},
                       *({"calories": {"max": value}} for value in (True, "25", 25.0, -1, 2**53))):
            with self.subTest(target=target), self.assertRaises(ValidationError):
                GenerateRecipeTextRequest(**{**body, "nutrition_targets": target})
        good = {**body, "nutrition_targets": {"calories": {"max": 0}, "protein_g": {"min": 0, "max": 25}}}
        self.assertEqual(GenerateRecipeTextRequest(**good).model_dump()["nutrition_targets"]["calories"]["max"], 0)
        with self.assertRaises(ValidationError):
            GenerateRecipeTextRequest(**{**good, "protein_target_g_per_serving": 25})

    async def test_nutrition_retry_compares_unrounded_values_and_saves_only_chosen_recipe(self):
        request = GenerateRecipeTextRequest(**{
            **self.make_request().model_dump(), "nutrition_targets": {"protein_g": {"max": 25}, "calories": {"max": 500}},
        })
        first = deepcopy(VALID_RECIPE)
        second = deepcopy(VALID_RECIPE)
        second["adjusted_ingredients"][0] = "หมูสับ 180 กรัม"

        def nutrition(protein, calories, source):
            value = deepcopy(_STUB_NUTRITION_RESULT)
            value.target_nutrients = {
                "protein_g": {"actual": protein, "source": source, "missing_ingredients": []},
                "calories": {"actual": calories, "source": "reference", "missing_ingredients": []},
            }
            return value

        for replacement, second_calories, expected_status, keeps_second in (
            (second, 500, "met", True), (second, 501, "outside", False),
            ({**second, "adjusted_ingredients": ["หอยนางรม 3 ตัว"]}, 400, "outside", False),
            ({"error": "provider unavailable"}, 400, "outside", False),
        ):
            with self.subTest(second_calories=second_calories, keeps_second=keeps_second):
                self.mock_compute_nutrition.reset_mock()
                self.mock_save_history.reset_mock()
                self.mock_compute_nutrition.side_effect = [nutrition(25.004, 500, "ai_estimate"),
                                                           nutrition(25.0, second_calories, "reference")]
                with patch("main.call_agentic_llm", side_effect=[deepcopy(first), deepcopy(replacement)]) as generator:
                    response = await call_handler(request)
                self.assertEqual(response["status"], "success", response)
                self.assertEqual(generator.call_count, 2)
                self.assertIn("25.004", generator.call_args.kwargs["feedback"])
                output = response["data"]
                expected = second if keeps_second else first
                self.assertEqual(output["adjusted_ingredients"], expected["adjusted_ingredients"])
                result = output["nutrition_target_results"]
                self.assertEqual(result["status"], expected_status)
                self.assertEqual(result["targets"]["protein_g"]["source"], "reference" if keeps_second else "ai_estimate")
                self.mock_save_history.assert_called_once()
                self.assertEqual(self.mock_save_history.call_args.args[3]["nutrition_target_results"], result)

    async def test_nutrition_retry_does_not_run_for_only_missing_data(self):
        request = GenerateRecipeTextRequest(**{
            **self.make_request().model_dump(), "nutrition_targets": {"calories": {"max": 500}},
        })
        result = deepcopy(_STUB_NUTRITION_RESULT)
        result.target_nutrients = {"calories": {"actual": None, "source": None, "missing_ingredients": ["น้ำมัน"]}}
        self.mock_compute_nutrition.return_value = result
        with patch("main.call_agentic_llm", return_value=deepcopy(VALID_RECIPE)) as generator:
            response = await call_handler(request)
        generator.assert_called_once()
        targets = response["data"]["nutrition_target_results"]
        self.assertEqual(targets["status"], "insufficient_data")
        self.assertEqual(targets["targets"]["calories"]["missing_ingredients"], ["น้ำมัน"])

    def test_protein_target_validation(self):
        body = self.make_request().model_dump()
        for value in ("25", True, 0, -1, float("inf"), float("nan"), 25.15):
            with self.subTest(value=value), self.assertRaises(ValidationError):
                GenerateRecipeTextRequest(**{**body, "protein_target_g_per_serving": value})
        for value in (None, 25, 25.1):
            self.assertEqual(GenerateRecipeTextRequest(**{**body, "protein_target_g_per_serving": value}).protein_target_g_per_serving, value)

    async def test_protein_target_uses_engine_status_and_is_saved_without_extra_retry(self):
        request = GenerateRecipeTextRequest(**{**self.make_request().model_dump(), "protein_target_g_per_serving": 25})
        for status, expected in (("estimated", (26.7, 1.7)), ("insufficient_data", (None, None)),
                                 ("calculated", (26.7, 1.7)), ("sanity_failed", (None, None)),
                                 ("engine_failed", (None, None))):
            with self.subTest(status=status):
                self.mock_compute_nutrition.side_effect = None
                self.mock_compute_nutrition.return_value = NutritionResult(
                    {**_STUB_NUTRITION_RESULT.nutrition, "protein_g": 26.7,
                     "calories": 3001 if status == "sanity_failed" else 100}, True, [],
                    protein_status="estimated" if status == "sanity_failed" else status,
                )
                if status == "engine_failed":
                    self.mock_compute_nutrition.side_effect = RuntimeError("fixture failure")
                with patch("main.call_agentic_llm", return_value=deepcopy(VALID_RECIPE)) as generator:
                    response = await call_handler(request)
                generator.assert_called_once()
                self.assertIn("25", str(generator.call_args.args[1]))
                self.assertNotIn("protein_target_g_per_serving", request.preferences)
                result = response["data"]["protein_target_result"]
                self.assertEqual(result, {"target_g_per_serving": 25, "computed_g_per_serving": expected[0],
                                          "difference_g_per_serving": expected[1],
                                          "status": "insufficient_data" if status.endswith("_failed") else status})
                self.assertEqual(self.mock_save_history.call_args.args[3]["protein_target_result"], result)

    def setUp(self):
        personalization_patcher = patch(
            "main.get_personalization_for_request",
            new=AsyncMock(return_value=None),
        )
        self.mock_personalization = personalization_patcher.start()
        self.addCleanup(personalization_patcher.stop)

        patcher = patch("main.compute_recipe_nutrition", return_value=_STUB_NUTRITION_RESULT)
        self.mock_compute_nutrition = patcher.start()
        self.addCleanup(patcher.stop)

        history_patcher = patch("main.save_generate_history", return_value=101)
        self.mock_save_history = history_patcher.start()
        self.addCleanup(history_patcher.stop)

    @staticmethod
    def make_request():
        return GenerateRecipeTextRequest(
            recipe={"name": "Custom Recipe from Fridge"},
            ingredients=[{"id": 1, "name": "minced pork"}, {"id": 2, "name": "holy basil leaves"}],
            preferences={"allergy": "", "taste": "", "equipment": "", "extra": ""},
        )

    async def run_retry_case(self, invalid_recipe):
        responses = [invalid_recipe, deepcopy(VALID_RECIPE)]
        feedbacks = []

        def fake_llm(ingredients, user_prefs, base_recipe, feedback=None):
            feedbacks.append(feedback)
            return responses.pop(0)

        with patch("main.call_agentic_llm", side_effect=fake_llm) as mock_llm:
            response = await call_handler(self.make_request())

        return response, mock_llm, feedbacks

    async def test_request_session_is_closed_before_any_llm_call(self):
        # get_current_user's lookup opens a transaction on this Session; it must
        # be ended before the (slow) LLM calls so no connection sits idle in
        # transaction across them.
        events = []
        db = MagicMock()
        db.close.side_effect = lambda: events.append("close")

        def fake_llm(ingredients, user_prefs, base_recipe, feedback=None):
            events.append("llm")
            return deepcopy(VALID_RECIPE)

        with patch("main.call_agentic_llm", side_effect=fake_llm):
            response = await generate_recipe_text(self.make_request(), current_user=TEST_USER, db=db)

        self.assertEqual(response["status"], "success")
        self.assertEqual(events[0], "close")
        self.assertIn("llm", events)
        self.assertLess(events.index("close"), events.index("llm"))

    async def test_handler_sends_presence_names_without_quantity(self):
        captured = {}

        def fake_llm(ingredients, user_prefs, base_recipe, feedback=None):
            captured["ingredients"] = ingredients
            return VALID_RECIPE

        request = GenerateRecipeTextRequest(
            recipe={"name": "Custom Recipe from Fridge"},
            ingredients=[
                {
                    "id": 1,
                    "name": "minced pork",
                    "quantity": "250 grams",
                    "image": "pork.png",
                },
                {"id": 2, "name": "holy basil leaves"},
            ],
            preferences={"allergy": "", "taste": "", "equipment": "", "extra": ""},
        )

        with patch("main.call_agentic_llm", side_effect=fake_llm) as mock_llm:
            response = await call_handler(request)

        self.assertEqual(response["status"], "success")
        self.assertEqual(captured["ingredients"], ["minced pork", "holy basil leaves"])
        self.assertEqual(response["data"]["servings"], 2)
        self.assertEqual(response["data"]["nutrition"]["basis"], "per_serving")
        mock_llm.assert_called_once()

    async def test_handler_retries_none_or_non_dictionary_recipe(self):
        for malformed in (None, ["not", "a", "recipe"]):
            with self.subTest(malformed=malformed):
                response, mock_llm, feedbacks = await self.run_retry_case(malformed)

                self.assertEqual(response["status"], "success")
                self.assertEqual(mock_llm.call_count, 2)
                self.assertEqual(feedbacks, [None, "Invalid recipe"])

    async def test_five_checks_send_first_reason_back_then_accept_correction(self):
        candidates = []
        unknown = deepcopy(VALID_RECIPE)
        unknown["adjusted_ingredients"].append("กุ้ง 100 กรัม")
        candidates.append((unknown, "Invalid ingredient found:"))
        missing = deepcopy(VALID_RECIPE)
        missing["instructions"].append("เติมน้ำปลา")
        candidates.append((missing, "Undeclared ingredient"))
        numeric = deepcopy(VALID_RECIPE)
        numeric["nutrition"].update(calories=300, protein_g=10000, carbs_g=10000, fat_g=10000)
        candidates.append((numeric, "Nutrition contradiction:"))
        named = deepcopy(VALID_RECIPE)
        named["recipe_name"] = "Shrimp soup"
        candidates.append((named, "Missing named ingredient:"))
        flavor = deepcopy(VALID_RECIPE)
        flavor.update(recipe_name="Pad Thai", instructions=["ผัดนมวัวกับน้ำปลา"])
        flavor["adjusted_ingredients"].extend(["นมวัว 50 ml", "น้ำปลา 5 ml"])
        candidates.append((flavor, "Flavor F01:"))
        for invalid, prefix in candidates:
            with self.subTest(prefix=prefix):
                body = self.make_request()
                body.ingredients.append({"name": "cow milk"})
                with patch("main.call_agentic_llm", side_effect=[invalid, deepcopy(VALID_RECIPE)]) as generator:
                    response = await call_handler(body)
                self.assertEqual(response["status"], "success")
                self.assertEqual(generator.call_count, 2)
                self.assertTrue(generator.call_args.kwargs["feedback"].startswith(prefix))

    async def test_retry_feedback_is_preserved_without_logging_request_or_rejected_text(self):
        request = self.make_request()
        request.preferences["extra"] = "private-free-text"
        request.recipe["name"] = "private-base-name"
        request.ingredients.append({"name": "private-selected-food"})
        invalid = deepcopy(VALID_RECIPE)
        invalid["adjusted_ingredients"].append("private-rejected-food 5 กรัม")
        with patch("main.call_agentic_llm", side_effect=[invalid, deepcopy(VALID_RECIPE)]) as generator, \
                patch("builtins.print") as print_log:
            response = await call_handler(request)
        self.assertEqual(response["status"], "success")
        self.assertIn("private-rejected-food", generator.call_args.kwargs["feedback"])
        logged = str(print_log.call_args_list)
        for private in ("private-free-text", "private-base-name", "private-selected-food", "private-rejected-food"):
            self.assertNotIn(private, logged)

    async def test_unresolved_identity_stops_after_three_and_does_not_save(self):
        invalid = deepcopy(VALID_RECIPE)
        invalid["adjusted_ingredients"].append("กุ้ง 100 กรัม")
        with patch("main.call_agentic_llm", return_value=invalid) as generator:
            response = await call_handler(self.make_request())
        self.assertEqual(response["status"], "error")
        self.assertEqual(generator.call_count, 3)
        self.assertIn("Invalid ingredient found:", generator.call_args.kwargs["feedback"])
        self.mock_save_history.assert_not_called()
        self.mock_compute_nutrition.assert_not_called()

    @staticmethod
    def basil_egg_case():
        names = ["minced pork", "holy basil leaves", "garlic", "bird's eye chilies",
                 "oyster sauce", "soy sauce", "fish sauce", "sugar", "vegetable oil", "ไข่ไก่"]
        request = GenerateRecipeTextRequest(
            recipe={"name": "Stir-Fried Basil with pork"},
            ingredients=[{"name": name} for name in names],
            preferences={"taste": "เผ็ดปานกลาง", "allergies": "ไม่มีอาการแพ้", "equipment": "เตาไฟฟ้า", "extra": ""},
        )
        candidate = deepcopy(VALID_RECIPE)
        candidate["recipe_name"] = "ผัดกะเพราหมูและไข่"
        candidate["adjusted_ingredients"].extend(["ไข่ไก่ 1 ฟอง", "พริกขี้หนู 5-7 เม็ด"])
        candidate["instructions"].extend(["ต้มไข่ให้สุก", "ใส่พริกขี้หนูแล้วผัดหมูและใบกะเพรา"])
        return request, candidate

    async def test_basil_chicken_egg_range_passes_and_real_nutrition_abstains(self):
        request, candidate = self.basil_egg_case()
        self.mock_compute_nutrition.side_effect = compute_recipe_nutrition
        with patch("main.call_agentic_llm", return_value=candidate) as generator, \
             patch("nutrition.calculator.match_ingredient", return_value=synthetic_match(alias="หมูสับ")) as lookup:
            response = await call_handler(request)
        self.assertEqual(response["status"], "success")
        generator.assert_called_once()
        data = response["data"]
        self.assertIn("พริกขี้หนู 5-7 เม็ด", data["adjusted_ingredients"])
        self.assertIs(data["nutrition_partially_estimated"], True)
        self.assertEqual(data["nutrition"], candidate["nutrition"])
        self.assertIn("computed_nutrition", data)
        self.assertNotIn("พริกขี้หนู", [call.args[1] for call in lookup.call_args_list])
        pepper = next(item for item in data["nutrition_ingredient_evidence"] if item["raw"] == "พริกขี้หนู 5-7 เม็ด")
        self.assertEqual(pepper["reason"], "quantity_unresolved")
        self.mock_save_history.assert_called_once()

    async def test_missing_egg_feedback_can_be_corrected_without_exhaustion(self):
        request, corrected = self.basil_egg_case()
        missing = deepcopy(corrected)
        missing["adjusted_ingredients"].remove("ไข่ไก่ 1 ฟอง")
        with patch("main.call_agentic_llm", side_effect=[missing, corrected]) as generator:
            response = await call_handler(request)
        self.assertEqual(response["status"], "success")
        self.assertEqual(generator.call_count, 2)
        self.assertIn("Undeclared ingredient", generator.call_args.kwargs["feedback"])

    async def test_missing_egg_still_exhausts_without_saving_or_calculating(self):
        request, missing = self.basil_egg_case()
        missing["adjusted_ingredients"].remove("ไข่ไก่ 1 ฟอง")
        with patch("main.call_agentic_llm", return_value=missing) as generator:
            response = await call_handler(request)
        self.assertEqual(response["status"], "error")
        self.assertEqual(generator.call_count, 3)
        self.assertIn("Undeclared ingredient", generator.call_args.kwargs["feedback"])
        self.mock_save_history.assert_not_called()
        self.mock_compute_nutrition.assert_not_called()

    async def test_handler_retries_missing_or_wrong_nutrient_value(self):
        invalid_recipes = []

        missing = deepcopy(VALID_RECIPE)
        missing["nutrition"].pop("protein_g")
        invalid_recipes.append((missing, "Invalid nutrition value: protein_g"))

        wrong_type = deepcopy(VALID_RECIPE)
        wrong_type["nutrition"]["fat_g"] = "24"
        invalid_recipes.append((wrong_type, "Invalid nutrition value: fat_g"))

        for invalid_recipe, expected_feedback in invalid_recipes:
            with self.subTest(expected_feedback=expected_feedback):
                response, mock_llm, feedbacks = await self.run_retry_case(
                    invalid_recipe
                )

                self.assertEqual(response["status"], "success")
                self.assertEqual(mock_llm.call_count, 2)
                self.assertEqual(feedbacks, [None, expected_feedback])

    async def test_handler_retries_invalid_diet_tags_or_safety_warning(self):
        invalid_recipes = []

        missing_tags = deepcopy(VALID_RECIPE)
        missing_tags.pop("diet_tags")
        invalid_recipes.append((missing_tags, "Invalid diet tags"))

        wrong_tags = deepcopy(VALID_RECIPE)
        wrong_tags["diet_tags"] = ["Thai", " "]
        invalid_recipes.append((wrong_tags, "Invalid diet tags"))

        missing_warning = deepcopy(VALID_RECIPE)
        missing_warning.pop("safety_warning")
        invalid_recipes.append((missing_warning, "Invalid safety warning"))

        wrong_warning = deepcopy(VALID_RECIPE)
        wrong_warning["safety_warning"] = []
        invalid_recipes.append((wrong_warning, "Invalid safety warning"))

        for invalid_recipe, expected_feedback in invalid_recipes:
            with self.subTest(expected_feedback=expected_feedback):
                response, mock_llm, feedbacks = await self.run_retry_case(
                    invalid_recipe
                )

                self.assertEqual(response["status"], "success")
                self.assertEqual(mock_llm.call_count, 2)
                self.assertEqual(feedbacks, [None, expected_feedback])

    async def test_handler_retries_prohibited_stock_conclusions(self):
        invalid_recipes = []

        instruction_claim = deepcopy(VALID_RECIPE)
        instruction_claim["instructions"][0] = "วัตถุดิบไม่พอ ต้องซื้อเพิ่ม"
        invalid_recipes.append(instruction_claim)

        warning_claim = deepcopy(VALID_RECIPE)
        warning_claim["safety_warning"] = "Not enough ingredients; must buy more."
        invalid_recipes.append(warning_claim)

        positive_instruction_claim = deepcopy(VALID_RECIPE)
        positive_instruction_claim["instructions"][0] = (
            "มีวัตถุดิบเพียงพอ เริ่มทำอาหารได้"
        )
        invalid_recipes.append(positive_instruction_claim)

        positive_warning_claim = deepcopy(VALID_RECIPE)
        positive_warning_claim["safety_warning"] = (
            "You have enough ingredients; ingredients are sufficient."
        )
        invalid_recipes.append(positive_warning_claim)

        for invalid_recipe in invalid_recipes:
            with self.subTest(invalid_recipe=invalid_recipe):
                response, mock_llm, feedbacks = await self.run_retry_case(
                    invalid_recipe
                )

                self.assertEqual(response["status"], "success")
                self.assertEqual(mock_llm.call_count, 2)
                self.assertEqual(feedbacks, [None, "Prohibited stock conclusion"])

    def test_validate_recipe_preflights_shape_before_six_stages(self):
        try:
            result = validate_recipe({}, ["minced pork"], {})
        except Exception as exc:
            self.fail(f"validation raised {type(exc).__name__}: {exc}")

        self.assertEqual(
            result, {"status": "fail", "reason": "Invalid recipe name"}
        )

    def test_check_nutrition_is_defensive_when_called_directly(self):
        for recipe in (None, {}, {"nutrition": None}):
            with self.subTest(recipe=recipe):
                try:
                    result = check_nutrition(recipe)
                except Exception as exc:
                    self.fail(f"nutrition check raised {type(exc).__name__}: {exc}")
                self.assertEqual(result[0], False)

    def test_prompt_defines_servings_recipe_totals_and_per_serving_nutrition(self):
        captured = {}

        def fake_generate_content(**kwargs):
            captured.update(kwargs)
            return SimpleNamespace(text='{"recipe_name": "captured"}')

        fake_client = SimpleNamespace(
            models=SimpleNamespace(generate_content=fake_generate_content)
        )

        with patch("main.client", fake_client):
            call_agentic_llm(["minced pork"], {}, {"name": "test"})

        prompt = captured["contents"]
        self.assertIn("ทุกวัตถุดิบที่ใช้ในขั้นตอน", prompt)
        self.assertIn("หมูสับ", prompt)
        self.assertIn("เฉพาะผัดไทย/ผัดกะเพรา", prompt)
        self.assertIn("servings คือจำนวนที่เสิร์ฟของสูตรนี้", prompt)
        self.assertIn(
            "ปริมาณใน adjusted_ingredients ต้องเป็นปริมาณรวมสำหรับทั้งสูตร ซึ่งครอบคลุมจำนวนที่เสิร์ฟตาม servings",
            prompt,
        )
        self.assertIn(
            "ค่า calories, protein_g, carbs_g และ fat_g ใน nutrition ต้องเป็นค่าต่อ 1 ที่เสิร์ฟ",
            prompt,
        )
        self.assertIn(
            "หากประมาณค่าโภชนาการเป็นค่ารวมทั้งสูตร ต้องหารด้วย servings ก่อนตอบ",
            prompt,
        )

    async def test_final_output_nutrition_is_replaced_by_computed_value(self):
        with patch("main.call_agentic_llm", side_effect=[deepcopy(VALID_RECIPE)]):
            response = await call_handler(self.make_request())

        self.assertEqual(response["data"]["nutrition"], _STUB_NUTRITION_RESULT.nutrition)
        self.assertEqual(response["data"]["llm_estimated_nutrition"], VALID_RECIPE["nutrition"])
        self.assertEqual(response["data"]["nutrition_partially_estimated"], False)
        self.assertEqual(response["data"]["computed_nutrition"], _STUB_NUTRITION_RESULT.nutrition)
        self.mock_compute_nutrition.assert_called_once()

    async def test_partially_estimated_result_keeps_llm_guess_and_exposes_computed_separately(self):
        partial = NutritionResult(
            nutrition={"basis": "per_serving", "calories": 2.0, "protein_g": 2.0, "carbs_g": 2.0, "fat_g": 2.0},
            partially_estimated=True,
            partially_estimated_reasons=["unparsed quantity: ใบกะเพรา 1 ถ้วย"],
        )
        self.mock_compute_nutrition.return_value = partial
        with patch("main.call_agentic_llm", side_effect=[deepcopy(VALID_RECIPE)]):
            response = await call_handler(self.make_request())

        self.assertEqual(response["status"], "success")
        self.assertEqual(response["data"]["nutrition"], VALID_RECIPE["nutrition"])
        self.assertNotEqual(response["data"]["nutrition"], partial.nutrition)
        self.assertEqual(response["data"]["computed_nutrition"], partial.nutrition)
        self.assertEqual(response["data"]["llm_estimated_nutrition"], VALID_RECIPE["nutrition"])
        self.assertEqual(response["data"]["nutrition_partially_estimated"], True)

    async def test_sanity_bound_failure_on_clean_computed_result_flags_and_keeps_llm_guess(self):
        for bad_calories in (3500.0, -5.0):
            with self.subTest(calories=bad_calories):
                insane = NutritionResult(
                    nutrition={"basis": "per_serving", "calories": bad_calories, "protein_g": 1.0, "carbs_g": 1.0, "fat_g": 1.0},
                    partially_estimated=False,
                    partially_estimated_reasons=[],
                )
                self.mock_compute_nutrition.return_value = insane
                with patch("main.call_agentic_llm", side_effect=[deepcopy(VALID_RECIPE)]):
                    response = await call_handler(self.make_request())

                self.assertEqual(response["status"], "success")
                self.assertEqual(response["data"]["nutrition_partially_estimated"], True)
                self.assertEqual(response["data"]["nutrition"], VALID_RECIPE["nutrition"])
                self.assertEqual(response["data"]["computed_nutrition"], insane.nutrition)

    async def test_real_calculator_provenance_reaches_existing_partial_api_branch(self):
        self.mock_compute_nutrition.side_effect = compute_recipe_nutrition
        for basis, derivation, expected_reason, expected_calories in (
            ("100g", None, "source_unverified", 107.5),
            ("100g", {"proxy": "synthetic substitute"}, "proxy_composition", 107.5),
            ("100g", {"energy_kcal": "atwater"}, "derived_macros", 107.5),
            # Only the tablespoon of oil contributes 15 mL across two servings.
            ("100ml", None, "unsupported_nutrition_basis", 7.5),
        ):
            with self.subTest(basis=basis, derivation=derivation):
                match = NutritionMatch(1, MacroValues(100, 5, 10, 1), "INMU", "synthetic", derivation, None, basis)
                with patch("nutrition.calculator.match_ingredient", return_value=match), \
                        patch("main.call_agentic_llm", return_value=deepcopy(VALID_RECIPE)):
                    response = await call_handler(self.make_request())
                data = response["data"]
                self.assertEqual(response["status"], "success")
                self.assertIs(data["nutrition_partially_estimated"], True)
                self.assertEqual(data["nutrition"], VALID_RECIPE["nutrition"])
                self.assertEqual(data["llm_estimated_nutrition"], VALID_RECIPE["nutrition"])
                self.assertEqual(data["computed_nutrition"]["calories"], expected_calories)
                self.assertIn(expected_reason, [item.get("reason") for item in data["nutrition_ingredient_evidence"]])
                history = self.mock_save_history.call_args.args[3]
                self.assertEqual(history["nutrition_ingredient_evidence"], data["nutrition_ingredient_evidence"])

    async def test_engine_failure_keeps_llm_guess_and_flags_instead_of_erroring(self):
        self.mock_compute_nutrition.side_effect = RuntimeError("db exploded")
        with patch("main.call_agentic_llm", side_effect=[deepcopy(VALID_RECIPE)]):
            response = await call_handler(self.make_request())

        self.assertEqual(response["status"], "success")
        self.assertEqual(response["data"]["nutrition"], VALID_RECIPE["nutrition"])
        self.assertEqual(response["data"]["nutrition_partially_estimated"], True)
        self.assertNotIn("computed_nutrition", response["data"])

    async def test_real_calculator_synthetic_qualified_result_enters_computed_branch(self):
        self.mock_compute_nutrition.side_effect = compute_recipe_nutrition
        recipe = deepcopy(VALID_RECIPE)
        recipe["adjusted_ingredients"] = ["หมูสับ 200 กรัม"]
        recipe["recipe_name"] = "Pork soup"
        recipe["instructions"] = ["ต้มหมูสับให้สุก"]
        with patch("nutrition.calculator.match_ingredient", return_value=synthetic_match(alias="หมูสับ")), \
             patch("main.call_agentic_llm", return_value=recipe):
            response = await call_handler(self.make_request())
        data = response["data"]
        self.assertEqual(response["status"], "success")
        self.assertIs(data["nutrition_partially_estimated"], False)
        self.assertEqual(data["nutrition"], data["computed_nutrition"])
        self.assertEqual(data["nutrition"]["calories"], 100)
        self.assertEqual(data["llm_estimated_nutrition"], VALID_RECIPE["nutrition"])

    async def test_real_calculator_stale_synthetic_evidence_keeps_llm_branch(self):
        self.mock_compute_nutrition.side_effect = compute_recipe_nutrition
        recipe = deepcopy(VALID_RECIPE)
        recipe["adjusted_ingredients"] = ["หมูสับ 200 กรัม"]
        recipe["recipe_name"] = "Pork soup"
        recipe["instructions"] = ["ต้มหมูสับให้สุก"]
        match = synthetic_match(alias="หมูสับ")
        match.macros.calories = 200
        with patch("nutrition.calculator.match_ingredient", return_value=match), \
             patch("main.call_agentic_llm", return_value=recipe):
            response = await call_handler(self.make_request())
        data = response["data"]
        self.assertEqual(response["status"], "success")
        self.assertIs(data["nutrition_partially_estimated"], True)
        self.assertEqual(data["nutrition"], VALID_RECIPE["nutrition"])
        self.assertEqual(data["computed_nutrition"]["calories"], 200)

    async def test_shared_valid_recipe_fixture_is_not_mutated(self):
        # (rev 3) Regression test: test_handler_sends_presence_names_
        # without_quantity (elsewhere in this file) passes VALID_RECIPE
        # itself, not a copy, as call_agentic_llm's return value -- proves
        # main.py doesn't mutate it in place.
        original_nutrition = deepcopy(VALID_RECIPE["nutrition"])
        with patch("main.call_agentic_llm", side_effect=[VALID_RECIPE]):
            await call_handler(self.make_request())
        self.assertEqual(VALID_RECIPE["nutrition"], original_nutrition)

    async def test_history_writer_gets_approved_output_and_id_is_returned(self):
        request = self.make_request()
        with patch("main.call_agentic_llm", side_effect=[deepcopy(VALID_RECIPE)]):
            response = await generate_recipe_text(request, current_user=TEST_USER, db=TEST_DB)

        self.assertEqual(response["status"], "success")
        self.assertEqual(response["data"]["history_id"], 101)
        self.mock_save_history.assert_called_once()
        db, user, passed_request, final_output = self.mock_save_history.call_args.args
        self.assertIs(db, TEST_DB)
        self.assertIs(user, TEST_USER)
        self.assertIs(passed_request, request)
        expected = dict(response["data"])
        expected.pop("history_id")
        personalization = expected.pop("personalization")
        self.assertEqual(final_output, expected)
        self.assertNotIn("history_id", final_output)
        self.assertNotIn("personalization", final_output)
        self.assertEqual(
            personalization,
            {"applied": False, "positives": 0, "negatives": 0},
        )

    async def test_history_write_failure_still_returns_recipe(self):
        self.mock_save_history.return_value = None
        with patch("main.call_agentic_llm", side_effect=[deepcopy(VALID_RECIPE)]):
            response = await call_handler(self.make_request())
        self.assertEqual(response["status"], "success")
        self.assertIsNone(response["data"]["history_id"])
        self.assertEqual(response["data"]["recipe_name"], VALID_RECIPE["recipe_name"])

    async def test_history_not_written_when_generation_fails(self):
        with patch("main.call_agentic_llm", return_value=None):
            response = await call_handler(self.make_request())
        self.assertEqual(response["status"], "error")
        self.mock_save_history.assert_not_called()


class SaveGenerateHistoryTests(unittest.TestCase):
    def test_swallows_db_errors_and_logs_safely(self):
        db = MagicMock()
        db.get.return_value = TEST_USER
        with patch("main.insert_generate_history", side_effect=RuntimeError("บันทึกไม่ได้ → 🌶️")), \
                patch("main._print_safe") as print_safe:
            # request must have .recipe, so the failure comes from the insert,
            # not from an AttributeError before it.
            result = save_generate_history(db, TEST_USER, SimpleNamespace(recipe={}), {"recipe_name": "X"})
        self.assertIsNone(result)
        db.rollback.assert_called_once()
        print_safe.assert_called_once()

    def test_returns_inserted_id(self):
        db = MagicMock()
        db.get.return_value = TEST_USER
        with patch("main.insert_generate_history", return_value=55) as insert:
            request = SimpleNamespace(recipe={"id": 5})
            result = save_generate_history(db, TEST_USER, request, {"recipe_name": "X"})
        self.assertEqual(result, 55)
        insert.assert_called_once_with(
            db, user_id=7, request_recipe={"id": 5}, final_output={"recipe_name": "X"}
        )

    def test_rechecks_before_persisting_result_from_old_session(self):
        from fastapi import HTTPException

        db = MagicMock()
        db.get.return_value = SimpleNamespace(id=7, account_status="active", session_version=2)
        with patch("main.insert_generate_history") as insert, self.assertRaises(HTTPException) as raised:
            save_generate_history(db, TEST_USER, SimpleNamespace(recipe={}), {"recipe_name": "X"})
        self.assertEqual(raised.exception.status_code, 401)
        insert.assert_not_called()


if __name__ == "__main__":
    unittest.main()

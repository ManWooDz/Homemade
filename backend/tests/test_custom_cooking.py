"""Exercise preview, selection and history through the authenticated API offline."""
import json
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

from sqlalchemy import func, select

from database.models import (
    AllergenEdge, Base, BaseRecipe, CatalogIngredient, CatalogIngredientName, GenerateHistory, IngredientNode,
    IngredientNutrition, IngredientNutritionAlias, Notification, UserIngredient,
)
from database.seed_allergen_graph import seed_allergen_graph
from nutrition.calculator import NutritionResult
from recipe_instructions import instruction_registry
from test_allergy_generation_integration import SAFE, provider_response
from test_history_endpoints import HistoryEndpointTestCase


def proposal(name, canonical, method="stir_fry", *, refs=("i1",)):
    return {
        "name": name, "canonical_name": canonical, "method": method,
        "description": "รสกลมกล่อม", "main_ids": ["i1"], "ingredient_ids": list(refs),
    }


class CustomCookingTests(HistoryEndpointTestCase):
    def setUp(self):
        super().setUp()
        self.addCleanup(self.engine.dispose)
        Base.metadata.create_all(self.engine, tables=[
            CatalogIngredient.__table__, CatalogIngredientName.__table__, UserIngredient.__table__, IngredientNode.__table__,
            AllergenEdge.__table__, IngredientNutrition.__table__, IngredientNutritionAlias.__table__,
        ])
        self.cook = self.login("custom-cook@example.test")
        self.addCleanup(self.cook.close)
        with self.session_local() as db:
            self.user = self.user_id("custom-cook@example.test")
            pork = UserIngredient(user_id=self.user, name="หมูสับ")
            milk = UserIngredient(user_id=self.user, name="milk")
            db.add_all([pork, milk, BaseRecipe(name="Pork", image="/images/menus/pork.png")])
            db.commit()
            self.input = {
                "ingredients": [
                    {"name": "หมูสับ", "fridge_ingredient_id": pork.id, "fridge_binding_revision": None},
                    {"name": "milk", "fridge_ingredient_id": milk.id, "fridge_binding_revision": None},
                ],
                "preferences": {"allergies": "", "taste": "", "extra": "", "equipment": ""},
                "locale": "th",
            }
        self.provider = MagicMock()
        self.patch("main.client", SimpleNamespace(models=self.provider))
        self.patch("main.SessionLocal", self.session_local)
        self.patch("main.get_personalization_for_request", AsyncMock(return_value=None))
        estimator = MagicMock()
        estimator.estimate.return_value = []
        self.patch("main.NutritionLLMEstimator", MagicMock(return_value=estimator))

    def patch(self, target, new):
        patcher = patch(target, new=new)
        patcher.start()
        self.addCleanup(patcher.stop)

    def post(self, route, body=None, client=None):
        response = (client or self.cook).post(
            "/api/custom-cooking/" + route, json=body if body is not None else self.input, headers=self.origin,
        )
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def provider_options(self, *options):
        return SimpleNamespace(text=json.dumps({"options": options}, ensure_ascii=False))

    def preview(self, *options):
        self.provider.generate_content.return_value = self.provider_options(*options)
        result = self.post("menu-options")
        self.assertEqual(result["status"], "success", result)
        return result["data"]["options"]

    def selection(self, option):
        return {**self.input, "selection_token": option["selection_token"]}

    def counts(self):
        with self.session_local() as db:
            return tuple(db.scalar(select(func.count()).select_from(model))
                         for model in (GenerateHistory, Notification))

    def test_preview_then_selected_recipe_writes_once_and_replays(self):
        options = self.preview(
            proposal("หมูสับผัด", "Pork"),
            proposal("หมูสับนึ่ง", "Steamed Pork", "steam"),
            proposal("ต้มหมูสับ", "Pork Soup", "boil"),
        )
        self.assertEqual(len(options), 3)
        self.assertEqual(options[0]["image_url"], "/images/menus/pork.png")
        self.assertEqual(options[0]["main_ingredients"], ["หมูสับ"])
        self.assertIsNone(options[1]["image_url"])
        self.assertEqual(self.counts(), (0, 0))
        self.provider.generate_content.assert_called_once()
        self.provider.generate_content.return_value = provider_response(SAFE, ("milk",))
        selected = self.selection(options[0])
        result = self.post("recipes", selected)
        self.assertEqual(result["status"], "success", result)
        self.assertEqual(result["data"]["recipe_name"], "Pork")
        self.assertEqual(result["data"]["display_name"], "หมูสับผัด")
        self.assertIsNotNone(result["data"]["history_id"])
        self.assertEqual(self.counts(), (1, 1))
        history = self.cook.get("/api/history").json()["data"]
        self.assertEqual(history[0]["image"], "/images/menus/pork.png")
        self.assertEqual(history[0]["recipe_data"]["display_name"], "หมูสับผัด")
        self.assertNotIn("custom_cooking_set_id", history[0]["recipe_data"])
        again = self.post("recipes", selected)
        self.assertEqual(again["data"], result["data"])
        self.assertIsNone(again["notification"])
        self.assertEqual(self.post("recipes", self.selection(options[1]))["code"], "menu_selection_completed")
        self.assertEqual(self.counts(), (1, 1))
        self.assertEqual(self.provider.generate_content.call_count, 2)

    def test_partial_empty_and_allergen_screening(self):
        with self.session_local() as db:
            seed_allergen_graph(db)
            db.commit()
        self.input["preferences"]["allergies"] = "milk"
        safe = proposal("หมูสับผัด", "Pork")
        blocked = proposal("หมูสับใส่นม", "Pork with Milk", refs=("i1", "i2"))
        blocked_title = proposal("หมูสับซอสนม", "Pork in Milk Sauce")
        invalid = proposal("หมูต้ม", "Pork Soup", refs=("i1", "i999"))
        self.assertEqual(len(self.preview(safe, blocked, invalid)), 1)
        self.assertEqual(len(self.preview(safe, proposal("หมูอบ", "Baked Pork", "bake"), safe)), 2)
        self.assertEqual(self.preview(blocked, invalid), [])
        self.assertEqual(self.preview(blocked_title), [])
        self.assertEqual(self.counts(), (0, 0))

    def test_unavailable_graph_and_changed_fridge_abort_before_model(self):
        self.input["preferences"]["allergies"] = "ลดแป้ง"
        self.assertEqual(self.post("menu-options")["code"], "allergy_preferences_ambiguous")
        self.input["preferences"]["allergies"] = "milk"
        self.assertEqual(self.post("menu-options")["code"], "allergy_validation_unavailable")
        self.input["preferences"]["allergies"] = ""
        option = self.preview(proposal("หมูสับผัด", "Pork"))[0]
        self.provider.generate_content.reset_mock()
        with self.session_local() as db:
            db.get(UserIngredient, self.input["ingredients"][0]["fridge_ingredient_id"]).name = "เนื้อวัว"
            db.commit()
        self.assertEqual(self.post("menu-options")["code"], "fridge_selection_stale")
        self.assertEqual(self.post("recipes", self.selection(option))["code"], "fridge_selection_stale")
        self.provider.generate_content.assert_not_called()
        self.assertEqual(self.counts(), (0, 0))

    def test_selection_rejects_changed_inputs_foreign_users_and_expiry(self):
        option = self.preview(proposal("หมูสับผัด", "Pork"))[0]
        selection = self.selection(option)
        foreign = self.login("another-cook@example.test")
        self.addCleanup(foreign.close)
        self.assertEqual(self.post("recipes", selection, client=foreign)["code"], "menu_selection_invalid")
        self.assertEqual(self.post("recipes", {**selection, "locale": "en"})["code"], "menu_selection_invalid")
        with patch("custom_cooking.datetime") as clock:
            clock.now.return_value = datetime.now(timezone.utc) - timedelta(hours=1)
            expired = self.preview(proposal("หมูสับผัด", "Pork"))[0]
        self.provider.generate_content.reset_mock()
        self.assertEqual(self.post("recipes", self.selection(expired))["code"], "menu_selection_expired")
        self.provider.generate_content.assert_not_called()

    def test_wrong_dish_or_method_never_creates_history(self):
        options = self.preview(proposal("หมูสับผัด", "Pork"), proposal("ต้มหมูสับ", "Pork Soup", "boil"))
        for option, recipe, code in (
            (options[0], {**SAFE, "recipe_name": "Another Dish"}, "selected_title_mismatch"),
            (options[1], {**SAFE, "recipe_name": "Pork Soup"}, "selected_method_mismatch"),
        ):
            with self.subTest(option=option["name"]):
                self.provider.generate_content.reset_mock()
                self.provider.generate_content.return_value = provider_response(recipe, ("milk",))
                with self.assertLogs("custom_cooking", level="WARNING") as captured:
                    result = self.post("recipes", self.selection(option))
                self.assertEqual(result["status"], "error", result)
                self.assertEqual(self.provider.generate_content.call_count, 3)
                self.assertEqual(self.counts(), (0, 0))
                self.assertEqual([entry.getMessage() for entry in captured.records], [
                    f"[Custom Cooking] validation attempt={attempt} stage=selected_dish reason_code={code}"
                    for attempt in range(1, 4)
                ])

    def test_validation_subreasons_are_logged_only_for_custom_cooking(self):
        option = self.preview(proposal("หมูสับผัด", "Pork"))[0]
        raw = json.loads(provider_response(SAFE, ("milk",)).text)
        pork_ref = raw["instructions"][0]["ingredients"][0]
        invalid_format = {**raw, "instructions": [
            {**raw["instructions"][0], "ingredients": ["i999"]},
        ]}
        unsafe_workflow = {**raw, "instructions": [
            {"action": "serve", "ingredients": [], "targets": [pork_ref], "excluded": []},
        ]}
        missing_title_ingredient = {**raw, "recipe_name": "Pork with Fish Sauce"}
        proposals = [SimpleNamespace(text=json.dumps(recipe)) for recipe in (
            invalid_format, unsafe_workflow, missing_title_ingredient,
        )]

        self.provider.generate_content.side_effect = proposals
        with self.assertLogs("custom_cooking", level="WARNING") as captured:
            failed = self.post("recipes", self.selection(option))
        self.assertEqual(failed["status"], "error")
        self.assertEqual([entry.getMessage() for entry in captured.records], [
            "[Custom Cooking] validation attempt=1 stage=format reason_code=invalid_ingredients_references step=1",
            "[Custom Cooking] validation attempt=2 stage=logic reason_code=missing_cooking_before_serving step=1",
            "[Custom Cooking] validation attempt=3 stage=core reason_code=missing_named_ingredient",
        ])
        retries = self.provider.generate_content.call_args_list[-2:]
        self.assertIn("Unknown or duplicate ingredients reference at step 1", retries[0].kwargs["contents"])
        self.assertIn("Missing explicit cooking before serving at step 1", retries[1].kwargs["contents"])

        self.provider.generate_content.side_effect = proposals
        with self.assertNoLogs("custom_cooking"):
            base = self.cook.post("/api/generate-recipe-text", headers=self.origin, json={
                "recipe": {"name": "Pork"},
                "ingredients": self.input["ingredients"],
                "preferences": self.input["preferences"],
            })
        self.assertEqual(base.status_code, 200, base.text)
        self.assertEqual(base.json(), failed)
        self.assertEqual(self.counts(), (0, 0))

    def test_selected_recipe_uses_registered_title_names_without_changing_ingredients(self):
        with self.session_local() as db:
            catalog = CatalogIngredient(name="มะเขือเทศ")
            tomato = UserIngredient(user_id=self.user, name="มะเขือเทศ")
            db.add_all([catalog, tomato])
            db.flush()
            db.add_all(CatalogIngredientName(ingredient_id=catalog.id, name=name, normalized_name=name)
                       for name in ("มะเขือเทศ", "tomato"))
            self.input["ingredients"].append({"name": tomato.name, "fridge_ingredient_id": tomato.id})
            db.commit()
        refs = {name: ref for ref, name in instruction_registry(["หมูสับ", "milk", "มะเขือเทศ"]).items()}
        choice = proposal("หมูผัดมะเขือเทศ", "Pork with Tomatoes", refs=(refs["minced pork"], refs["มะเขือเทศ"]))
        option = self.preview(choice)[0]
        raw = {**SAFE, "recipe_name": "Pork with Tomatoes",
               "adjusted_ingredients": [*SAFE["adjusted_ingredients"], "มะเขือเทศ 50 กรัม"],
               "instructions": [{"action": "stir_fry", "ingredients": [
                   refs["minced pork"], refs["oil"], refs["มะเขือเทศ"],
               ], "targets": [], "excluded": []}]}
        self.provider.generate_content.return_value = SimpleNamespace(text=json.dumps(raw))

        result = self.post("recipes", self.selection(option))
        self.assertEqual(result["status"], "success", result)
        self.assertEqual(result["data"]["adjusted_ingredients"], raw["adjusted_ingredients"])
        self.assertEqual(self.provider.generate_content.call_count, 2)
        self.assertEqual(self.counts(), (1, 1))

    def test_selected_recipe_prompt_adds_cooking_and_oil_order_without_bypassing_validation(self):
        with self.session_local() as db:
            egg = UserIngredient(user_id=self.user, name="ไข่ไก่")
            db.add(egg)
            db.flush()
            self.input["ingredients"].append({"name": egg.name, "fridge_ingredient_id": egg.id})
            db.commit()
        refs = {name: ref for ref, name in instruction_registry(
            [item["name"] for item in self.input["ingredients"]],
        ).items()}
        pork, egg, water, oil = (refs[name] for name in ("minced pork", "ไข่ไก่", "water", "oil"))

        def step(action, ingredients, targets=()):
            return {"action": action, "ingredients": ingredients, "targets": list(targets), "excluded": []}

        soup = {
            **SAFE, "recipe_name": "Pork and Egg Soup",
            "adjusted_ingredients": ["หมูสับ 100 กรัม", "ไข่ไก่ 1 ฟอง", "น้ำเปล่า 200 มล."],
            "instructions": [step("boil", [pork, water]), step("add", [egg], [water]), step("serve", [], [pork, egg])],
        }
        stir_fry = {
            **SAFE,
            "instructions": [step("stir_fry", [pork]), step("add", [oil], [pork]), step("serve", [], [pork])],
        }
        cooking_rule = "ถ้าเติมไข่ดิบลงในน้ำซุป ให้มีขั้น boil หรือ simmer ต่อ"
        oil_rule = "ใช้รหัสน้ำมันชนิดเดียวกันใน ingredients ของขั้น heat ก่อนผัดหรือทอด"
        for option, raw, reason in (
            (proposal("ต้มจืดหมูใส่ไข่", "Pork and Egg Soup", "boil", refs=(pork, egg, water)), soup,
             "missing_cooking_before_serving step=3"),
            (proposal("หมูสับผัด", "Pork", refs=(pork, oil)), stir_fry,
             "frying_without_declared_oil_use step=1"),
        ):
            with self.subTest(reason=reason):
                selection = self.selection(self.preview(option)[0])
                preview_prompt = self.provider.generate_content.call_args.kwargs["contents"]
                self.assertNotIn(cooking_rule, preview_prompt)
                self.assertNotIn(oil_rule, preview_prompt)
                self.provider.generate_content.reset_mock()
                self.provider.generate_content.return_value = SimpleNamespace(text=json.dumps(raw))
                with self.assertLogs("custom_cooking", level="WARNING") as captured:
                    self.assertEqual(self.post("recipes", selection)["status"], "error")
                self.assertEqual([entry.getMessage() for entry in captured.records], [
                    f"[Custom Cooking] validation attempt={attempt} stage=logic reason_code={reason}"
                    for attempt in range(1, 4)
                ])
                for attempt in self.provider.generate_content.call_args_list:
                    self.assertIn(cooking_rule, attempt.kwargs["contents"])
                    self.assertIn(oil_rule, attempt.kwargs["contents"])

        base = self.cook.post("/api/generate-recipe-text", headers=self.origin, json={
            "recipe": {"name": "Pork"}, "ingredients": self.input["ingredients"],
            "preferences": self.input["preferences"],
        })
        self.assertEqual(base.status_code, 200, base.text)
        self.assertEqual(base.json()["status"], "error")
        for attempt in self.provider.generate_content.call_args_list[-3:]:
            self.assertNotIn(cooking_rule, attempt.kwargs["contents"])
            self.assertNotIn(oil_rule, attempt.kwargs["contents"])
        self.assertEqual(self.counts(), (0, 0))

    def test_nutrition_targets_guide_options_and_reject_changes_after_preview(self):
        targets = {"calories": {"max": 500}, "protein_g": {"min": 20, "max": 25}}
        self.input["nutrition_targets"] = targets
        option = self.preview(proposal("หมูสับผัด", "Pork"))[0]
        prompt = self.provider.generate_content.call_args.kwargs["contents"]
        self.assertIn("พลังงาน (kcal) ไม่เกิน 500", prompt)
        self.assertIn("โปรตีน (กรัม) อย่างน้อย 20", prompt)
        self.assertIn("ไม่เกิน 25 ต่อ 1 เสิร์ฟ", prompt)
        altered = {**self.selection(option), "nutrition_targets": {"calories": {"max": 600}}}
        self.assertEqual(self.post("recipes", altered)["code"], "menu_selection_invalid")
        for route, body in (("menu-options", self.input), ("recipes", self.selection(option))):
            response = self.cook.post("/api/custom-cooking/" + route, headers=self.origin,
                                      json={**body, "protein_target_g_per_serving": 20})
            self.assertEqual(response.status_code, 422, response.text)
        self.provider.generate_content.assert_called_once()
        self.assertEqual(self.counts(), (0, 0))

    def test_nutrition_retry_preserves_selected_dish_and_saves_only_final_comparison(self):
        self.input["nutrition_targets"] = {"calories": {"max": 500}, "protein_g": {"min": 20, "max": 25}}

        def nutrition(calories, protein):
            return NutritionResult(
                nutrition={"basis": "per_serving", "calories": calories, "protein_g": protein, "carbs_g": 10, "fat_g": 10},
                partially_estimated=False, partially_estimated_reasons=[],
                target_nutrients={
                    "calories": {"actual": calories, "source": "reference"},
                    "protein_g": {"actual": protein, "source": "reference"},
                },
            )

        for matches, title in ((False, "Another Dish"), (True, "Pork")):
            with self.subTest(matches=matches):
                self.provider.generate_content.reset_mock(side_effect=True)
                option = self.preview(proposal("หมูสับผัด", "Pork"))[0]
                retry = {**SAFE, "recipe_name": title, "adjusted_ingredients": ["หมูสับ 90 กรัม", "น้ำมัน 1 ช้อนโต๊ะ"]}
                self.provider.generate_content.side_effect = [
                    provider_response(SAFE, ("milk",)), provider_response(retry, ("milk",)),
                ]
                with patch("main.compute_recipe_nutrition", side_effect=[nutrition(505, 19), nutrition(490, 23)]) as compute:
                    result = self.post("recipes", self.selection(option))
                self.assertEqual(result["status"], "success", result)
                self.assertEqual(result["data"]["recipe_name"], "Pork")
                self.assertEqual(result["data"]["adjusted_ingredients"], (retry if matches else SAFE)["adjusted_ingredients"])
                comparison = result["data"]["nutrition_target_results"]
                self.assertEqual(comparison["status"], "met" if matches else "outside")
                self.assertEqual(compute.call_count, 2 if matches else 1)
                self.assertEqual(compute.call_args.kwargs["target_keys"], ("calories", "protein_g"))
                attempts = self.provider.generate_content.call_args_list
                self.assertEqual(len(attempts), 3)
                self.assertIn("เป้าหมายโภชนาการ", attempts[1].kwargs["contents"])
                record = self.cook.get("/api/history").json()["data"][0]
                self.assertEqual(record["recipe_data"]["nutrition_target_results"], comparison)
        self.assertEqual(self.counts(), (2, 2))

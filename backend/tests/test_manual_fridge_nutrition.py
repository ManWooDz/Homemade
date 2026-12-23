from copy import deepcopy
from unittest.mock import AsyncMock, MagicMock, patch

from database.models import Base, CatalogIngredient, CatalogIngredientName, IngredientNutrition, IngredientNutritionAlias, UserIngredient
from test_fridge_barcode_nutrition import BARCODE, LABEL
from test_history_endpoints import GENERATED, HistoryEndpointTestCase


MANUAL = {
    "basis": {"kind": "serving", "quantity": 30, "unit": "g"},
    "calories": 120, "protein_g": 10, "carbs_g": 0, "fat_g": 8,
}


class ManualFridgeNutritionTests(HistoryEndpointTestCase):
    path = "/api/user-ingredients"

    def setUp(self):
        super().setUp()
        Base.metadata.create_all(self.engine, tables=[
            UserIngredient.__table__, IngredientNutrition.__table__, IngredientNutritionAlias.__table__,
            CatalogIngredient.__table__, CatalogIngredientName.__table__,
        ])
        self.alice = self.login("manual-label-alice@example.com")
        with self.session_local() as db:
            pork = IngredientNutrition(
                ingredient_name="minced pork", source="INMU", source_ref="test-manual-pork",
                unit_basis="100g", calories=80, protein_g=8, carbs_g=2, fat_g=4,
            )
            db.add(pork)
            db.flush()
            db.add(IngredientNutritionAlias(alias="หมูสับ", ingredient_nutrition_id=pork.id))
            catalog = CatalogIngredient(name="หมูสับ", category="Meat & poultry", status="active", nutrition_id=pork.id, units=[])
            db.add(catalog)
            db.flush()
            self.catalog_id = catalog.id
            db.commit()

    def create_item(self, label=MANUAL, *, barcode=False, **extra):
        fields = {"name": "หมูสับ", "manual_nutrition": label, **extra}
        if barcode:
            fields["barcode_code"] = BARCODE
        with patch("main.load_barcode_binding", return_value=deepcopy(LABEL)) as provider:
            response = self.alice.post(self.path, headers=self.origin, json=fields)
        self.assertEqual(response.status_code, 200, response.text)
        if not barcode:
            provider.assert_not_called()
        return response.json()["data"]

    def update(self, row, *, client=None, **fields):
        if "expected_manual_nutrition_revision" in fields:
            fields.setdefault("expected_manual_nutrition_identity", row["manual_nutrition_identity"])
        return (client or self.alice).put(f'{self.path}/{row["id"]}', headers=self.origin, json={
            "name": row["name"], "category": "Other", "expiry_date": None, "quantity_amount": None,
            "quantity_unit": None, **fields,
        })

    def generate(self, row, amount="15 กรัม"):
        recipe = deepcopy(GENERATED)
        recipe["adjusted_ingredients"][0] = f"หมูสับ {amount}"
        estimator = MagicMock()
        estimator.estimate.return_value = []
        with patch("main.call_agentic_llm", return_value=recipe) as call, \
                patch("main.NutritionLLMEstimator", return_value=estimator), \
                patch("main.get_personalization_for_request", new=AsyncMock(return_value=None)), \
                patch("main.SessionLocal", self.session_local):
            result = self.alice.post("/api/generate-recipe-text", headers=self.origin, json={
                "recipe": {"name": "Custom Recipe from Fridge"},
                "ingredients": [{
                    "name": row["name"], "fridge_ingredient_id": row["id"],
                    "fridge_binding_revision": row.get("nutrition_binding_revision"),
                }, {"name": "holy basil leaves"}],
                "preferences": {"allergy": "", "taste": "", "equipment": "", "extra": ""},
            })
        self.assertEqual(result.status_code, 200, result.text)
        return result.json(), call

    def test_partial_label_uses_null_for_missing_and_preserves_zero_and_old_display(self):
        response = self.alice.post(self.path, headers=self.origin, json={
            "name": "หมูสับ", "expiry_date": "2026-12-20",
            "nutrition_data": {"basis": "per_100g_or_ml", "calories": 999},
            "manual_nutrition": {"basis": {"kind": "100ml"}, "carbs_g": 0},
        })
        self.assertEqual(response.status_code, 200, response.text)
        row = response.json()["data"]
        label = row["manual_nutrition"]
        self.assertEqual(label["basis"], {"kind": "100ml"})
        self.assertTrue(label["active"])
        self.assertEqual(label["carbs_g"], 0)
        self.assertIsNone(label["protein_g"])
        self.assertNotIn("_manual_label", row["nutrition_data"])
        stocked = self.update(row, expiry_date="2026-12-21", quantity_amount=5, quantity_unit="กรัม")
        self.assertEqual(stocked.json()["data"]["manual_nutrition"], label)
        self.assertEqual(stocked.json()["data"]["nutrition_binding_revision"], row["nutrition_binding_revision"])
        other = self.login("manual-label-bob@example.com")
        self.assertEqual(other.get(self.path).json()["data"], [])
        self.assertEqual(self.update(row, client=other, manual_nutrition=None,
                         expected_manual_nutrition_revision=label["revision"]).status_code, 404)

    def test_edit_version_is_checked_and_rename_requires_confirmation(self):
        row = self.create_item()
        original = row["manual_nutrition"]
        self.assertEqual(self.update(row, manual_nutrition={**MANUAL, "protein_g": 12}).status_code, 422)
        renamed = self.update(row, name="minced pork").json()["data"]
        self.assertFalse(renamed["manual_nutrition"]["active"])
        self.assertNotEqual(renamed["nutrition_binding_revision"], row["nutrition_binding_revision"])
        stale = self.update(renamed, manual_nutrition=None, expected_manual_nutrition_revision=original["revision"])
        self.assertEqual(stale.status_code, 409, stale.text)
        self.assertEqual(stale.json()["detail"]["code"], "manual_nutrition_changed")
        verified = self.update(renamed, manual_nutrition=MANUAL,
                               expected_manual_nutrition_revision=renamed["manual_nutrition"]["revision"]).json()["data"]
        self.assertTrue(verified["manual_nutrition"]["active"])
        cleared = self.update(verified, manual_nutrition=None,
                              expected_manual_nutrition_revision=verified["manual_nutrition"]["revision"]).json()["data"]
        self.assertIsNone(cleared.get("manual_nutrition"))

    def test_first_label_edit_cannot_attach_to_product_from_another_device(self):
        old = self.create_item(None, barcode=True)
        barcode = "8858998581023"
        with patch("main.load_barcode_binding", return_value={**LABEL, "barcode": barcode}):
            updated = self.alice.put(f'{self.path}/{old["id"]}', headers=self.origin,
                                     json={"barcode_code": barcode}).json()["data"]
        self.assertEqual(updated["name"], old["name"])
        self.assertNotEqual(updated["manual_nutrition_identity"], old["manual_nutrition_identity"])
        stale = self.update(old, manual_nutrition=MANUAL, expected_manual_nutrition_revision=None)
        self.assertEqual(stale.status_code, 409, stale.text)
        self.assertEqual(stale.json()["detail"]["code"], "manual_nutrition_changed")
        self.assertIsNone(self.alice.get(self.path).json()["data"][0].get("manual_nutrition"))
        confirmed = self.update(updated, manual_nutrition=MANUAL, expected_manual_nutrition_revision=None)
        self.assertEqual(confirmed.status_code, 200, confirmed.text)

    def test_invalid_inputs_do_not_save_anything(self):
        for bad in (
            {"basis": {"kind": "100g"}},
            {**MANUAL, "calories": True},
            {**MANUAL, "protein_g": "10"},
            {**MANUAL, "fat_g": -1},
            {**MANUAL, "carbs_g": 100001},
            {**MANUAL, "active": True},
            {**MANUAL, "basis": {"kind": "100ml", "quantity": 3}},
            {**MANUAL, "basis": {"kind": "serving", "quantity": 0, "unit": "g"}},
            {**MANUAL, "basis": {"kind": "serving", "quantity": 30, "unit": "piece"}},
        ):
            with self.subTest(label=bad):
                self.assertEqual(self.alice.post(self.path, headers=self.origin, json={
                    "name": "หมูสับ", "manual_nutrition": bad,
                }).status_code, 422)
        self.assertEqual(self.alice.get(self.path).json()["data"], [])

    def test_selected_item_contributes_and_history_retains_old_label(self):
        self.create_item({**MANUAL, "calories": 240})
        chosen = self.create_item(barcode=True)
        result, provider = self.generate(chosen)
        self.assertEqual(result["status"], "success", result)
        provider.assert_called_once()
        evidence = result["data"]["nutrition_ingredient_evidence"][0]
        self.assertEqual(evidence["source"], "manual_product_label")
        self.assertEqual(evidence["label_source"], "manual_entry")
        self.assertEqual(evidence["basis"], {"kind": "serving", "quantity": 30, "unit": "g"})
        self.assertEqual(evidence["contribution"]["calories"], 60)
        self.assertEqual(result["data"]["computed_nutrition"]["calories"], 30)
        self.assertTrue(result["data"]["nutrition_partially_estimated"])
        updated = self.update(chosen, manual_nutrition={**MANUAL, "calories": 180},
                              expected_manual_nutrition_revision=chosen["manual_nutrition"]["revision"]).json()["data"]
        self.assertEqual(chosen["barcode_product"], updated["barcode_product"])
        self.assertNotEqual(chosen["nutrition_binding_revision"], updated["nutrition_binding_revision"])
        stale, provider = self.generate(chosen)
        self.assertEqual(stale["code"], "fridge_selection_stale")
        provider.assert_not_called()
        new, _ = self.generate(updated)
        self.assertEqual(new["data"]["nutrition_ingredient_evidence"][0]["contribution"]["calories"], 90)
        history = self.alice.get("/api/history").json()["data"]
        past = next(item for item in history if item["id"] == result["data"]["history_id"])
        self.assertEqual(past["recipe_data"]["nutrition_ingredient_evidence"][0], evidence)

    def test_fallback_uses_one_compatible_source_and_relink_preserves_label(self):
        incomplete = self.create_item({**MANUAL, "calories": 900, "carbs_g": None}, barcode=True)
        result, _ = self.generate(incomplete)
        trace = result["data"]["nutrition_ingredient_evidence"][0]
        self.assertEqual(trace["source"], "product_label")
        self.assertEqual(trace["contribution"]["calories"], 18)
        self.assertEqual(trace["manual_label_reason"], "manual_label_incomplete")
        by_volume = self.create_item({**MANUAL, "basis": {"kind": "100ml"}})
        missing, _ = self.generate(by_volume)
        self.assertEqual(missing["data"]["nutrition_ingredient_evidence"][0]["reason"], "manual_label_unit_mismatch")
        volume, _ = self.generate(by_volume, "25 มล.")
        self.assertEqual(volume["data"]["nutrition_ingredient_evidence"][0]["contribution"]["calories"], 30)
        counted, _ = self.generate(by_volume, "1 ชิ้น")
        self.assertEqual(counted["data"]["nutrition_ingredient_evidence"][0]["reason"], "manual_label_quantity_unresolved")
        different = "8858998581023"
        with patch("main.load_barcode_binding", return_value={**LABEL, "barcode": different}):
            relinked = self.alice.put(f'{self.path}/{incomplete["id"]}', headers=self.origin,
                                      json={"barcode_code": different}).json()["data"]
        self.assertFalse(relinked["manual_nutrition"]["active"])
        self.assertEqual(relinked["manual_nutrition"]["calories"], 900)
        self.assertNotEqual(relinked["nutrition_binding_revision"], incomplete["nutrition_binding_revision"])

    def test_explicit_source_switch_preserves_label_and_rejects_stale_requests(self):
        options = self.alice.get(f"/api/ingredient-catalog?id={self.catalog_id}").json()["data"]
        self.assertEqual(options[0]["nutrition"]["basis"], "100g")
        self.assertEqual(options[0]["nutrition"]["calories"], 80)
        self.assertNotIn("id", options[0]["nutrition"])

        initial = self.create_item(barcode=True, catalog_ingredient_id=self.catalog_id, nutrition_source="catalog")
        first, _ = self.generate(initial)
        self.assertEqual(first["data"]["nutrition_ingredient_evidence"][0]["source"], "INMU")
        self.assertTrue(first["data"]["nutrition_uses_selected_sources"])

        switched = self.update(initial, nutrition_source="manual", expected_nutrition_source_version=initial["nutrition_source_version"])
        self.assertEqual(switched.status_code, 200, switched.text)
        manual = switched.json()["data"]
        self.assertEqual(manual["manual_nutrition"], initial["manual_nutrition"])
        self.assertEqual(manual["barcode_product"], initial["barcode_product"])
        stale_edit = self.update(initial, nutrition_source="catalog", expected_nutrition_source_version=initial["nutrition_source_version"])
        self.assertEqual(stale_edit.json()["detail"]["code"], "nutrition_source_changed")
        stale_generation, provider = self.generate(initial)
        self.assertEqual(stale_generation["code"], "fridge_selection_stale")
        provider.assert_not_called()

        second, _ = self.generate(manual)
        self.assertEqual(second["data"]["nutrition_ingredient_evidence"][0]["source"], "manual_product_label")
        mismatch, _ = self.generate(manual, "25 มล.")
        self.assertEqual(mismatch["data"]["nutrition_ingredient_evidence"][0]["reason"], "manual_label_unit_mismatch")
        self.assertIsNone(mismatch["data"]["nutrition"]["calories"])
        history = self.alice.get("/api/history").json()["data"]
        saved = next(item for item in history if item["id"] == first["data"]["history_id"])
        self.assertEqual(saved["recipe_data"]["nutrition_ingredient_evidence"][0]["source"], "INMU")

    def test_explicit_catalog_does_not_replace_missing_reference_with_barcode_or_manual(self):
        with self.session_local() as db:
            db.get(CatalogIngredient, self.catalog_id).nutrition_id = None
            db.commit()
        chosen = self.create_item(barcode=True, catalog_ingredient_id=self.catalog_id, nutrition_source="catalog")
        result, _ = self.generate(chosen)
        trace = result["data"]["nutrition_ingredient_evidence"][0]
        self.assertEqual(trace["reason"], "selected_catalog_unavailable")
        self.assertIsNone(result["data"]["nutrition"]["calories"])

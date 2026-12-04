import test from "node:test";
import assert from "node:assert/strict";
import * as manualNutrition from "../src/utils/manualNutrition.js";

const { manualNutritionDraft, parseManualNutrition } = manualNutrition;

test("an empty optional label is omitted, while a printed zero and blanks stay distinct", () => {
    const draft = manualNutritionDraft(null);
    assert.deepEqual(parseManualNutrition(draft), { value: undefined });
    assert.deepEqual(parseManualNutrition({ ...draft, kind: "100ml", calories: "0", fat_g: " 2.5 " }), {
        value: { basis: { kind: "100ml" }, calories: 0, protein_g: null, carbs_g: null, fat_g: 2.5 },
    });
});

test("a saved serving label round trips without sending its server-assigned state", () => {
    const label = {
        basis: { kind: "serving", quantity: 30, unit: "g" },
        calories: 120, protein_g: 0, carbs_g: null, fat_g: 1,
        revision: "private", active: false,
    };
    const { revision: _revision, active: _active, ...value } = label;
    assert.deepEqual(parseManualNutrition(manualNutritionDraft(label)), { value });
});

test("each nutrient accepts finite numbers between zero and 100000", () => {
    const draft = manualNutritionDraft(null);
    for (const invalid of ["-1", "100001", "Infinity", "NaN", "0x2", "1,000", "2 g"]) {
        assert.deepEqual(parseManualNutrition({ ...draft, carbs_g: invalid }), { error: "nutrientRange" });
    }
    const result = parseManualNutrition({ ...draft, protein_g: "100000", fat_g: ".25" });
    assert.equal(result.value?.protein_g, 100000);
    assert.equal(result.value?.fat_g, 0.25);
});

test("a serving label needs a measured gram or milliliter serving within the supported range", () => {
    const draft = { ...manualNutritionDraft(null), kind: "serving", calories: "0", servingUnit: "ml" };
    for (const servingQuantity of ["", "0", "0.0009", "100001", "0x100"]) {
        assert.deepEqual(parseManualNutrition({ ...draft, servingQuantity }), { error: "servingRange" });
    }
    const result = parseManualNutrition({ ...draft, servingQuantity: "0.001" });
    assert.deepEqual(result.value?.basis, { kind: "serving", quantity: 0.001, unit: "ml" });
    assert.deepEqual(parseManualNutrition({ ...draft, servingQuantity: "100000", servingUnit: "cup" }), { error: "servingRange" });
});

test("touching or reformatting a saved value does not change the label", () => {
    const saved = {
        basis: { kind: "100g" },
        calories: 120, protein_g: 0, carbs_g: null, fat_g: 1,
        revision: "private", active: true,
    };
    const draft = manualNutritionDraft(saved);
    assert.equal(manualNutrition.sameManualNutrition(parseManualNutrition({ ...draft, calories: "120.0" }).value, saved), true);
    assert.equal(manualNutrition.sameManualNutrition(parseManualNutrition({ ...draft, calories: "121" }).value, saved), false);
    assert.equal(manualNutrition.sameManualNutrition(parseManualNutrition({ ...draft, kind: "100ml" }).value, saved), false);
});

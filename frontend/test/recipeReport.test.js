import assert from "node:assert/strict";
import test from "node:test";
import { makeRecipeReportAttempt, recipeReportSnapshot } from "../src/utils/recipeReport.js";

test("base snapshots retain displayed ingredient amounts, notes and locale", () => {
    const snapshot = recipeReportSnapshot({
        name: "Fried Egg", servings: 2,
        ingredients: [{ name: "Salt", note: "ตามชอบ" }, { name: "Oil", amount: 2, unit: "ช้อนชา" }],
        instructions: ["Stir"], nutrition: { basis: "per_serving", calories: 0, protein_g: null, sodium_mg: 31 },
    }, {
        text: value => ({ "Fried Egg": "ไข่ทอด", Stir: "คนให้เข้ากัน" })[value] ?? value,
        ingredient: value => ({ Salt: "เกลือ", Oil: "น้ำมัน" })[value] ?? value,
    });
    assert.deepEqual(snapshot, {
        name: "ไข่ทอด", servings: 2,
        ingredients: ["เกลือ ตามชอบ", "น้ำมัน 2 ช้อนชา"],
        instructions: ["คนให้เข้ากัน"],
        nutrition: { basis: "per_serving", calories: 0, protein_g: null, sodium_mg: 31 },
    });
});

test("generated snapshots only send displayed recipe data within report limits", () => {
    const snapshot = recipeReportSnapshot({
        recipe_name: "🥚".repeat(301), servings: -2,
        adjusted_ingredients: [" Salt ", {}, ...Array(160).fill("garlic")], ingredients: ["not displayed"],
        instructions: ["ก".repeat(1001), ""],
        safety_warning: "Use the fixture warning exactly.",
        nutrition: { calories: Infinity, carbs_g: -2, fat_g: 4, ignored_field: "private" },
        fridge_ingredients: ["private"], feedback: "private",
    });
    assert.equal([...snapshot.name].length, 300);
    assert.equal(snapshot.servings, null);
    assert.equal(snapshot.ingredients[0], "Salt");
    assert.equal(snapshot.ingredients.length, 150);
    assert.deepEqual(snapshot.instructions, ["ก".repeat(1000)]);
    assert.deepEqual(snapshot.nutrition, { fat_g: 4 });
    assert.equal(snapshot.safety_warning, "Use the fixture warning exactly.");
    assert.equal(Object.hasOwn(snapshot, "fridge_ingredients"), false);
});

test("retries for the same payload keep the exact request ID and body", () => {
    const payload = { source: "base_recipe", source_id: 9, source_revision: 2, description: "Wrong amount" };
    const first = makeRecipeReportAttempt(payload);
    assert.match(JSON.parse(first.body).client_report_id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal(makeRecipeReportAttempt({ ...payload }, first), first);
    const revised = makeRecipeReportAttempt({ ...payload, description: "Corrected report" }, first);
    assert.notEqual(JSON.parse(revised.body).client_report_id, JSON.parse(first.body).client_report_id);
});

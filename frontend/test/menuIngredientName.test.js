import test from "node:test";
import assert from "node:assert/strict";
import { menuIngredientName } from "../src/utils/menuIngredientName.js";
import { recipeSelection, toPresenceIngredients } from "../src/utils/ingredientPayload.js";
import approved from "../../catalog/approved-2026-12-12.json" with { type: "json" };
import reviewed from "../src/constants/baseMenuIngredients.json" with { type: "json" };

const basil = { name: "Stir-Fried Basil with pork", revision: 1 };
const ramen = { name: "Chashu Ramen", revision: 1 };
test("linked menus keep broad names only for their matching catalog choice", () => {
    const row = { name: "น้ำตาลทราย", catalog_name: "น้ำตาลทราย", catalog_ingredient_id: 1 };
    assert.equal(menuIngredientName({ ...basil, revision: 2 }, row), "น้ำตาล (น้ำตาลทราย)");
    assert.equal(menuIngredientName({ ...basil, revision: 2 }, row, "en"), "sugar (granulated sugar)");
    assert.equal(menuIngredientName({ ...basil, revision: 3 }, row), "น้ำตาลทราย");
    assert.equal(menuIngredientName({ ...ramen, revision: 2 }, row), "น้ำตาลทราย");
});

test("all 67 linked names have English labels and retain Thai allergen descriptions", () => {
    const menus = structuredClone(approved.menus);
    menus["Chashu Ramen"]["soy sauce"] = "โชยุ (ถั่วเหลืองและข้าวสาลี)";
    menus["Padthai with shrimps"]["rice noodles"] = "เส้นจันท์แห้ง";
    menus["Padthai with shrimps"]["tamarind paste"] = "ซอสมะขามเปียกเข้มข้น คนอร์ (มีแป้งสาลี)";
    let count = 0;
    for (const [title, choices] of Object.entries(menus)) {
        for (const name of Object.values(choices)) {
            const recipe = { name: title, revision: 2 };
            const row = { name, catalog_name: name, catalog_ingredient_id: ++count };
            assert.ok(menuIngredientName(recipe, row).includes(name));
            assert.doesNotMatch(menuIngredientName(recipe, row, "en"), /[ก-๙]/);
        }
    }
    assert.equal(count, 67);
});

test("display choices match the approved ingredient identities in all nine menus", () => {
    assert.deepEqual(Object.keys(reviewed).sort(), Object.keys(approved.menus).sort());
    for (const [menu, choices] of Object.entries(reviewed)) {
        for (const [name, [thai, english]] of Object.entries(choices)) {
            assert.equal(approved.menus[menu][name], thai);
            assert.ok(approved.items[thai].aliases.includes(english));
            assert.ok(menuIngredientName({name: menu, revision: 1}, {name}).includes(thai));
        }
    }
});

test("reviewed choices belong to one recipe and one unlinked revision", () => {
    assert.equal(menuIngredientName(basil, { name: "sugar" }), "น้ำตาล (น้ำตาลทราย)");
    assert.equal(menuIngredientName(basil, { name: "sugar" }, "en"), "sugar (granulated sugar)");
    assert.equal(menuIngredientName(basil, { name: "soy sauce" }), "ซีอิ๊ว (ซีอิ๊วขาว)");
    assert.equal(menuIngredientName(ramen, { name: "soy sauce" }), "ซีอิ๊ว (โชยุ)");
    assert.equal(menuIngredientName({ ...basil, revision: 2 }, { name: "sugar" }), "น้ำตาล (sugar)");
    assert.equal(menuIngredientName(ramen, { name: "sugar" }), "น้ำตาล (sugar)");
    assert.equal(menuIngredientName(basil, { name: "sugar", fridge_ingredient_id: 8 }), "น้ำตาล (sugar)");
    assert.equal(menuIngredientName({ name: "Padthai with shrimps", revision: 1 }, { name: "chives" }), "ใบกุยช่าย");
});

test("catalog choices override defaults without changing selection or request data", () => {
    const row = Object.freeze({ id: 1, name: "sugar", catalog_ingredient_id: 2, catalog_name: "น้ำตาลอ้อย" });
    assert.equal(menuIngredientName(basil, row), "น้ำตาล (น้ำตาลอ้อย)");
    assert.equal(menuIngredientName(basil, { ...row, name: "น้ำตาลอ้อย" }), "น้ำตาลอ้อย");
    assert.equal(menuIngredientName(basil, { ...row, name: "น้ำตาลทราย", catalog_name: "น้ำตาลทราย" }, "en"), "granulated sugar");
    assert.deepEqual(toPresenceIngredients(recipeSelection([row], [], {})), [{ id: 1, name: "sugar" }]);
});

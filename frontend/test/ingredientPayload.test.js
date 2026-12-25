import test from "node:test";
import assert from "node:assert/strict";

import {
  toPresenceIngredients,
  toUserIngredientCreate,
} from "../src/utils/ingredientPayload.js";
import * as ingredientPayload from "../src/utils/ingredientPayload.js";

test("a deliberate fridge selection replaces a matching catalog or fridge source and keeps the displayed binding revision", () => {
  const catalog = [{ id: 7, name: "นมจืด" }, { id: 8, name: "ไข่" }];
  const milkA = { id: 7, name: " นมจืด ", barcode_product: { revision: "milk-a", name: "Milk A" } };
  const milkB = { id: 9, name: "นมจืด", barcode_product: { revision: "milk-b", name: "Milk B" } };
  const selected = ingredientPayload.selectFridgeIngredient(catalog, milkA);
  assert.deepEqual(toPresenceIngredients(selected), [
    { name: "นมจืด", fridge_ingredient_id: 7, fridge_binding_revision: "milk-a" },
    { id: 8, name: "ไข่" },
  ]);
  assert.deepEqual(toPresenceIngredients(ingredientPayload.selectFridgeIngredient(selected, milkB)), [
    { name: "นมจืด", fridge_ingredient_id: 9, fridge_binding_revision: "milk-b" },
    { id: 8, name: "ไข่" },
  ]);
  assert.deepEqual(toPresenceIngredients(ingredientPayload.selectFridgeIngredient([], { id: 2, name: "ไข่" })), [
    { name: "ไข่", fridge_ingredient_id: 2, fridge_binding_revision: null },
  ]);
  assert.deepEqual(toPresenceIngredients(ingredientPayload.selectFridgeIngredient([
    { id: 14, name: "minced pork" },
  ], { id: 42, name: "หมูสับ" })), [
    { name: "หมูสับ", fridge_ingredient_id: 42, fridge_binding_revision: null },
  ]);
});

test("a confirmed barcode is sent as a string including its leading zero", () => {
  const input = { name: "milk", barcodeCode: "01234567" };
  assert.equal(toUserIngredientCreate(input).barcode_code, "01234567");
  assert.equal(Object.hasOwn(toUserIngredientCreate({ ...input, barcodeCode: null }), "barcode_code"), false);
});

test("recipe selection sends the current label revision and refreshes when the binding changes", () => {
  const item = {
    id: 11,
    name: "Milk",
    barcode_product: { revision: "barcode-revision" },
    nutrition_binding_revision: "manual-and-barcode-revision",
  };
  const selected = ingredientPayload.selectFridgeIngredient([], item);
  const fromBaseMenu = ingredientPayload.recipeSelection(
    [{ id: 1, name: "Milk", catalog_ingredient_id: 8 }],
    [],
    { 8: item },
  );
  const expected = [{ name: "Milk", fridge_ingredient_id: 11, fridge_binding_revision: "manual-and-barcode-revision" }];
  assert.deepEqual(toPresenceIngredients(selected), expected);
  assert.deepEqual(toPresenceIngredients(fromBaseMenu), expected);
  assert.deepEqual(toPresenceIngredients(ingredientPayload.selectFridgeIngredient([], {
    ...item, barcode_product: null,
  })), expected);
  assert.equal(ingredientPayload.isSelectedFridgeIngredient(selected, item), true);
  assert.equal(ingredientPayload.isSelectedFridgeIngredient(selected, {
    ...item, nutrition_binding_revision: "changed",
  }), false);
  const barcodeOnly = { ...item, nutrition_binding_revision: null };
  assert.equal(ingredientPayload.isSelectedFridgeIngredient(selected, barcodeOnly), false);
  const refreshed = ingredientPayload.selectFridgeIngredient(selected, barcodeOnly);
  assert.deepEqual(toPresenceIngredients(refreshed), [
    { name: "Milk", fridge_ingredient_id: 11, fridge_binding_revision: "barcode-revision" },
  ]);
  assert.equal(ingredientPayload.isSelectedFridgeIngredient(refreshed, barcodeOnly), true);
});

test("catalog matching requires a reviewed recipe row and prefers the fridge record's explicit link", () => {
  const reviewed = { catalog_ingredient_id: 3, catalog_names: ["ซีอิ๊วขาว", "Soy sauce"] };
  const stocks = [
    { id: 1, name: "ซีอิ๊วขาว สูตรหวาน" },
    { id: 2, name: "ＳＯＹ　 SAUCE " },
    { id: 3, name: "ซีอิ๊วขาว", catalog_ingredient_id: 9 },
    { id: 4, name: "ขวด A", catalog_ingredient_id: 3 },
  ];
  assert.deepEqual(stocks.filter(item => ingredientPayload.matchesCatalogStock(reviewed, item)).map(item => item.id), [2, 4]);
  assert.equal(ingredientPayload.matchesCatalogStock({ ...reviewed, catalog_ingredient_id: null }, stocks[1]), false);
});

test("a reviewed ingredient keeps its base source until a product is deliberately selected", () => {
  const rows = [
    { id: 1, name: "Milk", catalog_ingredient_id: 8 },
    { id: 2, name: "Milk", catalog_ingredient_id: 8 },
    { id: 3, name: "Egg" },
  ];
  assert.deepEqual(toPresenceIngredients(ingredientPayload.recipeSelection(rows, [], {})), [
    { id: 1, name: "Milk" }, { id: 3, name: "Egg" },
  ]);
  const selected = { id: 11, name: "Milk A", barcode_product: { revision: "old" } };
  assert.deepEqual(toPresenceIngredients(ingredientPayload.recipeSelection(rows, [1], { 8: selected })), [
    { name: "Milk A", fridge_ingredient_id: 11, fridge_binding_revision: "old" }, { id: 3, name: "Egg" },
  ]);
});

test("adding or clearing a catalog link preserves backward-compatible omitted fields", () => {
  assert.equal(Object.hasOwn(toUserIngredientCreate({ name: "Egg" }), "catalog_ingredient_id"), false);
  assert.equal(toUserIngredientCreate({ name: "Egg", catalogIngredientId: 5 }).catalog_ingredient_id, 5);
  assert.equal(toUserIngredientCreate({ name: "Egg", catalogIngredientId: null }).catalog_ingredient_id, null);
});

test("fridge expiry can be date-only, timed to the minute, or cleared without an orphan time", () => {
  const input = { name: "Milk", expiryDate: "2026-12-01" };
  assert.equal(Object.hasOwn(toUserIngredientCreate(input), "expiry_time"), false);
  assert.equal(toUserIngredientCreate({ ...input, expiryTime: "" }).expiry_time, null);
  for (const expiryTime of ["00:00", "13:45", "23:59"]) {
    const payload = toUserIngredientCreate({ ...input, expiryTime, barcodeCode: "01234567" });
    assert.equal(payload.expiry_date, input.expiryDate);
    assert.equal(payload.expiry_time, expiryTime);
    assert.equal(payload.barcode_code, "01234567");
    assert.deepEqual(toPresenceIngredients([payload]), [{ name: "Milk" }]);
  }
  const cleared = toUserIngredientCreate({ ...input, expiryDate: "", expiryTime: "13:45" });
  assert.equal(cleared.expiry_date, null);
  assert.equal(cleared.expiry_time, null);
});

test("generation payload keeps identity and removes stock metadata", () => {
  const result = toPresenceIngredients([
    {
      id: 7,
      name: "  minced pork  ",
      category: "Meat & Poultry",
      quantity: "250 grams (กรัม)",
      image: "pork.png",
      selected: true,
    },
  ]);

  assert.deepEqual(result, [{ id: 7, name: "minced pork" }]);
  assert.equal("quantity" in result[0], false);
  assert.equal("image" in result[0], false);
});

test("generation payload accepts legacy string ingredients", () => {
  assert.deepEqual(toPresenceIngredients([" egg "]), [{ name: "egg" }]);
});

test("empty ingredient names are rejected", () => {
  assert.throws(() => toPresenceIngredients([{ id: 1, name: " " }]), {
    name: "TypeError",
    message: "Ingredient name is required",
  });
});

test("fridge create payload supports optional structured stock quantity", () => {
  const input = {
    name: "  egg ",
    category: "Other",
    image: "egg.png",
    quantity: "12 pieces",
  };
  const withoutQuantity = {
    name: "egg",
    category: "Other",
    image: "egg.png",
    expiry_date: null,
    nutrition_data: null,
    quantity_amount: null,
    quantity_unit: null,
  };
  assert.deepEqual(toUserIngredientCreate(input), withoutQuantity);
  assert.deepEqual(toUserIngredientCreate({ ...input, quantityAmount: " ", quantityUnit: "ฟอง" }), withoutQuantity);
  const withQuantity = toUserIngredientCreate({ ...input, quantityAmount: " 12 ", quantityUnit: "ฟอง" });
  assert.deepEqual(withQuantity, { ...withoutQuantity, quantity_amount: 12, quantity_unit: "ฟอง" });
  assert.deepEqual(toPresenceIngredients([{ id: 1, ...withQuantity }]), [{ id: 1, name: "egg" }]);
});

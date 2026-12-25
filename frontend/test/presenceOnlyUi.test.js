import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const userIngredients = readFileSync(
    new URL("../src/pages/UserIngredients.jsx", import.meta.url),
    "utf8",
);

test("My Fridge does not display a quantity label", () => {
    assert.doesNotMatch(userIngredients, /Qty:|ing\.quantity/);
});

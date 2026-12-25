import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(
  new URL("../src/pages/CookingPage.jsx", import.meta.url),
  "utf8",
);

test("Cooking Page makes no shortage or purchase claim", () => {
  assert.doesNotMatch(source, /วัตถุดิบไม่พอ|ต้องซื้อเพิ่ม/);
});

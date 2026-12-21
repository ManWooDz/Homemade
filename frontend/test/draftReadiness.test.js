import test from "node:test";
import assert from "node:assert/strict";
import { draftRowIssues, draftTarget, filterDrafts } from "../src/pages/draftReadiness.js";

const draft = {
    id: 96, name: "ผัดคะน้า", state: "blocked", fields: ["servings", "servings_evidence"],
    rows: { catalog_ingredient_unavailable: [1], imported_ingredient_needs_review: [2, 7] },
    counts: { notes: 1 },
};
const ready = { id: 10, name: "Soup", fields: [], rows: {}, state: "ready", counts: { notes: 0 } };

test("readiness sorts by numeric draft ID and combines search with issue filters", () => {
    const entries = [draft, ready];
    assert.deepEqual(filterDrafts(entries, "", ""), [ready, draft]);
    assert.deepEqual(filterDrafts(entries, "96", "servings"), [draft]);
    assert.deepEqual(filterDrafts(entries, "คะน้า", "catalog_ingredient_unavailable"), [draft]);
    assert.deepEqual(filterDrafts(entries, "sOUp ", "ready"), [ready]);
    assert.deepEqual(filterDrafts(entries, "Soup", "quantity"), []);
    assert.deepEqual(entries, [draft, ready]);
});

test("opening a filtered draft targets its matching field or one-based position", () => {
    assert.equal(draftTarget(draft, "servings"), "servings");
    assert.equal(draftTarget(draft, "quantity"), "row-2");
    assert.equal(draftTarget(draft, "imported_ingredient_needs_review"), "row-2");
    assert.equal(draftTarget(draft, ""), "row-1");
    assert.equal(draftTarget(ready, ""), "summary");
});

test("import marker is a blocker only at the beginning, even with a measured quantity", () => {
    const row = { catalog_ingredient_id: 1, note: " ข้อความต้นทาง: คะน้า 2 ต้น", amount: 45, unit: "g" };
    assert.deepEqual(draftRowIssues(row, 0), ["imported_ingredient_needs_review"]);
    assert.deepEqual(draftRowIssues({ ...row, note: "ชั่งหลังตัดแต่ง\n" + row.note }, 0), []);
    assert.deepEqual(draftRowIssues({ catalog_ingredient_id: 2, note: "ตามชอบ" }, 0), []);
    assert.deepEqual(draftRowIssues({ ...row, note: "", amount: "" }, 0), ["missing_quantity", "unit_without_amount"]);
});

test("saved check retains server-specific units and blocked entries", () => {
    assert.deepEqual(draftRowIssues({}, 0, draft), ["catalog_ingredient_unavailable"]);
    assert.deepEqual(draftRowIssues({}, 1, draft), ["imported_ingredient_needs_review"]);
    assert.deepEqual(draftRowIssues({}, 2, draft), []);
    assert.deepEqual(draftRowIssues({}, 0, { rows: { unsupported_ingredient_unit: [1] } }), ["unsupported_ingredient_unit"]);
});

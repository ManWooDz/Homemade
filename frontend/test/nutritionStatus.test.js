import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const require = createRequire(import.meta.url);
const result = await build({
    stdin: { contents: 'export { default as RecipeNutrition } from "./src/components/RecipeNutrition.jsx"; export { default as RecipeContent } from "./src/components/RecipeContent.jsx"; export { default as RecipeDetail } from "./src/pages/RecipeDetail.jsx"; export { default as MacroTargetDialog } from "./src/components/MacroTargetDialog.jsx"; export { setLocale } from "./src/context/LocaleContext";', resolveDir: fileURLToPath(new URL("../", import.meta.url)), loader: "jsx" },
    bundle: true, write: false, platform: "node", format: "cjs", packages: "external", jsx: "automatic", loader: { ".png": "dataurl" },
    plugins: [{ name: "test-locale", setup(build) {
        build.onResolve({ filter: /\/context\/LocaleContext$/ }, () => ({ path: "locale", namespace: "test" }));
        build.onLoad({ filter: /.*/, namespace: "test" }, () => ({ contents: 'import { translate } from "./translations.js"; let locale = "th"; export function setLocale(value) { locale = value; } export function useLocale() { return { locale, t: (text, values) => translate(text, locale, values) }; }', resolveDir: fileURLToPath(new URL("../src/utils/", import.meta.url)) }));
    } }],
});
const module = { exports: {} };
new Function("require", "module", "exports", result.outputFiles[0].text)(require, module, module.exports);
const { RecipeNutrition, RecipeContent, RecipeDetail, MacroTargetDialog, setLocale } = module.exports;
const macros = { basis: "per_serving", calories: 400, carbs_g: 50, protein_g: 20, fat_g: 0 };
const render = recipe => renderToStaticMarkup(createElement(RecipeNutrition, { recipe }));

test("protein target compares the saved engine result and hides incomplete subtotals", () => {
    setLocale("en");
    const target = { target_g_per_serving: 25, computed_g_per_serving: 26.7,
        difference_g_per_serving: 1.7, status: "estimated" };
    const html = render({ nutrition: macros, protein_target_result: target });
    assert.match(html, /Protein target per serving: 25 g/);
    assert.match(html, /Estimated protein: 26\.7 g/);
    assert.match(html, /1\.7 g above target/);
    const unknown = render({ nutrition: macros, protein_target_result: { ...target, status: "insufficient_data" } });
    assert.match(unknown, /Not enough protein data to compare/);
    assert.doesNotMatch(unknown, /26\.7 g|above target/);
});

for (const locale of ["en", "th"]) {
    test(`target dialog lists all bound operators and summarizes a saved zero in ${locale}`, () => {
        setLocale(locale);
        const html = renderToStaticMarkup(createElement(MacroTargetDialog, { targets: { protein_g: { min: 0 } } }));
        assert.ok(html.includes(locale === "en" ? "Protein · At least 0 g" : "โปรตีน · อย่างน้อย 0 กรัม"));
        assert.match(html, /<option value="min" selected="">/);
        assert.match(html, /<option value="max" selected="">/);
        assert.match(html, /<option value="range">/);
        assert.equal(html.match(/<select /g).length, 2);
        assert.match(html, /<input\b(?=[^>]*name="calories-max")(?=[^>]*inputmode="numeric")/i);
        assert.match(html, /<input\b(?=[^>]*name="protein_g-min")(?=[^>]*inputmode="numeric")/i);
    });

    test(`saved serving targets show outside and unknown rows with their own evidence in ${locale}`, () => {
        setLocale(locale);
        const recipe = { nutrition: macros, nutrition_target_results: { status: "outside", targets: {
            calories: { min: 350, max: 500, actual: null, source: null, status: "insufficient_data", distance: null, missing_ingredients: ["มะเขือเทศเชอร์รี"] },
            protein_g: { max: 25, actual: 25.004, source: "ai_estimate", status: "outside", distance: 0.004 },
        } } };
        const html = renderToStaticMarkup(createElement(RecipeContent, { recipe }));
        const english = locale === "en";
        assert.ok(html.includes(english ? "Targets per serving" : "เป้าต่อเสิร์ฟ"));
        assert.ok(html.includes(english ? "Outside target" : "นอกเป้า"));
        assert.ok(html.includes(english ? "Between 350 kcal and 500 kcal" : "ระหว่าง 350 kcal ถึง 500 kcal"));
        assert.ok(html.includes(english ? "Not enough data" : "ข้อมูลไม่พอ"));
        assert.match(html, english ? /Missing information for: cherry tomatoes/ : /ข้อมูลที่ยังขาด: มะเขือเทศเชอร์รี/);
        assert.ok(html.includes(english ? "At most 25 g" : "ไม่เกิน 25 กรัม"));
        assert.ok(html.includes(english ? "Calculated: 25.004 g" : "คำนวณได้: 25.004 กรัม"));
        assert.ok(html.includes(english ? "0.004 g above target" : "สูงกว่าเป้า 0.004 กรัม"));
        assert.ok(html.includes(english ? "AI estimate" : "ประมาณจาก AI"));
    });
}

test("reference target result displays met status for an inclusive zero bound", () => {
    setLocale("en");
    const html = render({ nutrition: macros, nutrition_target_results: { status: "met", targets: {
        protein_g: { min: 0, actual: 0, source: "reference", status: "met", distance: 0 },
    } } });
    assert.equal((html.match(/>Target met</g) ?? []).length, 1);
    assert.match(html, /At least 0 g/);
    assert.match(html, /Calculated: 0 g/);
    assert.doesNotMatch(html, /AI estimate|above target|below target/);
});

test("a submitted target with no comparison is surfaced without using the nutrition display totals", () => {
    setLocale("en");
    const html = render({ nutrition: macros, _unconfirmedNutritionTargets: { calories: { max: 450 } } });
    assert.match(html, /The server did not return a target comparison/);
    assert.match(html, /At most 450 kcal/);
    assert.doesNotMatch(html, /Target met|Calculated: 400 kcal/);
});

test("product label evidence shows its basis, converted quantity, and generic fallback reason", () => {
    setLocale("en");
    const html = render({ nutrition: macros, computed_nutrition: { ...macros, protein_g: null }, nutrition_partially_estimated: true, nutrition_ingredient_evidence: [
        { ingredient: "milk", source: "product_label", status: "calculated", product_name: "Milk A", basis: { quantity: 100, unit: "ml" }, converted_quantity: { amount: 125, unit: "ml" }, method: "reviewed_product_conversion" },
        { ingredient: "sauce", source: "USDA", status: "estimated", reason: "product_conversion_unavailable" },
    ] });
    assert.ok(html.includes("Milk A"));
    assert.ok(html.includes("Label per 100 mL"));
    assert.ok(html.includes("Recipe quantity 125 mL"));
    assert.ok(html.includes("USDA"));
    assert.ok(html.includes("No verified conversion for this product"));
    assert.match(html, /<dt>Protein<\/dt><dd[^>]*>—<\/dd>/);
    assert.ok(!html.includes("No ingredient-level sources or reasons were recorded"));
});

for (const locale of ["th", "en"]) {
    test(`manual label evidence identifies its source, basis and recipe contribution in ${locale}`, () => {
        setLocale(locale);
        const html = render({
            nutrition: macros,
            computed_nutrition: macros,
            nutrition_partially_estimated: true,
            nutrition_ingredient_evidence: [
                {
                    ingredient: "powder", product_name: "Powder A", source: "manual_product_label",
                    label_source: "manual_entry", status: "calculated", reason: "manual_label_unverified",
                    basis: { kind: "serving", quantity: 30, unit: "g" },
                    converted_quantity: { amount: 15, unit: "g" },
                    contribution: { calories: 60, protein_g: 2, carbs_g: 8, fat_g: 0 },
                    source_ref: "private-reference", revision: "private-revision",
                },
                { ingredient: "milk", source: "manual_product_label", status: "calculated",
                    basis: { kind: "100ml", quantity: 100, unit: "ml" } },
                { ingredient: "rice", source: "manual_product_label", status: "calculated",
                    basis: { kind: "100g", quantity: 100, unit: "g" } },
            ],
            protein_target_result: { target_g_per_serving: 25, computed_g_per_serving: 2,
                difference_g_per_serving: -23, status: "estimated" },
        });
        const isEnglish = locale === "en";
        assert.ok(html.includes(isEnglish ? "Label you entered" : "ฉลากที่คุณกรอก"));
        assert.ok(html.includes("Powder A"));
        assert.ok(html.includes(isEnglish ? "Label per serving (30 g)" : "ฉลากต่อหนึ่งหน่วยบริโภค (30 กรัม)"));
        assert.ok(html.includes(isEnglish ? "Label per 100 mL" : "ฉลากต่อ 100 มล."));
        assert.ok(html.includes(isEnglish ? "Label per 100 g" : "ฉลากต่อ 100 กรัม"));
        assert.ok(html.includes(isEnglish ? "Recipe quantity 15 g" : "ปริมาณในสูตร 15 กรัม"));
        const contributionHeading = isEnglish ? "Contribution to the recipe" : "สารอาหารที่วัตถุดิบนี้ให้กับสูตร";
        const [, contribution] = html.split(contributionHeading + "</p>");
        assert.ok(contribution);
        assert.match(contribution, /<dt>.*?<\/dt><dd[^>]*>60 kcal<\/dd>/);
        assert.match(contribution, isEnglish ? /<dt>Fat<\/dt><dd[^>]*>0 g<\/dd>/ : /<dt>ไขมัน<\/dt><dd[^>]*>0 กรัม<\/dd>/);
        assert.ok(contribution.includes(isEnglish ? "The data on the label you entered has not been verified"
            : "ข้อมูลจากฉลากที่คุณกรอกยังไม่ได้รับการตรวจยืนยัน"));
        assert.ok(html.includes(isEnglish ? "Includes estimates" : "ยังมีค่าประมาณ"));
        assert.ok(html.includes(isEnglish ? "The calculation details include unverified labels you entered."
            : "รายละเอียดการคำนวณรวมฉลากที่คุณกรอกซึ่งยังไม่ได้ตรวจยืนยัน"));
        assert.ok(html.includes(isEnglish ? "Estimated protein: 2 g" : "โปรตีนโดยประมาณ: 2 กรัม"));
        assert.doesNotMatch(html, /private-reference|private-revision|manual_entry/);
    });

    test(`base-menu time shows an approximate total range and rejects invalid values in ${locale}`, () => {
        setLocale(locale);
        const renderDetail = time => renderToStaticMarkup(createElement(RecipeDetail, { recipe: {
            id: 1, name: "Chashu Ramen", ingredients: [], estimated_total_time: time, usage_time: "legacy unsupported time",
        } }));
        const html = renderDetail({ min_minutes: 15, max_minutes: 20 });
        assert.ok(html.includes(locale === "en" ? "About 15–20 min" : "ประมาณ 15–20 นาที"));
        assert.ok(html.includes(locale === "en" ? "Named prepared ingredients are ready to use." : "วัตถุดิบสำเร็จรูปที่ระบุถือว่าเตรียมแล้ว"));
        assert.ok(!html.includes("legacy unsupported time"));
        for (const time of [undefined, null, {}, { min_minutes: 0, max_minutes: 10 },
            { min_minutes: 20, max_minutes: 10 }, { min_minutes: "15", max_minutes: 20 },
            { min_minutes: 1.5, max_minutes: 20 }, { min_minutes: true, max_minutes: 20 },
            { min_minutes: 15, max_minutes: Infinity }, { min_minutes: 15, max_minutes: null }]) {
            const missing = renderDetail(time);
            assert.ok(missing.includes(locale === "en" ? "Time unavailable" : "ยังไม่มีข้อมูลเวลา"));
            assert.ok(!missing.includes(locale === "en" ? "Includes prep" : "รวมเตรียม ปรุง"));
            assert.ok(!missing.includes("legacy unsupported time"));
        }
    });
    test(`nutrition shows confirmed, partial and unknown provenance in ${locale}`, () => {
        setLocale(locale);
        const calculated = render({ nutrition: macros, computed_nutrition: macros, llm_estimated_nutrition: { ...macros, calories: 600 }, nutrition_partially_estimated: false });
        assert.ok(calculated.includes(locale === "en" ? "Calculated from nutrition data" : "คำนวณจากฐานข้อมูล"));
        assert.ok(calculated.includes("600 kcal"));
        const partial = render({ nutrition: macros, computed_nutrition: { ...macros, calories: 200 }, nutrition_partially_estimated: true });
        assert.ok(partial.includes(locale === "en" ? "Includes estimates" : "ยังมีค่าประมาณ"));
        assert.ok(partial.indexOf("400 kcal") < partial.indexOf("200 kcal"));
        const legacy = render({ nutrition: macros });
        assert.ok(legacy.includes(locale === "en" ? "Calculation method unavailable" : "ไม่ระบุวิธีคำนวณ"));
        assert.ok(!legacy.includes("400g"));
    });

    test(`calculated nutrition identifies label-only and mixed sources in ${locale}`, () => {
        setLocale(locale);
        const recipe = { nutrition: macros, computed_nutrition: macros, nutrition_partially_estimated: false };
        const product = { ingredient: "milk", source: "product_label", status: "calculated" };
        const fromLabel = render({ ...recipe, nutrition_ingredient_evidence: [product] });
        assert.ok(fromLabel.includes(locale === "en" ? "Calculated from product labels" : "คำนวณจากฉลากสินค้า"));
        assert.ok(fromLabel.includes(locale === "en" ? "Label-based result" : "ผลคำนวณจากฉลากสินค้า"));
        const mixed = render({ ...recipe, nutrition_ingredient_evidence: [product, { ingredient: "sauce", source: "INMU", status: "calculated" }] });
        assert.ok(mixed.includes(locale === "en" ? "Calculated from labels and nutrition data" : "คำนวณจากฉลากสินค้าและฐานข้อมูล"));
        assert.ok(mixed.includes(locale === "en" ? "Result from labels and nutrition data" : "ผลคำนวณจากฉลากสินค้าและฐานข้อมูล"));
    });

    test(`missing and invalid nutrition stays unknown, zero stays zero in ${locale}`, () => {
        setLocale(locale);
        const html = render({ nutrition: { ...macros, protein_g: null, calories: NaN }, computed_nutrition: { ...macros, protein_g: null }, nutrition_partially_estimated: false });
        assert.ok(html.includes("—"));
        assert.ok(html.includes(locale === "en" ? "0 g" : "0 กรัม"));
        assert.ok(!html.includes("NaN"));
        assert.ok(!html.includes(locale === "en" ? "Calculated from nutrition data" : "คำนวณจากฐานข้อมูล"));
        const empty = render({});
        assert.ok(empty.includes(locale === "en" ? "Quantity basis unavailable" : "ไม่ระบุฐานปริมาณ"));
    });
}

test("fallback evidence keeps the actual source and explains why a manual label was skipped once", () => {
    setLocale("en");
    const html = render({ nutrition: macros, nutrition_partially_estimated: true, nutrition_ingredient_evidence: [
        { ingredient: "milk", source: "product_label", status: "calculated", manual_label_reason: "manual_label_incomplete" },
        { ingredient: "sauce", source: "USDA", status: "calculated", reason: "manual_label_unit_mismatch", manual_label_reason: "manual_label_unit_mismatch" },
        { ingredient: "oil", source: "llm_estimate", status: "estimated", reason: "composition_estimated", manual_label_reason: "manual_label_quantity_unresolved" },
        { ingredient: "powder", source: "unresolved", status: "incomplete", reason: "product_relink_required", manual_label_reason: "manual_label_reconfirm" },
    ] });
    const [, milk, sauce, oil, powder] = html.split("<li ");
    assert.match(milk, /Product label.*<details.*Calculated.*The label you entered is missing required nutrient values/);
    assert.match(sauce, /USDA.*<details.*Calculated.*The recipe quantity and the label you entered use incompatible units/);
    assert.equal(sauce.match(/use incompatible units/g)?.length, 1);
    assert.match(oil, /Uses AI-estimated ingredient nutrition.*The recipe quantity is too ambiguous to use the label you entered/);
    assert.match(powder, /Scan again to confirm this product/);
    assert.match(powder, /Confirm the label you entered again in My Fridge/);
});

test("the actual shared recipe body displays partial status for cooking/history callers", () => {
    setLocale("en");
    const html = renderToStaticMarkup(createElement(RecipeContent, { recipe: { recipe_name: "Test", nutrition: macros, nutrition_partially_estimated: true } }));
    assert.ok(html.includes("Includes estimates"));
    assert.ok(html.includes("View calculation details"));
});

test("per-serving macro targets distinguish an estimate from a missing comparison", () => {
    setLocale("en");
    const html = render({ nutrition: macros, macro_target_results: {
        protein_g: { target_g_per_serving: 25, computed_g_per_serving: 27, difference_g_per_serving: 2, status: "estimated" },
        fat_g: { target_g_per_serving: 10, computed_g_per_serving: null, difference_g_per_serving: null, status: "insufficient_data" },
    } });
    assert.match(html, /Protein target per serving: 25 g.*Estimated: 27 g/is);
    assert.match(html, /Fat target per serving: 10 g.*Not enough data to compare/is);
    assert.doesNotMatch(html, /Carbs target per serving/i);
});

test("ordinary recipe evidence discloses the raw potato weight assumption", () => {
    setLocale("en");
    const html = render({ nutrition: macros, computed_nutrition: macros, nutrition_partially_estimated: true,
        nutrition_ingredient_evidence: [{ ingredient: "potato", source: "INMU", source_ref: "B11",
            status: "estimated", reason: "assumed_raw_potato_weight" }] });
    assert.ok(html.includes("B11"));
    assert.ok(html.includes("Uses raw potato data and assumes the potato was weighed before cooking"));
});

for (const locale of ["th", "en"]) {
    test(`base calculations use fresh values and never claim an AI estimate in ${locale}`, () => {
        setLocale(locale);
        const html = render({ nutrition: macros, computed_nutrition: macros, nutrition_origin: "base_calculation", nutrition_partially_estimated: true, nutrition_calculation_status: "limited", nutrition_calculation_reasons: ["source_unverified", "proxy_composition", "constructor", "private error"] });
        assert.ok(html.includes(locale === "en" ? "Calculated with data limitations" : "คำนวณแล้ว แต่ข้อมูลยังมีข้อจำกัด"));
        assert.ok(html.includes(locale === "en" ? "Some ingredient data sources have not been verified." : "แหล่งข้อมูลของวัตถุดิบบางรายการยังไม่ผ่านการยืนยัน"));
        assert.ok(html.includes("400 kcal"));
        assert.ok(!html.includes("private error"));
        assert.ok(!html.includes(locale === "en" ? "The main values are AI estimates" : "ตัวเลขหลักเป็นค่าประมาณของ AI"));
        const unavailable = render({ nutrition: null, computed_nutrition: null, nutrition_origin: "base_calculation", nutrition_partially_estimated: true, nutrition_calculation_status: "unavailable", nutrition_calculation_reasons: ["inputs_incomplete"] });
        assert.ok(unavailable.includes(locale === "en" ? "Calculation unavailable" : "ยังคำนวณไม่ได้"));
        assert.ok(unavailable.includes("—"));
        assert.ok(!unavailable.includes("0 kcal"));
    });
    test(`actual base-menu page consumes calculated nutrition and status in ${locale}`, () => {
        setLocale(locale);
        const html = renderToStaticMarkup(createElement(RecipeDetail, { recipe: { id: 1, name: "Base menu", review: 72, ingredients: [{ name: "kale" }], nutrition: macros, computed_nutrition: macros, nutrition_origin: "base_calculation", nutrition_partially_estimated: true, nutrition_calculation_reasons: ["source_unverified"] } }));
        assert.ok(html.includes(locale === "en" ? "72 reviews" : "72 รีวิว"));
        assert.ok(html.includes("Base menu"));
        assert.ok(html.includes("400 kcal"));
        assert.ok(html.includes(locale === "en" ? "Calculated with data limitations" : "คำนวณแล้ว แต่ข้อมูลยังมีข้อจำกัด"));
    });
}

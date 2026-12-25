import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { setImmediate } from "node:timers";
import { ALLERGY_OPTIONS, ALLERGY_NONE, DIETARY_OPTIONS, DIETARY_NONE, OTHER_OPTION, EQUIPMENT_OPTIONS, EQUIPMENT_NONE, TASTE_OPTIONS } from "../src/constants/preferenceOptions.js";
import { ALLERGY_ICONS, DIETARY_ICONS, EQUIPMENT_ICONS, TASTE_ICONS } from "../src/constants/preferenceIcons.js";
import { emptyCookingPreferences, readCookingPreferences, serializeCookingPreferences, classifyRestriction, toggleCookingChoice, cookingPreferenceError, generationPreferences, parseProteinTarget, parseNutritionTargetBounds, loadCookingPreferences, mergeUntouchedPreferences, orderedPreferenceSaver } from "../src/utils/cookingPreferences.js";
import { translate } from "../src/utils/translations.js";
import { toPresenceIngredients } from "../src/utils/ingredientPayload.js";

test("every cooking preference option with icons has a matching icon", () => {
    for (const [options, icons] of [
        [ALLERGY_OPTIONS, ALLERGY_ICONS],
        [DIETARY_OPTIONS, DIETARY_ICONS],
        [EQUIPMENT_OPTIONS, EQUIPMENT_ICONS],
        [TASTE_OPTIONS, TASTE_ICONS],
    ]) {
        assert.deepEqual(new Set(Object.keys(icons)), new Set(options));
    }
});

test("all ten groups round-trip and stay distinct from dietary guidance and taste", () => {
    const allergies = ALLERGY_OPTIONS.filter(value => ![OTHER_OPTION, ALLERGY_NONE].includes(value));
    assert.equal(allergies.length, 10);
    const model = readCookingPreferences({ dietary_restrictions: [...allergies, "ทาน Vegan"], equipment: ["กระทะ", "หม้อ", "เตาไฟฟ้า", "เตาแก๊ส"] });
    assert.deepEqual(readCookingPreferences(serializeCookingPreferences(model)), model);
    const request = generationPreferences(model, "ไม่เผ็ด", "ใช้เวลาไม่เกินครึ่งชั่วโมง");
    assert.equal(request.allergies, allergies.join(", "));
    assert.equal(request.equipment, "กระทะ, หม้อ, เตาไฟฟ้า, เตาแก๊ส");
    assert.equal(request.extra, "ข้อจำกัดในการกิน: ทาน Vegan\nใช้เวลาไม่เกินครึ่งชั่วโมง");
    assert.deepEqual(Object.keys(request), ["taste", "allergies", "equipment", "extra"]);
    for (const value of [...ALLERGY_OPTIONS, "ข้อจำกัดในการกิน", "ไม่เผ็ด"]) assert.notEqual(translate(value, "en"), value);
    for (const value of ["ไม่ระบุ", "ไม่เผ็ด", "เผ็ดน้อย"]) assert.ok(TASTE_OPTIONS.includes(value));
});

test("legacy peanut and seafood keep their implemented meaning without implying tree nuts", () => {
    const model = readCookingPreferences({ dietary_restrictions: ["แพ้ถั่ว", "แพ้อาหารทะเล", "แพ้ปลา"], equipment: ["กระทะ/เตาแก๊สทั่วไป"] });
    assert.deepEqual(model.allergies, ["แพ้ถั่วลิสง", "แพ้กุ้ง", "แพ้ปู/หอย", "แพ้ปลา"]);
    assert.deepEqual(model.equipment, ["กระทะ", "เตาแก๊ส"]);
    assert.deepEqual(model.unclassified, []);
});

test("multiple unknowns require classification; custom category/text survive reload exactly", () => {
    const values = ["แพ้กีวี 🥝\nและผลไม้อื่น", "ไม่กินเนื้อวัว, เนื้อแกะ"];
    let model = readCookingPreferences({ dietary_restrictions: values, equipment: ["ตะหลิว", "ซึ้งนึ่ง"] });
    assert.deepEqual(model.unclassified, values);
    assert.ok(cookingPreferenceError(model));
    assert.deepEqual(serializeCookingPreferences(model).dietary_restrictions, values);
    model = classifyRestriction(model, 0, "allergy");
    model = classifyRestriction(model, 0, "dietary");
    assert.equal(cookingPreferenceError(model), null);
    assert.deepEqual(readCookingPreferences(serializeCookingPreferences(model)), model);
    const request = generationPreferences(model, "", "extra");
    assert.equal(request.allergies, values[0]);
    assert.equal(request.extra, "ข้อจำกัดในการกิน: " + values[1] + "\nextra");
    assert.equal(request.equipment, "ตะหลิว, ซึ้งนึ่ง");
    assert.doesNotMatch(JSON.stringify(request), /homemade:preference/);
    const invalid = "homemade:preference:v1:{broken";
    assert.deepEqual(readCookingPreferences({ dietary_restrictions: [invalid] }).unclassified, [invalid]);
    assert.deepEqual(readCookingPreferences({ dietary_restrictions: ["constructor", "__proto__", "toString"] }).unclassified, ["constructor", "__proto__", "toString"]);
});

test("no allergy is compatible with Vegan; each None is exclusive only in its own group", () => {
    let model = readCookingPreferences({ dietary_restrictions: [ALLERGY_NONE, "ทาน Vegan"], equipment: [EQUIPMENT_NONE] });
    assert.deepEqual(model.allergies, [ALLERGY_NONE]);
    assert.deepEqual(model.dietary, ["ทาน Vegan"]);
    model = toggleCookingChoice(model, "allergies", "แพ้นม / ผลิตภัณฑ์จากนม", ALLERGY_NONE, "allergyOther");
    assert.deepEqual(model.allergies, ["แพ้นม / ผลิตภัณฑ์จากนม"]);
    assert.deepEqual(model.dietary, ["ทาน Vegan"]);
    model = toggleCookingChoice(model, "allergies", ALLERGY_NONE, ALLERGY_NONE, "allergyOther");
    assert.deepEqual(model.allergies, [ALLERGY_NONE]);
    const empty = readCookingPreferences({});
    assert.deepEqual(empty.allergies, []);
    assert.deepEqual(readCookingPreferences({ dietary_restrictions: ["ไม่มีข้อจำกัด"] }).dietary, [DIETARY_NONE]);
});

test("new Other stays editable and requires text; account roundtrip strips UI sentinels", () => {
    let model = toggleCookingChoice(emptyCookingPreferences(), "allergies", OTHER_OPTION, ALLERGY_NONE, "allergyOther");
    assert.ok(cookingPreferenceError(model));
    model = { ...model, allergyOther: ["แพ้กีวี"] };
    assert.equal(cookingPreferenceError(model), null);
    assert.ok(readCookingPreferences(serializeCookingPreferences(model)).allergies.includes(OTHER_OPTION));
    assert.deepEqual(model.allergyOther, ["แพ้กีวี"]);
    const legacyEmpty = classifyRestriction(readCookingPreferences({ dietary_restrictions: [OTHER_OPTION] }), 0, "allergy");
    assert.ok(cookingPreferenceError(legacyEmpty));
});

test("late defaults and retries preserve deliberately cleared choices and typed text", () => {
    const loaded = readCookingPreferences({ dietary_restrictions: ["แพ้ไข่", "แพ้กีวี", "ทาน Vegan"], equipment: ["หม้อ"] });
    const current = { ...emptyCookingPreferences(), allergies: [], allergyOther: ["typed"], equipment: [EQUIPMENT_NONE] };
    const result = mergeUntouchedPreferences(current, loaded, new Set(["allergies", "allergyOther", "equipment"]));
    assert.deepEqual(result.allergies, []);
    assert.deepEqual(result.allergyOther, ["typed"]);
    assert.deepEqual(result.equipment, [EQUIPMENT_NONE]);
    assert.deepEqual(result.dietary, ["ทาน Vegan"]);
    assert.deepEqual(result.unclassified, ["แพ้กีวี"]);
    assert.deepEqual(loaded.allergies, ["แพ้ไข่"]);
});

test("successful empty account is distinct from transport, HTTP, JSON and payload errors", async () => {
    assert.deepEqual(await loadCookingPreferences(async () => ({ ok: true, json: async () => ({ data: null }) })), {});
    for (const fetch of [async () => { throw Error("offline"); }, async () => ({ ok: false }), async () => ({ ok: true, json: async () => { throw Error("JSON"); } }), async () => ({ ok: true, json: async () => ({}) }), async () => ({ ok: true, json: async () => ({ data: [] }) }), async () => ({ ok: true, json: async () => ({ data: { equipment: "bad" } }) }), async () => ({ ok: true, json: async () => ({ status: "error", data: null }) })]) {
        await assert.rejects(loadCookingPreferences(fetch));
    }
});

test("Profile snapshots save in order even after failure, with no concurrent stale writes", async () => {
    const releases = [], calls = [];
    const save = orderedPreferenceSaver(async (url, options) => {
        calls.push({ url, body: JSON.parse(options.body) });
        return new Promise(resolve => releases.push(resolve));
    });
    const first = save({ equipment: ["กระทะ"] });
    const failed = assert.rejects(first);
    const body = { equipment: ["กระทะ", "หม้อ"] };
    const second = save(body);
    body.equipment.push("mutated later");
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls.length, 1);
    releases.shift()({ ok: false });
    await failed;
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[1].body.equipment, ["กระทะ", "หม้อ"]);
    releases.shift()({ ok: true });
    await second;
});

const parse = createRequire(import.meta.url)("@babel/parser").parse;
test("optional protein target accepts one decimal and rejects invalid input", () => {
    assert.equal(parseProteinTarget(" "), null);
    assert.equal(parseProteinTarget("25.1"), 25.1);
    assert.equal(parseProteinTarget("25,1"), 25.1);
    for (const value of ["0", "-1", "25.15", "25.00", "1e2", "1,000", "Infinity"]) {
        assert.equal(parseProteinTarget(value), undefined);
    }
});

test("nutrition target bounds preserve zero and distinguish no target from invalid input", () => {
    const parseBounds = parseNutritionTargetBounds;
    assert.equal(parseBounds("", "", ""), null);
    assert.deepEqual(parseBounds("max", "", "0"), { max: 0 });
    assert.deepEqual(parseBounds("min", " 25 ", "ignored"), { min: 25 });
    assert.deepEqual(parseBounds("range", "0", "0"), { min: 0, max: 0 });
    assert.deepEqual(parseBounds("range", "25", "30"), { min: 25, max: 30 });
    assert.equal(parseBounds("range", "30", "25"), undefined);
    assert.equal(parseBounds("range", "", "25"), undefined);
    assert.equal(parseBounds("min", "", ""), null);
    assert.equal(parseBounds("max", "", ""), null);
    assert.equal(parseBounds("range", "", ""), null);
    for (const value of ["25.0", "25.1", "-1", "1e2", "9007199254740992"]) {
        assert.equal(parseBounds("min", value, ""), undefined, value);
    }
});

for (const page of ["CreateRecipe", "CustomCookingPage"]) {
    test(`${page} blocks until defaults/classification are ready and sends only request overrides`, async () => {
        const source = readFileSync(new URL(`../src/pages/${page}.jsx`, import.meta.url), "utf8");
        const component = parse(source, { sourceType: "module", plugins: ["jsx"] }).program.body.find(node => node.type === "ExportDefaultDeclaration").declaration;
        const handler = component.body.body.flatMap(node => node.declarations || []).find(node => node.id.name === "handleGenerateClick").init;
        const account = readCookingPreferences({ dietary_restrictions: ["แพ้ไข่", "ทาน Vegan"], equipment: ["หม้อ"] });
        const createRecipe = page === "CreateRecipe";
        const targets = [{}, { calories: { max: 600 }, protein_g: { min: 0, max: 30 } }];
        for (const [status, issue, count, target] of [["loading", null, 0, {}], ["error", null, 0, {}],
            ["ready", "unclassified", 0, {}], ...targets.map(target => ["ready", null, 1, target])]) {
            const calls = [];
            const context = { submitting: { current: false }, preferences: { status, value: { ...account, allergies: [ALLERGY_NONE] } }, preferenceIssue: issue,
                selectedIngredients: [{ name: "ผัก", fridge_ingredient_id: 1 }], userIngredients: [{ id: 1, name: "ผัก" }], currentIngredients: [{ id: 1, name: "ผัก" }],
                setIsSubmitting: () => {}, setAllergyError: () => {}, allergyInput: { current: null }, onGenerate: async (...args) => { calls.push(args); return null; },
                taste: "ไม่เผ็ด", tasteOther: "", extra: "note", OTHER_OPTION, generationPreferences,
                locale: "th", requestOptions: input => calls.push([input]),
                toPresenceIngredients,
                nutritionTargets: target };
            await new Function(...Object.keys(context), `return ${source.slice(handler.start, handler.end)}`)(...Object.values(context))();
            assert.equal(calls.length, count);
            if (count) {
                const [payload, , sentTargets] = calls[0];
                const preferences = createRecipe ? payload : payload.preferences;
                assert.equal(preferences.allergies, ALLERGY_NONE);
                assert.match(preferences.extra, /Vegan/);
                assert.equal(preferences.protein_target_g_per_serving, undefined);
                if (createRecipe) {
                    assert.equal(sentTargets, target);
                } else {
                    assert.equal(payload.protein_target_g_per_serving, undefined);
                    assert.deepEqual(payload.nutrition_targets, Object.keys(target).length > 0 ? target : undefined);
                    assert.equal(payload.locale, "th");
                    assert.deepEqual(payload.ingredients, [{ name: "ผัก", fridge_ingredient_id: 1, fridge_binding_revision: null }]);
                }
            }
            assert.deepEqual(account.allergies, ["แพ้ไข่"]);
        }
    });
}

test("Create Recipe sends nonempty nutrition bounds and flags a missing comparison only in the live result", async () => {
    const source = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
    const app = parse(source, { sourceType: "module", plugins: ["jsx"] }).program.body.find(node => node.id?.name === "App");
    const renderPage = app.body.body.flatMap(node => node.declarations || []).find(node => node.id.name === "renderPage").init;
    const view = renderPage.body.body.find(node => node.test?.right?.value === "create-recipe");
    const element = view.consequent.body.find(node => node.type === "ReturnStatement").argument;
    const handler = element.openingElement.attributes.find(attribute => attribute.name?.name === "onGenerate").value.expression;
    const targets = { calories: { max: 600 }, protein_g: { min: 0 } };
    const saved = { status: "met", targets: {
        calories: { max: 600, actual: 425, status: "met", source: "reference", distance: 0 },
        protein_g: { min: 0, actual: 20, status: "met", source: "ai_estimate", distance: 0 },
    } };
    const partial = { status: "met", targets: { protein_g: saved.targets.protein_g } };
    for (const [selected, results, unconfirmed] of [
        [undefined, undefined, undefined], [targets, undefined, targets], [targets, saved, undefined],
        [targets, partial, { calories: { max: 600 } }],
    ]) {
        const apiCalls = [], rendered = [], history = [];
        const data = { recipe_name: "Test recipe", history_id: 14, nutrition_target_results: results };
        const context = {
            apiFetch: async (path, options) => {
                apiCalls.push([path, JSON.parse(options.body)]);
                return { ok: true, json: async () => ({ status: "success", data }) };
            },
            recipeNavigationSerial: { current: 0 }, validateAllergyPreferences: async () => null,
            setCurrentView() {}, setCookingSource() {}, setGenerateError() {}, setIsGenerating() {},
            setGeneratedRecipe: value => rendered.push(value), setCookingHistory: updater => history.push(...updater([])),
            selectedRecipe: { id: 1 }, toPresenceIngredients: ingredients => ingredients,
            console: { error: (_message, error) => { throw error; } },
        };
        const generate = new Function(...Object.keys(context), `return ${source.slice(handler.start, handler.end)}`)(...Object.values(context));
        await generate({}, [], selected);
        assert.equal(apiCalls.length, 1);
        const [[path, body]] = apiCalls;
        assert.equal(path, "/api/generate-recipe-text");
        assert.deepEqual(body.nutrition_targets, selected === targets ? targets : undefined);
        assert.equal(body.protein_target_g_per_serving, undefined);
        assert.equal(rendered.at(-1)._historyId, 14);
        assert.deepEqual(rendered.at(-1).nutrition_target_results, results);
        assert.deepEqual(rendered.at(-1)._unconfirmedNutritionTargets, unconfirmed);
        assert.equal(history[0].id, 14);
        assert.deepEqual(history[0].nutrition_target_results, results);
        assert.equal(history[0]._unconfirmedNutritionTargets, undefined);
    }
});

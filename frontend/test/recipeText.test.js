import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { formatRecipeText, performRecipeTextAction } from "../src/utils/recipeText.js";

const require = createRequire(import.meta.url);
const bundle = await build({
    stdin: {
        contents: `export { default as CookingPage } from "./src/pages/CookingPage.jsx";
            export { default as HistoryDetail } from "./src/pages/HistoryDetail.jsx";
            export { default as RecipeDetail } from "./src/pages/RecipeDetail.jsx";
            export { LocaleProvider } from "./src/context/LocaleContext";`,
        resolveDir: fileURLToPath(new URL("../", import.meta.url)),
    },
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    packages: "external",
    jsx: "automatic",
    loader: { ".png": "dataurl" },
    plugins: [{
        name: "fixture-locale",
        setup(build) {
            build.onResolve({ filter: /\/components\/CookingClipPilot$/ }, () => ({ path: "clip", namespace: "test-clip" }));
            build.onLoad({ filter: /.*/, namespace: "test-clip" }, () => ({ contents: "export default function CookingClipPilot() { return null; }" }));
            build.onResolve({ filter: /\/context\/LocaleContext$/ }, () => ({ path: "locale", namespace: "test-locale" }));
            build.onLoad({ filter: /.*/, namespace: "test-locale" }, () => ({
                resolveDir: fileURLToPath(new URL("../", import.meta.url)),
                contents: `import { createContext, useContext, createElement } from "react";
                    const Context = createContext(null);
                    export const LocaleProvider = ({ children, locale }) => createElement(Context.Provider, { value: { locale, t: text => text } }, children);
                    export const useLocale = () => useContext(Context);`,
            }));
        },
    }],
});
const compiled = { exports: {} };
new Function("require", "module", "exports", bundle.outputFiles[0].text)(require, compiled, compiled.exports);
const { CookingPage, HistoryDetail, RecipeDetail, LocaleProvider } = compiled.exports;

const recipe = {
    recipe_name: "ข้าวผัดไข่",
    servings: 2,
    adjusted_ingredients: ["ไข่ไก่ 2 ฟอง", "ข้าวสวย 150 กรัม", "พริกไทย"],
    instructions: ["1) ตั้งกระทะ\nใช้น้ำมันเล็กน้อย", " 2. ใส่ข้าวแล้วผัด"],
    feedback: "Private feedback",
    safety_warning: "Check the heat",
    estimated_total_time: { min_minutes: 5, max_minutes: 10 },
};

const renderRecipe = (Page, props, locale) => renderToStaticMarkup(createElement(LocaleProvider, { locale },
    createElement(Page, props)));

test("both Cooking entry points render Thai text actions and preserve displayed steps", () => {
    for (const isCustom of [false, true]) {
        const html = renderRecipe(CookingPage, { generatedRecipe: recipe, isCustom }, "th");
        assert.ok(html.includes("คัดลอกสูตร</button>"));
        assert.ok(html.includes("แชร์สูตร</button>"));
        assert.match(html, /<h4[^>]*>ตั้งกระทะ<\/h4><p>ใช้น้ำมันเล็กน้อย<\/p>/);
        assert.doesNotMatch(html, /1\) ตั้งกระทะ|2\. ใส่ข้าวแล้วผัด/);
    }
});

test("History Detail renders English text actions and opens the fallback only on demand", () => {
    const history = renderRecipe(HistoryDetail, { item: { ...recipe, servings: null } }, "en");
    assert.ok(history.includes("Copy recipe</button>"));
    assert.ok(history.includes("Share recipe</button>"));
    assert.doesNotMatch(history, /<textarea/);
});

test("base recipe details and incomplete Cooking do not expose recipe text actions", () => {
    const base = renderRecipe(RecipeDetail, { recipe: { name: "Egg soup", ingredients: [] } }, "en");
    assert.doesNotMatch(base, /Copy recipe|Share recipe/);
    for (const isGenerating of [false, true]) {
        const cooking = renderRecipe(CookingPage, { isGenerating }, "en");
        assert.doesNotMatch(cooking, /Copy recipe|Share recipe/);
    }
});

test("base menu ingredient labels capitalize the first letter in English", () => {
    const props = { recipe: { name: "Egg soup", ingredients: [{ id: 1, name: "black pepper" }] } };
    const english = renderRecipe(RecipeDetail, props, "en");
    const thai = renderRecipe(RecipeDetail, props, "th");
    assert.match(english, /<span class="[^"]*first-letter:uppercase[^"]*">black pepper<\/span>/);
    assert.doesNotMatch(thai, /first-letter:uppercase/);
});

test("recipe text preserves quantities, original language and multiline steps", () => {
    assert.equal(formatRecipeText(recipe, "en"), [
        "ข้าวผัดไข่",
        "Servings: 2",
        "",
        "Ingredients",
        "- ไข่ไก่ 2 ฟอง",
        "- ข้าวสวย 150 กรัม",
        "- พริกไทย",
        "",
        "Instructions",
        "1. ตั้งกระทะ",
        "ใช้น้ำมันเล็กน้อย",
        "2. ใส่ข้าวแล้วผัด",
    ].join("\n"));
});

test("old History recipes use a localized unspecified serving count", () => {
    const oldRecipe = { recipe_name: "Egg soup", adjusted_ingredients: ["Egg"], instructions: ["Heat water"] };
    assert.equal(formatRecipeText(oldRecipe, "th"), "Egg soup\nจำนวนเสิร์ฟ: ไม่ระบุ\n\nวัตถุดิบ\n- Egg\n\nวิธีทำ\n1. Heat water");
    assert.match(formatRecipeText({ ...oldRecipe, servings: null }, "en"), /\nServings: Not specified\n/);
});

test("copy and native share use the same text without including a URL", async () => {
    const text = formatRecipeText(recipe, "th");
    const browser = {
        clipboard: { async writeText(value) { assert.equal(value, text); } },
        canShare(data) { assert.deepEqual(data, { text }); return true; },
        async share(data) { assert.deepEqual(data, { text }); },
    };
    assert.equal(await performRecipeTextAction("copy", text, browser), "copied");
    assert.equal(await performRecipeTextAction("share", text, browser), "shared");
});

test("unavailable and rejected browser actions request manual selection, while share cancellation is quiet", async () => {
    const rejected = reason => async () => { throw new DOMException("Browser rejected the action", reason); };
    const text = "Recipe text";
    assert.equal(await performRecipeTextAction("copy", text, {}), "manual");
    assert.equal(await performRecipeTextAction("share", text, {}), "manual");
    assert.equal(await performRecipeTextAction("copy", text, { clipboard: { writeText: rejected("NotAllowedError") } }), "manual");
    assert.equal(await performRecipeTextAction("share", text, { share: rejected("NotAllowedError") }), "manual");
    let shareCalls = 0;
    assert.equal(await performRecipeTextAction("share", text, { canShare: () => false, share: () => { shareCalls += 1; } }), "manual");
    assert.equal(shareCalls, 0);
    assert.equal(await performRecipeTextAction("share", text, { share: rejected("AbortError") }), "cancelled");
});

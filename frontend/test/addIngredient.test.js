import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QUANTITY_UNITS, ENGLISH_QUANTITY_LABELS } from "../src/utils/quantityUnits.js";

const directory = fileURLToPath(new URL("../", import.meta.url));
const bundle = await build({
    stdin: { contents: 'export {default as Add} from "./src/pages/AddIngredient.jsx"; export {default as Editor} from "./src/components/IngredientEditor.jsx"; export {setLocale} from "./src/context/LocaleContext";', resolveDir: directory, loader: "jsx" },
    bundle: true, write: false, platform: "node", format: "cjs", packages: "external", jsx: "automatic", loader: { ".png": "dataurl" },
    plugins: [{ name: "test-context", setup(build) {
        build.onResolve({ filter: /AvatarCropper$/ }, () => ({path: "crop", namespace: "mock"}));
        build.onResolve({ filter: /\/context\/AuthContext$/ }, () => ({path: "auth", namespace: "mock"}));
        build.onResolve({ filter: /\/context\/LocaleContext$/ }, () => ({path: "locale", namespace: "mock"}));
        build.onLoad({filter: /.*/, namespace: "mock"}, ({path}) => ({
            contents: path === "crop" ? 'export default function Crop(){return null}' : path === "auth" ? 'export function useAuth(){return {apiFetch:async()=>{throw Error("Unexpected API call")}}}' : 'import {translate} from "./src/utils/translations.js";let locale="th";export function setLocale(value){locale=value}export function useLocale(){return {locale,t:(text,values)=>translate(text,locale,values)}}', resolveDir: directory,
        }));
    }}],
});
const compiled = {exports:{}};
new Function("require", "module", "exports", bundle.outputFiles[0].text)(createRequire(import.meta.url), compiled, compiled.exports);
const {Add, Editor, setLocale} = compiled.exports;

test("Add Ingredient renders optional stock amount and unit controls", () => {
    for (const [locale, amountLabel, unitLabel] of [
        ["th", "ปริมาณ (ไม่บังคับ)", "หน่วย"],
        ["en", "Quantity (optional)", "Unit"],
    ]) {
        setLocale(locale);
        const html = renderToStaticMarkup(createElement(Add, { activeTab: "fridge" }));
        assert.ok(html.includes(`>${amountLabel}</label>`));
        const amount = html.match(/<input\b[^>]*\bid="ingredient-amount"[^>]*>/)?.[0] ?? "";
        assert.match(amount, /\btype="number"/);
        assert.doesNotMatch(amount, /\brequired\b/);
        const unit = html.match(new RegExp(`<select[^>]*aria-label="${unitLabel}"[^>]*>`))?.[0];
        assert.ok(unit);
        assert.doesNotMatch(unit, /\brequired\b/);
    }
});

for (const locale of ["th", "en"]) test(`image picker precedes name and quantity values stay canonical (${locale})`, () => {
    setLocale(locale);
    const html = renderToStaticMarkup(createElement(Add, {userIngredients:[], activeTab:"fridge", prefill:{name:"Eggs", image:"/eggs.jpg", category:"Other"}}));
    assert.ok(html.indexOf('<section') < html.indexOf('id="ingredient-name"'));
    assert.match(html, /src="\/eggs.jpg"/);
    for (const unit of QUANTITY_UNITS) assert.ok(html.includes(`<option value="${unit}">${locale === "en" ? ENGLISH_QUANTITY_LABELS[unit] : unit}</option>`));
    assert.match(html, /accept="image\/jpeg,image\/png,image\/webp"/);
    assert.doesNotMatch(html, /capture="environment"/);
    if (locale === "en") for (const label of ["g (grams)", "kg (kilograms)", "ml (milliliters)", "pcs (pieces)"]) assert.ok(html.includes(label));
});

for (const locale of ["th", "en"]) test(`the expiry editor shows a 24-hour clock at minute precision (${locale})`, () => {
    setLocale(locale);
    const ingredient = { name: "นมสด", category: "Other", expiry_date: "2026-12-01", expiry_time: "18:30" };
    const render = (entry, enabled) => renderToStaticMarkup(createElement(Editor, {ingredient: entry, expiryTimeEnabled: enabled}));
    const timed = render(ingredient, true);
    for (const [id, length, selected] of [["hour", 24, "18"], ["minute", 60, "30"]]) {
        const options = timed.split(`id="ingredient-expiry-${id}"`)[1].split("</select>")[0];
        const numbers = [...options.matchAll(/<option value="(\d{2})"/g)].map(match => match[1]);
        assert.deepEqual(numbers, Array.from({length}, (_, index) => String(index).padStart(2, "0")));
        assert.match(options, new RegExp(`<option value="${selected}" selected="">${selected}</option>`));
    }
    const clear = locale === "th" ? "ล้างเวลาหมดอายุ" : "Clear expiry time";
    assert.ok(timed.includes(clear));
    assert.ok(!render({...ingredient, expiry_time: null}, true).includes(clear));
    assert.doesNotMatch(render({...ingredient, expiry_date: null, expiry_time: null}, true), /ingredient-expiry-hour/);
    assert.doesNotMatch(render(ingredient, false), /ingredient-expiry-hour/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const require = createRequire(import.meta.url);
const result = await build({
    stdin: {
        contents: 'export { default as Favorites } from "./src/pages/Favorites.jsx"; export { default as UserIngredients } from "./src/pages/UserIngredients.jsx"; export { setLocale } from "./src/context/LocaleContext";',
        resolveDir: fileURLToPath(new URL("../", import.meta.url)),
        loader: "jsx",
    },
    bundle: true, write: false, platform: "node", format: "cjs",
    packages: "external", jsx: "automatic", loader: { ".png": "dataurl" },
    plugins: [{
        name: "test-locale",
        setup(build) {
            build.onResolve({ filter: /\/context\/LocaleContext$/ }, () => ({ path: "locale", namespace: "test" }));
            build.onLoad({ filter: /.*/, namespace: "test" }, () => ({
                contents: 'import { translate } from "./translations.js"; let locale = "th"; export function setLocale(value) { locale = value; } export function useLocale() { return { t: (text, values) => translate(text, locale, values) }; }',
                resolveDir: fileURLToPath(new URL("../src/utils/", import.meta.url)),
            }));
        },
    }],
});
const module = { exports: {} };
new Function("require", "module", "exports", result.outputFiles[0].text)(require, module, module.exports);
const { Favorites, UserIngredients, setLocale } = module.exports;

for (const locale of ["th", "en"]) {
    for (const tab of ["base", "mine"]) {
        for (const populated of [false, true]) {
            test(`Favorites renders ${locale}/${tab}/${populated ? "populated" : "empty"} without the translation crash`, () => {
                setLocale(locale);
                const html = renderToStaticMarkup(createElement(Favorites, {
                    recipes: populated ? [{ id: 1, name: "ไข่เจียว", tags: ["ไข่"] }] : [],
                    categories: ["All", "ไข่"], favoriteRecipeIds: [1],
                    historyFavorites: populated ? [{ id: 2, recipe_name: "สูตรของฉัน", stars: 4 }] : [],
                    activeTab: "favorites", tab,
                }));
                assert.ok(html.includes(locale === "th" ? "เมนูพื้นฐาน" : "Base recipes"));
                assert.ok(html.includes(locale === "th" ? "สูตรจาก AI" : "AI-generated recipes"));
                assert.ok(html.includes('aria-current="page"'));
                assert.ok(html.includes('aria-controls="recipe-filter-panel"'));
                assert.ok(html.includes('aria-expanded="false"'));
                assert.equal(html.includes('id="favorites-categories"'), tab === "base");
                assert.ok(html.includes(`${populated ? 1 : 0} ${locale === "th" ? "รายการ" : "Items"}</span>`));
                if (populated) assert.ok(html.includes(tab === "base" ? "ไข่เจียว" : "สูตรของฉัน"));
            });
        }
    }
}

for (const tab of ["base", "mine"]) {
    test(`Favorites applies advanced filters to ${tab} without changing favorite membership`, () => {
        setLocale("en");
        const recipes = [
            { id: 1, name: "Favorite Thai", ingredients: [{ name: "egg" }], tags: ["Thai Food"] },
            { id: 2, name: "Favorite Vegan", tags: ["Vegan"] },
            { id: 3, name: "Not saved", tags: ["Thai"] },
        ];
        const html = renderToStaticMarkup(createElement(Favorites, {
            recipes, categories: ["All"], favoriteRecipeIds: [1, 2], tab,
            historyFavorites: [{ id: 10, recipe_name: "My Thai", diet_tags: ["Thai"] }, { id: 11, recipe_name: "My Vegan", diet_tags: ["Vegan"] }],
            recipeFilters: { cuisine: ["Thai"] }, filtersActive: true,
        }));
        assert.ok(html.includes(tab === "base" ? "Favorite Thai" : "My Thai"));
        assert.equal(html.includes(tab === "base" ? "Favorite Vegan" : "My Vegan"), false);
        assert.equal(html.includes("Not saved"), false);
        assert.ok(html.includes("1 Items</span>"));
    });
}

test("Favorites shows card skeletons while the first saved menus load", () => {
    setLocale("en");
    const html = renderToStaticMarkup(createElement(Favorites, {
        recipes: [], categories: ["All"], favoriteRecipeIds: [1], tab: "base", baseFavoritesLoading: true,
    }));
    assert.match(html, /role="status"[^>]*>Loading favorite recipes…/);
    assert.equal((html.match(/aspect-square/g) || []).length, 1);
    assert.doesNotMatch(html, /Add your favorite menus to get started/);
});

test("Favorites uses the base-menu thumbnail and retains the read-only indicator", () => {
    setLocale("en");
    const image = "/images/menus/padthai.png";
    const html = renderToStaticMarkup(createElement(Favorites, {
        recipes: [{ id: 1, name: "Saved menu", image, availability: "read_only" }],
        categories: ["All"], favoriteRecipeIds: [1], tab: "base",
        getRecipeThumbnail: src => src === image ? "/assets/padthai.webp" : undefined,
    }));
    const thumbnail = html.match(/<img [^>]*src="\/assets\/padthai\.webp"[^>]*>/)?.[0] ?? "";
    assert.match(thumbnail, /class="[^"]*grayscale"/);
    assert.match(html, /Saved menu/);
    assert.match(html, /Inactive/);
});

test("Favorites reports a partial load failure while keeping available cards", () => {
    setLocale("en");
    const html = renderToStaticMarkup(createElement(Favorites, {
        recipes: [{ id: 1, name: "Available menu" }],
        categories: ["All"], favoriteRecipeIds: [1, 2], tab: "base", baseFavoritesError: true,
    }));
    assert.match(html, /role="alert"[^>]*>Could not load favorite recipes\./);
    assert.match(html, /Available menu/);
    assert.ok(!html.includes("lucide-plus"));
    assert.ok(html.includes('aria-label="Open Available menu"'));
    assert.doesNotMatch(html, /Add your favorite menus to get started/);
});

for (const locale of ["th", "en"]) {
    for (const count of [0, 1, 12]) {
        test(`My Fridge separates the count and unit (${locale}, ${count})`, () => {
            setLocale(locale);
            const html = renderToStaticMarkup(createElement(UserIngredients, {
                userIngredients: Array.from({ length: count }, (_, id) => ({ id, name: `ingredient ${id}` })),
            }));
            assert.ok(html.includes(`${count} ${locale === "th" ? "รายการ" : "Items"}</span>`));
            assert.ok(html.includes('id="fridge-categories"'));
            assert.ok(html.includes('aria-pressed="true"'));
        });
    }
}

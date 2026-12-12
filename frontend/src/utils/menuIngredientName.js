import reviewed from "../constants/baseMenuIngredients.json" with { type: "json" };
import { formatIngredientName, translate } from "./translations.js";

const specificNames = new Map(Object.values(reviewed).flatMap(menu => Object.values(menu)));
specificNames.set("กะหล่ำปลีม่วง", "purple cabbage");
specificNames.set("ชีสเฟตา", "feta cheese");
const keepOriginal = new Set(["sugar", "vegetable oil", "soy sauce", "mushrooms", "tofu", "egg", "butter", "bell pepper"]);

export function reviewedIngredient(recipe, name) {
    const menu = reviewed[recipe?.name];
    return recipe?.revision === 1 && menu && Object.hasOwn(menu, name) ? menu[name] : null;
}

// The first published versions only have English names. A later admin link
// supersedes that choice. Never use a menu default for a user's fridge item.
export function menuIngredientName(recipe, ingredient, locale = "th") {
    const { name, catalog_name: linked } = ingredient;
    if (ingredient.fridge_ingredient_id != null) return formatIngredientName(name, locale);

    const pair = ingredient.catalog_ingredient_id == null && reviewedIngredient(recipe, name);
    const specific = linked?.trim() || pair?.[0];
    if (!specific) return formatIngredientName(name, locale);

    const original = translate(name, locale);
    const detail = locale === "en" ? specificNames.get(specific) ?? translate(specific, locale)
        : /[ก-๙]/.test(specific) ? specific : translate(specific, locale);
    if (linked && name === specific && recipe?.revision === 2) {
        const broad = Object.entries(reviewed[recipe.name] ?? {})
            .find(([key, [thai]]) => keepOriginal.has(key) && thai === specific)?.[0];
        if (broad && translate(broad, locale) !== detail) return `${translate(broad, locale)} (${detail})`;
    }
    if (original === detail || name === specific) return detail;
    if (pair?.[0] === specific && !keepOriginal.has(name)) return detail;
    return `${original} (${detail})`;
}

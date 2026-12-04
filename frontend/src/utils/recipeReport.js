const NUTRIENTS = ["calories", "protein_g", "carbs_g", "fat_g", "sugar_g", "sodium_mg", "fiber_g", "vitamin_c_mg"];
export const REPORT_DESCRIPTION_LIMIT = 2000;

function boundedText(value, length) {
    return typeof value === "string" ? [...value.trim()].slice(0, length).join("") : "";
}

function displayedLines(values, format) {
    return (Array.isArray(values) ? values : []).map(value => boundedText(format(value), 1000))
        .filter(Boolean).slice(0, 150);
}

export function recipeReportSnapshot(recipe, {
    text = value => value,
    ingredient = value => value,
} = {}) {
    const nutrition = {};
    const values = recipe.nutrition;
    const basis = boundedText(values?.basis, 32);
    const warning = boundedText(text(recipe.safety_warning), 1000);
    if (basis) nutrition.basis = basis;
    for (const key of NUTRIENTS) {
        const value = values?.[key];
        if (value === null || (Number.isFinite(value) && value >= 0)) nutrition[key] = value;
    }

    return {
        name: boundedText(text(recipe.recipe_name ?? recipe.name), 300),
        servings: Number.isInteger(recipe.servings) && recipe.servings > 0 && recipe.servings <= 1000 ? recipe.servings : null,
        ingredients: displayedLines(recipe.adjusted_ingredients ?? recipe.ingredients, value => {
            if (typeof value === "string") return ingredient(value);
            if (typeof value?.name !== "string") return "";
            return [ingredient(value.name), Number.isFinite(value.amount) ? value.amount : "",
                value.unit && text(value.unit), value.note].filter(item => item != null && item !== "").join(" ");
        }),
        instructions: displayedLines(recipe.instructions, value => typeof value === "string" ? text(value) : ""),
        nutrition: Object.keys(nutrition).length ? nutrition : null,
        ...(warning ? { safety_warning: warning } : {}),
    };
}

function randomReportId() {
    if (typeof globalThis.crypto.randomUUID === "function") return globalThis.crypto.randomUUID();
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

export function makeRecipeReportAttempt(payload, previous) {
    const fingerprint = JSON.stringify(payload);
    return previous?.fingerprint === fingerprint
        ? previous
        : { fingerprint, body: JSON.stringify({ ...payload, client_report_id: randomReportId() }) };
}

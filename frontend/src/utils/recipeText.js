const labelsByLocale = {
    th: {
        servings: "จำนวนเสิร์ฟ",
        unspecified: "ไม่ระบุ",
        ingredients: "วัตถุดิบ",
        instructions: "วิธีทำ",
        copy: "คัดลอกสูตร",
        share: "แชร์สูตร",
        copied: "คัดลอกสูตรแล้ว",
        manual: "เลือกข้อความสูตรแล้วใช้คำสั่งคัดลอกของอุปกรณ์",
        close: "ปิด",
    },
    en: {
        servings: "Servings",
        unspecified: "Not specified",
        ingredients: "Ingredients",
        instructions: "Instructions",
        copy: "Copy recipe",
        share: "Share recipe",
        copied: "Recipe copied",
        manual: "Select the recipe text and use your device’s copy command.",
        close: "Close",
    },
};

export function recipeTextLabels(locale) {
    return labelsByLocale[locale === "en" ? "en" : "th"];
}

export function stripRecipeStepNumber(step) {
    return step.replace(/^\s*\d+[.)]\s*/, "");
}

export function formatRecipeText(recipe, locale) {
    const labels = recipeTextLabels(locale);
    const ingredients = recipe.adjusted_ingredients ?? [];
    const instructions = Array.isArray(recipe.instructions) ? recipe.instructions : [];
    return [
        recipe.recipe_name,
        `${labels.servings}: ${recipe.servings ?? labels.unspecified}`,
        "",
        labels.ingredients,
        ...ingredients.map(ingredient => `- ${ingredient}`),
        "",
        labels.instructions,
        ...instructions.map((step, index) => `${index + 1}. ${stripRecipeStepNumber(step)}`),
    ].join("\n");
}

export async function performRecipeTextAction(action, text, browser = navigator) {
    try {
        if (action === "copy") {
            if (!browser.clipboard?.writeText) return "manual";
            await browser.clipboard.writeText(text);
            return "copied";
        }

        const data = { text };
        if (!browser.share || (browser.canShare && !browser.canShare(data))) return "manual";
        await browser.share(data);
        return "shared";
    } catch (error) {
        return action === "share" && error?.name === "AbortError" ? "cancelled" : "manual";
    }
}

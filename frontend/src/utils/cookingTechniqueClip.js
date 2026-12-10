import { stripRecipeStepNumber } from "./recipeText.js";

const cookedPorkTransfer = /^(?:ตักหมูสับ(?:ที่ต้มสุกแล้ว|ที่สุกแล้ว)?ขึ้นพักไว้|scoop out the cooked minced pork and set it aside|scoop the cooked minced pork out and set it aside)[.!]?$/i;

const cutVegetables = new Set([
    "ผัก", "แตงกวา", "มะเขือเทศ", "มะเขือเทศเชอร์รี", "แครอท", "พริกหวาน", "พริกหวานสีเหลือง", "พริกหวานเหลือง",
    "หอมหัวใหญ่", "หอมหัวใหญ่แดง", "อะโวคาโด",
    "vegetables", "veggies", "cucumber", "cucumbers", "tomato", "tomatoes", "cherry tomatoes", "carrot", "carrots",
    "bell pepper", "bell peppers", "yellow bell pepper", "onion", "onions", "red onion", "avocado", "avocados",
]);

const saladVegetables = new Set([
    ...cutVegetables,
    "ผักสลัด", "ผักกาดหอม", "ผักปวยเล้ง", "ปวยเล้ง", "ผักเคล", "เคล", "กะหล่ำปลีม่วง", "ถั่วแระญี่ปุ่น", "มะกอกคาลามาตา",
    "salad greens", "greens", "lettuce", "spinach", "kale", "red cabbage", "purple cabbage", "edamame", "kalamata olives",
]);

const saladSeasonings = new Set([
    "น้ำสลัด", "น้ำสลัดงา", "น้ำสลัดบัลซามิก", "เกลือ", "พริกไทยดำ",
    "dressing", "salad dressing", "sesame dressing", "balsamic vinaigrette", "salt", "black pepper",
]);

const panVegetables = new Set([
    "ผัก", "แครอท", "พริกหวาน", "พริกหวานเหลือง", "พริกหวานสีเหลือง", "หอมหัวใหญ่", "หอมหัวใหญ่แดง", "กะหล่ำปลี",
    "กะหล่ำปลีม่วง", "ถั่วงอก", "กุยช่าย", "กุยช่ายฝรั่ง", "เห็ด", "บรอกโคลี",
    "vegetables", "veggies", "carrot", "carrots", "bell pepper", "bell peppers", "onion", "onions", "red onion",
    "cabbage", "bean sprouts", "chives", "garlic chives", "mushroom", "mushrooms", "broccoli",
]);

function normalizedStep(step) {
    return typeof step === "string" ? stripRecipeStepNumber(step).trim().replace(/\s+/g, " ") : "";
}

function matchingIngredients(step, thaiPattern, englishPattern) {
    const thai = step.match(thaiPattern);
    const match = thai ?? step.match(englishPattern);
    const separators = thai
        ? /,\s*|\s*และ\s*|\s+กับ\s+|(?<=[ก-๙])\s+(?=[ก-๙])/
        : /,\s*(?:and\s+)?|\s+(?:and|with)\s+/;
    return match?.[1].split(separators)
        .map(ingredient => ingredient.replace(/^the /, "")) ?? [];
}

export function hasCookedPorkTransferClip(step) {
    return cookedPorkTransfer.test(normalizedStep(step));
}

export function getCookingTechniqueClip(step) {
    if (hasCookedPorkTransferClip(step)) return "pork-tofu-pilot";

    // Require a whole reviewed instruction. A method word alone could refer to a different technique.
    const text = normalizedStep(step).toLowerCase().replace(/[.!]$/, "")
        .replace(/(?: เป็นเวลา \d+(?:\.\d+)? นาที)?(?: ที่อุณหภูมิ \d+(?:\.\d+)? องศาเซลเซียส)?$/, "")
        .replace(/ for \d+(?:\.\d+)? (?:seconds?|minutes?)$/, "");

    if (/^(?:ตี(?:ไข่|ไข่ไก่)(?:ให้เข้ากัน)?|(?:beat|whisk) (?:the )?(?:whole )?eggs?(?: until combined)?)$/.test(text)) {
        return "beat-egg";
    }

    const toss = matchingIngredients(text,
        /^คลุก(?:เคล้า)?(.+?)(?:ให้เข้ากัน|ในชาม)$/,
        /^toss (.+?)(?: together)?(?: in (?:a|the) bowl)?$/);
    const saladCount = toss.filter(ingredient => saladVegetables.has(ingredient)).length;
    if (saladCount >= 2 && toss.every(ingredient => saladVegetables.has(ingredient) || saladSeasonings.has(ingredient))) {
        return "toss-vegetables";
    }

    const cut = matchingIngredients(text,
        /^หั่น(.+?)(?:เป็นชิ้น(?:พอดีคำ)?)?$/,
        /^(?:chop|cut) (.+?)(?: into (?:bite-sized )?(?:pieces|chunks))?$/);
    if (cut.length && cut.every(ingredient => cutVegetables.has(ingredient))) return "cut-vegetables";

    const stir = matchingIngredients(text,
        /^ผัด(?:กลับ)?(.+?)(?:ในกระทะ(?:เดิม)?(?:ด้วยน้ำมัน(?:พืช|มะกอก)?)?)?(?:ให้สุกทั่วถึง|ให้เข้ากัน)?$/,
        /^stir[- ]fry (.+?)(?: in (?:a|the|the same) (?:pan|wok))?(?: until (?:cooked through|combined))?$/);
    if (stir.length && stir.every(ingredient => panVegetables.has(ingredient))) return "stir-turn-vegetables";

    return null;
}

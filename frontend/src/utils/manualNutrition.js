export const manualNutrients = ["calories", "protein_g", "carbs_g", "fat_g"];
const displayDecimal = new Intl.NumberFormat("en-US", { useGrouping: false, maximumSignificantDigits: 21 });

export function manualNutritionDraft(label) {
    const draft = {
        kind: label?.basis.kind ?? "100g",
        servingQuantity: label?.basis.quantity == null ? "" : displayDecimal.format(label.basis.quantity),
        servingUnit: label?.basis.unit ?? "g",
    };
    for (const key of manualNutrients) {
        draft[key] = label?.[key] == null ? "" : displayDecimal.format(label[key]);
    }
    return draft;
}

function parseDecimal(value, minimum) {
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) return NaN;
    const number = Number(value);
    return number >= minimum && number <= 100000 ? number : NaN;
}

export function parseManualNutrition(draft) {
    const nutrients = {};
    for (const key of manualNutrients) {
        const raw = draft[key].trim();
        nutrients[key] = raw ? parseDecimal(raw, 0) : null;
        if (Number.isNaN(nutrients[key])) return { error: "nutrientRange" };
    }
    if (manualNutrients.every(key => nutrients[key] === null)) return { value: undefined };

    const basis = { kind: draft.kind };
    if (draft.kind === "serving") {
        basis.quantity = parseDecimal(draft.servingQuantity.trim(), 0.001);
        basis.unit = draft.servingUnit;
        if (Number.isNaN(basis.quantity) || !["g", "ml"].includes(basis.unit)) return { error: "servingRange" };
    } else if (!["100g", "100ml"].includes(draft.kind)) {
        return { error: "invalidBasis" };
    }
    return { value: { basis, ...nutrients } };
}

export function sameManualNutrition(value, saved) {
    if (!value || !saved) return false;
    return value.basis.kind === saved.basis.kind
        && value.basis.quantity === saved.basis.quantity
        && value.basis.unit === saved.basis.unit
        && manualNutrients.every(key => value[key] === saved[key]);
}

export const manualNutritionCopy = {
    en: {
        title: "Enter nutrition from the label",
        editTitle: "Edit nutrition from the label",
        optional: "Optional",
        source: "Label you entered",
        instructions: "Copy the values for the product as you use it, such as powder before mixing. Leave values blank if the label leaves them out.",
        partial: "All four values are needed to calculate recipes with this label.",
        basis: "Nutrition basis on the label",
        "100g": "Per 100 g",
        "100ml": "Per 100 ml",
        serving: "Per serving",
        servingBasis: (quantity, unit) => `Per serving (${quantity} ${unit})`,
        servingSize: "One serving on the label",
        servingUnit: "Serving size unit",
        g: "g",
        ml: "ml",
        calories: "Energy (kcal)",
        protein_g: "Protein (g)",
        carbs_g: "Total carbohydrates (g)",
        fat_g: "Fat (g)",
        missing: "No data",
        pending: "Confirm this label again before it can be used in recipes.",
        productChange: "Saving the updated product details pauses the label until you confirm it.",
        confirm: "I confirm this label is for this product.",
        confirmProductChange: "I confirm this label is for the product with the updated details.",
        confirmRequired: "Confirm the label is for this product before saving it.",
        remove: "Remove label",
        removing: "Saving will remove this label.",
        undo: "Undo removal",
        nutrientRange: "Enter numbers from 0 to 100,000 for nutrients, or leave them blank.",
        servingRange: "Enter a serving size from 0.001 to 100,000 g or ml.",
        invalidBasis: "Choose the nutrition basis printed on the label.",
        emptyLabel: "Enter at least one nutrient value or remove the label.",
        conflict: "The saved label changed while you were editing. Your draft is still here.",
        loadLatest: "Load saved label",
        loadingLatest: "Loading saved label…",
        loadError: "Could not load the saved label. Try again.",
        latestTitle: name => `Latest saved label for ${name}`,
        latestMissing: "There is no saved label for this item.",
        identityChanged: "The product details changed while you were editing.",
        reviewProduct: "I’ve reviewed the updated product details.",
        keepDraft: "Keep my draft",
        keepRemoval: "Keep my removal",
        useLatest: "Use saved label",
    },
    th: {
        title: "กรอกข้อมูลจากฉลาก",
        editTitle: "แก้ไขข้อมูลจากฉลาก",
        optional: "ไม่บังคับ",
        source: "ฉลากที่คุณกรอก",
        instructions: "กรอกค่าตามฉลากของสินค้าในสภาพที่นำไปใช้ เช่น ผงก่อนชง หากฉลากไม่ระบุค่าให้เว้นช่องนั้นไว้",
        partial: "ต้องกรอกครบทั้ง 4 ค่า จึงจะใช้ข้อมูลจากฉลากนี้คำนวณสูตรได้",
        basis: "ฐานปริมาณที่ระบุบนฉลาก",
        "100g": "ต่อ 100 กรัม",
        "100ml": "ต่อ 100 มล.",
        serving: "ต่อหนึ่งหน่วยบริโภค",
        servingBasis: (quantity, unit) => `ต่อหนึ่งหน่วยบริโภค (${quantity} ${unit})`,
        servingSize: "ขนาดหนึ่งหน่วยบริโภคบนฉลาก",
        servingUnit: "หน่วยของขนาดบริโภค",
        g: "กรัม",
        ml: "มล.",
        calories: "พลังงาน (kcal)",
        protein_g: "โปรตีน (กรัม)",
        carbs_g: "คาร์โบไฮเดรตทั้งหมด (กรัม)",
        fat_g: "ไขมัน (กรัม)",
        missing: "ไม่มีข้อมูล",
        pending: "ยืนยันฉลากนี้อีกครั้งก่อนนำไปใช้คำนวณสูตร",
        productChange: "เมื่อบันทึกรายละเอียดสินค้าใหม่ ระบบจะพักฉลากไว้จนกว่าคุณจะยืนยัน",
        confirm: "ฉันยืนยันว่าฉลากนี้เป็นของสินค้าชิ้นนี้",
        confirmProductChange: "ฉันยืนยันว่าฉลากนี้เป็นของสินค้าตามรายละเอียดที่แก้ไข",
        confirmRequired: "กรุณายืนยันว่าฉลากนี้เป็นของสินค้าชิ้นนี้ก่อนบันทึก",
        remove: "นำฉลากออก",
        removing: "ระบบจะนำฉลากนี้ออกเมื่อบันทึก",
        undo: "ยกเลิกการนำฉลากออก",
        nutrientRange: "กรุณาระบุค่าสารอาหารระหว่าง 0–100,000 หรือเว้นช่องที่ไม่มีข้อมูล",
        servingRange: "กรอกขนาดหนึ่งหน่วยบริโภคตั้งแต่ 0.001 ถึง 100,000 กรัมหรือมล.",
        invalidBasis: "เลือกฐานปริมาณตามที่ระบุบนฉลาก",
        emptyLabel: "กรอกค่าสารอาหารอย่างน้อยหนึ่งค่า หรือนำฉลากออก",
        conflict: "ฉลากที่บันทึกไว้เปลี่ยนระหว่างที่คุณแก้ไข ข้อมูลที่กำลังกรอกยังอยู่",
        loadLatest: "โหลดฉลากที่บันทึกไว้",
        loadingLatest: "กำลังโหลดฉลากที่บันทึกไว้…",
        loadError: "โหลดฉลากที่บันทึกไว้ไม่สำเร็จ กรุณาลองอีกครั้ง",
        latestTitle: name => `ฉลากที่บันทึกล่าสุดของ ${name}`,
        latestMissing: "รายการนี้ยังไม่มีฉลากที่บันทึกไว้",
        identityChanged: "รายละเอียดสินค้าเปลี่ยนระหว่างที่คุณแก้ไข",
        reviewProduct: "ฉันตรวจสอบรายละเอียดสินค้าล่าสุดแล้ว",
        keepDraft: "เก็บข้อมูลที่ฉันกำลังกรอก",
        keepRemoval: "นำฉลากออกตามเดิม",
        useLatest: "ใช้ฉลากที่บันทึกไว้",
    },
};

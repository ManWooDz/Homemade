export const issueLabels = {
    catalog_ingredient_unavailable: ["เลือกวัตถุดิบที่ใช้งานได้", "Choose an available ingredient"],
    imported_ingredient_needs_review: ["ทวนข้อความต้นทางแล้วระบุปริมาณและหน่วยหรือหมายเหตุที่ตรวจแล้ว", "Review the source text and enter a quantity and unit or a verified note"],
    unsupported_ingredient_unit: ["เลือกหน่วยที่วัตถุดิบนี้รองรับ", "Choose a supported unit"],
    missing_quantity: ["เพิ่มปริมาณและหน่วยหรือหมายเหตุ", "Enter a quantity and unit or a note"],
    unit_without_amount: ["ระบุปริมาณหรือล้างหน่วย", "Enter a quantity or clear the unit"],
};

export const fieldLabels = {
    servings: ["จำนวนเสิร์ฟ", "Servings"],
    servings_evidence: ["ที่มาและหลักฐานจำนวนเสิร์ฟ", "Serving count basis and evidence"],
    source_ref: ["แหล่งอ้างอิงสูตร", "Recipe source"],
    instructions: ["ขั้นตอนการทำ", "Instructions"],
    ingredients: ["เพิ่มวัตถุดิบ", "Add ingredients"],
};

export function filterDrafts(items, query, filter) {
    const text = query.trim().toLowerCase();
    return items.filter(item => {
        if (!item.name.toLowerCase().includes(text) && !String(item.id).includes(text)) return false;
        if (!filter || filter === item.state) return true;
        if (filter === "servings") return item.fields.some(key => key.startsWith("servings"));
        if (filter === "quantity") return item.counts.notes > 0 || Object.keys(item.rows).some(
            code => code !== "catalog_ingredient_unavailable");
        return Boolean(item.rows[filter]?.length);
    }).sort((a, b) => a.id - b.id);
}

export function draftTarget(item, filter) {
    if (filter === "servings") return item.fields.find(key => key.startsWith("servings"));
    if (filter === "quantity") {
        const rows = Object.entries(item.rows).filter(([key]) => key !== "catalog_ingredient_unavailable")
            .flatMap(([, positions]) => positions);
        return rows.length ? "row-" + Math.min(...rows) : "summary";
    }
    const positions = item.rows[filter] ?? Object.values(item.rows).flat();
    if (positions.length) return "row-" + Math.min(...positions);
    return item.fields[0] ?? "summary";
}

export function draftRowIssues(row, index, check) {
    if (check) return Object.keys(check.rows).filter(key => check.rows[key].includes(index + 1));
    const issues = [];
    if (!row.catalog_ingredient_id) issues.push("catalog_ingredient_unavailable");
    const note = row.note?.trim();
    if (note?.startsWith("ข้อความต้นทาง: ")) issues.push("imported_ingredient_needs_review");
    if (row.amount == null || row.amount === "") {
        if (!note) issues.push("missing_quantity");
        if (row.unit) issues.push("unit_without_amount");
    } else if (!row.unit) issues.push("unsupported_ingredient_unit");
    return issues;
}

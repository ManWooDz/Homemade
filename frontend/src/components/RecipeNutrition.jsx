import { useLocale } from "../context/LocaleContext";
import { ChevronDown } from "lucide-react";
import { NUTRITION_TARGET_FIELDS, nutritionTargetBoundsLabel } from "../utils/cookingPreferences";
import { formatIngredientName } from "../utils/translations";

const MACROS = [
    ["calories", "แคลอรี่", "kcal"],
    ["carbs_g", "คาร์โบไฮเดรต", "g", "bg-[#e4fbec]"],
    ["protein_g", "โปรตีน", "g", "bg-[#eaf3ff]"],
    ["fat_g", "ไขมัน", "g", "bg-[#fffad8]"],
];
const EXTRAS = [["sugar_g", "น้ำตาล", "g"], ["sodium_mg", "โซเดียม", "mg"], ["fiber_g", "ใยอาหาร", "g"], ["vitamin_c_mg", "วิตามินซี", "mg"]];
const hasValue = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0;
const BASE_REASONS = {
    inputs_incomplete: "ข้อมูลปริมาณ จำนวนที่ หรือโภชนาการวัตถุดิบไม่ครบ จึงยังคำนวณไม่ได้",
    source_unverified: "แหล่งข้อมูลของวัตถุดิบบางรายการยังไม่ผ่านการยืนยัน",
    proxy_composition: "วัตถุดิบบางรายการใช้ข้อมูลโภชนาการของวัตถุดิบใกล้เคียง",
    derived_macros: "สารอาหารบางค่าได้จากการคำนวณเพิ่มเติมในชุดข้อมูล",
    constant_unverified: "วัตถุดิบบางรายการใช้ค่าคงที่ที่ยังไม่ยืนยันแหล่งข้อมูล",
};
const CATALOG_REASONS = {
    quantity_to_taste: "ผลคำนวณยังไม่รวม {name} ที่เติมตามชอบ",
    quantity_unresolved: "ยังใช้ปริมาณของ {name} คำนวณไม่ได้",
    composition_unavailable: "ยังไม่มีข้อมูลโภชนาการอ้างอิงสำหรับ {name}",
    portion_unverified: "การแปลงหน่วยของ {name} ยังใช้ค่าประมาณ",
    macro_incomplete: "ข้อมูลสารอาหารหลักของ {name} ยังไม่ครบ",
};
const INGREDIENT_SOURCES = {
    product_label: "ฉลากสินค้า", manual_product_label: "ฉลากที่คุณกรอก",
    llm_estimate: "ค่าประมาณจาก AI", unresolved: "ยังหาแหล่งข้อมูลไม่ได้",
    hardcoded_zero: "ค่าคงที่โดยประมาณ", INMU: "INMU", USDA: "USDA",
};
const INGREDIENT_STATUSES = { calculated: "คำนวณแล้ว", estimated: "ยังมีค่าประมาณ", incomplete: "ข้อมูลไม่ครบ" };
const INGREDIENT_REASONS = {
    ...BASE_REASONS,
    assumed_raw_potato_weight: "ใช้ข้อมูลมันฝรั่งดิบโดยสมมติว่าชั่งก่อนปรุง",
    quantity_unresolved: "ยังแปลงปริมาณในสูตรเป็นหน่วยที่ใช้คำนวณไม่ได้",
    quantity_conversion_unverified: "ใช้การแปลงปริมาณโดยประมาณ",
    unsupported_nutrition_basis: "ฐานปริมาณของแหล่งข้อมูลยังใช้คำนวณรายการนี้ไม่ได้",
    macro_incomplete: "ข้อมูลสารอาหารหลักไม่ครบ",
    composition_unavailable: "ยังไม่มีค่าประมาณโภชนาการที่ใช้ได้",
    composition_estimated: "ใช้ค่าโภชนาการที่ AI ประมาณจากวัตถุดิบ",
    product_label_unavailable: "ไม่มีข้อมูลฉลากที่ใช้คำนวณได้",
    product_label_incomplete: "ข้อมูลสารอาหารบนฉลากไม่ครบ",
    product_quantity_unresolved: "ปริมาณในสูตรไม่ชัดเจนพอที่จะใช้ข้อมูลฉลาก",
    product_conversion_unavailable: "ไม่มีหลักฐานแปลงหน่วยของสินค้านี้",
    product_label_conflict: "ข้อมูลฉลากของสินค้านี้ขัดกัน",
    product_legacy_basis: "ข้อมูลบาร์โค้ดเดิมไม่ได้ระบุฐานปริมาณชัดเจน",
    product_relink_required: "ต้องสแกนยืนยันสินค้านี้อีกครั้ง",
    manual_label_incomplete: "สารอาหารบนฉลากที่คุณกรอกยังไม่ครบ",
    manual_label_unit_mismatch: "หน่วยปริมาณในสูตรเทียบกับหน่วยของฉลากที่คุณกรอกไม่ได้",
    manual_label_quantity_unresolved: "ปริมาณในสูตรไม่ชัดเจนพอที่จะใช้ฉลากที่คุณกรอก",
    manual_label_reconfirm: "ยืนยันฉลากที่คุณกรอกอีกครั้งใน My Fridge",
    manual_label_unverified: "ข้อมูลจากฉลากที่คุณกรอกยังไม่ได้รับการตรวจยืนยัน",
    selected_catalog_unavailable: "วัตถุดิบกลางที่เลือกยังไม่มีข้อมูลโภชนาการที่ใช้ได้",
    selected_manual_unavailable: "ยังไม่มีข้อมูลโภชนาการที่คุณกรอกสำหรับรายการนี้",
};
const quantityLabel = (unit, locale) => unit === "ml" ? (locale === "en" ? "mL" : "มล.") : (locale === "en" ? "g" : "กรัม");
const TARGET_STATUS_LABELS = { met: "เข้าเป้า", outside: "นอกเป้า", insufficient_data: "ข้อมูลไม่พอ" };
const TARGET_STATUS_STYLES = { met: "bg-emerald-50 text-emerald-800", outside: "bg-amber-50 text-amber-900", insufficient_data: "bg-gray-100 text-gray-700" };

function TargetStatus({ status, t }) {
    const key = Object.hasOwn(TARGET_STATUS_LABELS, status) ? status : "insufficient_data";
    return <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${TARGET_STATUS_STYLES[key]}`}>{t(TARGET_STATUS_LABELS[key])}</span>;
}

function NutritionTargetResults({ results, unconfirmedTargets, locale, t }) {
    const rows = NUTRITION_TARGET_FIELDS.filter(([key]) => results?.targets?.[key] || unconfirmedTargets?.[key]);
    if (!rows.length) return null;
    const numbers = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
    const metCount = rows.filter(([key]) => results?.targets?.[key]?.status === "met").length;
    return <div className="mb-4 rounded-2xl border border-gray-200 px-4 text-sm text-gray-700">
        <div className="py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-semibold text-gray-900">{t("เป้าต่อเสิร์ฟ")}</h4>
                {rows.length > 1 && <span>{t("ผ่าน {met} จาก {total} เป้า", { met: metCount, total: rows.length })}</span>}
            </div>
            {unconfirmedTargets && <p className="mt-2">{t("ระบบยังไม่ได้ส่งผลเปรียบเทียบกับเป้าหมาย")}</p>}
        </div>
        <ul className="divide-y divide-gray-200 border-t border-gray-200">
            {rows.map(([key, label, unit]) => {
                const result = results?.targets?.[key];
                const bounds = result ?? unconfirmedTargets[key];
                const format = value => `${numbers.format(value)} ${t(unit)}`;
                const hasActual = (result?.status === "outside" || result?.status === "met") && hasValue(result.actual);
                const below = result?.min != null && result.actual < result.min;
                const missing = result?.status === "insufficient_data" && Array.isArray(result.missing_ingredients)
                    ? result.missing_ingredients.map(name => formatIngredientName(name, locale)) : [];
                return <li key={key} className="space-y-1 py-3 wrap-anywhere">
                    <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-gray-900">{t(label)}</p>
                        <TargetStatus status={result?.status} t={t} />
                        {result?.source === "ai_estimate" && <span className="rounded-full bg-purple-50 px-2.5 py-1 text-xs font-semibold text-purple-800">{t("ประมาณจาก AI")}</span>}
                    </div>
                    <p>{nutritionTargetBoundsLabel(bounds, format, t)}</p>
                    {hasActual && <p>{t("คำนวณได้: {amount}", { amount: format(result.actual) })}</p>}
                    {hasActual && result.status === "outside" && hasValue(result.distance) && <p>{t(
                        below ? "ต่ำกว่าเป้า {amount}" : "สูงกว่าเป้า {amount}", {
                            amount: result.distance > 0 && result.distance < 0.001 ? `<${format(0.001)}` : format(result.distance),
                        })}</p>}
                    {missing.length > 0 && <p>{t("ข้อมูลที่ยังขาด: {names}", { names: missing.join(", ") })}</p>}
                </li>;
            })}
        </ul>
    </div>;
}

export default function RecipeNutrition({ recipe, compact = false }) {
    const { t, locale } = useLocale();
    const nutrition = recipe.nutrition;
    const computed = recipe.computed_nutrition;
    const estimate = recipe.llm_estimated_nutrition;
    const target = recipe.protein_target_result;
    const targetRows = [["protein_g", "โปรตีน"], ["carbs_g", "คาร์โบไฮเดรต"], ["fat_g", "ไขมัน"]]
        .map(([key, label]) => [key, label, recipe.macro_target_results?.[key] ?? (key === "protein_g" ? target : null)])
        .filter(([, , result]) => hasValue(result?.target_g_per_serving));
    const ingredientEvidence = Array.isArray(recipe.nutrition_ingredient_evidence)
        ? recipe.nutrition_ingredient_evidence.filter((item) => item && typeof item === "object") : [];
    const baseCalculation = recipe.nutrition_origin === "base_calculation";
    const baseReasons = Array.isArray(recipe.nutrition_calculation_reasons)
        ? [...new Set(recipe.nutrition_calculation_reasons)].filter(reason => typeof reason === "string") : [];
    const namedReasons = baseReasons.flatMap(reason => {
        const separator = reason.indexOf(": ");
        if (separator === -1) return [];
        const code = reason.slice(0, separator);
        return Object.hasOwn(CATALOG_REASONS, code)
            ? [{ code, reason, name: reason.slice(separator + 2) }] : [];
    });
    const selectedSources = recipe.nutrition_uses_selected_sources === true;
    const unavailable = (baseCalculation || selectedSources) && !nutrition;
    const partial = recipe.nutrition_partially_estimated === true;
    const partialExplanation = selectedSources
        ? "ตัวเลขใช้แหล่งโภชนาการที่เลือกในตู้เย็น รายการที่ข้อมูลไม่พอจะแสดงเป็นขีด"
        : ingredientEvidence.some(({ source }) => source === "manual_product_label")
        ? "ตัวเลขหลักเป็นค่าประมาณของ AI รายละเอียดการคำนวณรวมฉลากที่คุณกรอกซึ่งยังไม่ได้ตรวจยืนยัน"
        : "ตัวเลขหลักเป็นค่าประมาณของ AI ผลคำนวณยังไม่ผ่านเงื่อนไขข้อมูลครบถ้วน";
    const calculated = recipe.nutrition_partially_estimated === false && computed && MACROS.every(([key]) => hasValue(computed[key]));
    const hasProductLabel = ingredientEvidence.some(({ source }) => source === "product_label");
    const hasOtherSource = ingredientEvidence.some(({ source }) => source !== "product_label");
    let calculatedStatus = "คำนวณจากฐานข้อมูล";
    let calculatedTitle = "ผลคำนวณจากฐานข้อมูล";
    if (hasProductLabel && hasOtherSource) {
        calculatedStatus = "คำนวณจากฉลากสินค้าและฐานข้อมูล";
        calculatedTitle = "ผลคำนวณจากฉลากสินค้าและฐานข้อมูล";
    } else if (hasProductLabel) {
        calculatedStatus = "คำนวณจากฉลากสินค้า";
        calculatedTitle = "ผลคำนวณจากฉลากสินค้า";
    }
    const status = unavailable ? "ยังคำนวณไม่ได้" : calculated ? calculatedStatus : baseCalculation || selectedSources ? "คำนวณแล้ว แต่ข้อมูลยังมีข้อจำกัด" : partial ? "ยังมีค่าประมาณ" : "ไม่ระบุวิธีคำนวณ";
    const format = (value, unit) => hasValue(value)
        ? `${new Intl.NumberFormat(locale === "en" ? "en-US" : "th-TH", { maximumFractionDigits: 1 }).format(value)} ${t(unit)}`
        : "—";
    const basis = (data) => data?.basis === "per_serving" ? t("ต่อ 1 ที่") : t("ไม่ระบุฐานปริมาณ");
    return (
        <section className="recipe-nutrition mb-6" aria-label={t("Nutrition")}>
            <h3 className="text-xl font-bold text-gray-900 mb-3">{t("Nutrition")}</h3>
            <NutritionTargetResults results={recipe.nutrition_target_results} unconfirmedTargets={recipe._unconfirmedNutritionTargets} locale={locale} t={t} />
            {targetRows.length > 0 && <div className="mb-4 divide-y divide-gray-200 rounded-2xl border border-gray-200 px-4 text-sm text-gray-700">
                {targetRows.map(([key, label, result]) => {
                    const legacy = key === "protein_g" && !recipe.macro_target_results;
                    const canCompare = (result.status === "calculated" || result.status === "estimated")
                        && hasValue(result.computed_g_per_serving) && Number.isFinite(result.difference_g_per_serving);
                    const amount = format(result.target_g_per_serving, "g");
                    const computedLabel = legacy
                        ? (result.status === "estimated" ? "โปรตีนโดยประมาณ: {amount}" : "โปรตีนที่คำนวณได้: {amount}")
                        : (result.status === "estimated" ? "โดยประมาณ: {amount}" : "คำนวณได้: {amount}");
                    return <div key={key} className="py-3">
                        <p className="font-semibold text-gray-900">{legacy ? t("เป้าโปรตีนต่อเสิร์ฟ: {amount}", { amount })
                            : t("เป้า{nutrient}ต่อเสิร์ฟ: {amount}", { nutrient: t(label), amount })}</p>
                        {canCompare ? <>
                            <p>{t(computedLabel, { amount: format(result.computed_g_per_serving, "g") })}</p>
                            <p>{t(result.difference_g_per_serving > 0 ? "สูงกว่าเป้า {amount}" : result.difference_g_per_serving < 0 ? "ต่ำกว่าเป้า {amount}" : "ส่วนต่างจากเป้า {amount}", { amount: format(Math.abs(result.difference_g_per_serving), "g") })}</p>
                        </> : <p>{t(legacy ? "ข้อมูลโปรตีนไม่พอสำหรับเปรียบเทียบ" : "ข้อมูลไม่พอสำหรับเปรียบเทียบ")}</p>}
                    </div>;
                })}
            </div>}
            <div className="mb-4 border-b border-gray-200 pb-3 text-sm text-gray-700">
                <p className="font-semibold text-gray-900">{t(status)}</p>
                <p className="mt-1">{t(baseCalculation
                    ? unavailable
                        ? "ต้องมีปริมาณวัตถุดิบ จำนวนที่ และข้อมูลสารอาหารครบก่อนคำนวณ ไม่ใช้ค่า AI เดิมแทน"
                        : "คำนวณใหม่จากปริมาณวัตถุดิบในสูตรและจำนวนที่ ไม่ใช้ค่าโภชนาการเดิม"
                    : calculated
                    ? "ใช้ผลคำนวณจากวัตถุดิบและปริมาณในสูตร ค่าจริงอาจต่างตามวิธีปรุง"
                    : partial
                        ? partialExplanation
                        : "รายการนี้ไม่มีสถานะยืนยันแหล่งคำนวณ จึงยังยืนยันความครบถ้วนไม่ได้")}</p>
                {!compact && <p className="mt-2 font-medium">{basis(nutrition)}</p>}
                {baseCalculation && namedReasons.filter(({ code }) => code === "quantity_to_taste").map(({ code, reason, name }) => (
                    <p className="mt-1" key={reason}>{t(CATALOG_REASONS[code], { name })}</p>
                ))}
                {MACROS.some(([key]) => !hasValue(nutrition?.[key])) && <p className="mt-1">{t("เครื่องหมาย — หมายถึงไม่มีข้อมูล ไม่ใช่ศูนย์")}</p>}
            </div>
            <div className="recipe-calorie-summary bg-[#FFF4F1] rounded-3xl p-5 mb-3">
                <div>
                <p className="text-3xl font-semibold text-gray-900 tabular-nums break-words">{format(nutrition?.calories, "kcal")}</p>
                <p className="recipe-calorie-label text-sm text-gray-700 mt-1">{t("แคลอรี่")}</p>
                </div>
                {compact && <p className="recipe-calorie-basis">{basis(nutrition)}</p>}
            </div>
            <div className="grid grid-cols-3 gap-2">
                {MACROS.slice(1).map(([key, label, unit, color]) => (
                    <div key={key} data-nutrient={key} className={`recipe-macro-tile ${color} rounded-3xl px-2 py-4 text-center min-w-0`}>
                        <p className="text-lg font-bold text-gray-900 tabular-nums break-words">{format(nutrition?.[key], unit)}</p>
                        <p className="recipe-macro-label text-xs text-gray-700 mt-1">{t(key === "carbs_g" ? "คาร์บ" : label)}</p>
                    </div>
                ))}
            </div>
            {EXTRAS.some(([key]) => hasValue(nutrition?.[key])) && <dl className="mt-4 space-y-2 text-sm">
                {EXTRAS.filter(([key]) => hasValue(nutrition?.[key])).map(([key, label, unit]) => <div className="flex justify-between gap-3" key={key}><dt>{t(label)}</dt><dd className="tabular-nums">{format(nutrition[key], unit)}</dd></div>)}
            </dl>}
            <details className="group mt-4 border-t border-gray-200 pt-2">
                <summary className="min-h-11 flex items-center justify-between gap-2 cursor-pointer text-sm font-semibold text-gray-900 rounded-lg focus-visible:outline-2 focus-visible:outline-[#EF5A3A]">{t("ดูรายละเอียดการคำนวณ")}<ChevronDown aria-hidden="true" className="w-4 h-4 shrink-0 group-open:rotate-180" /></summary>
                <div className="pb-2 text-sm text-gray-700 space-y-4">
                    {[ [computed, calculated ? calculatedTitle : "ผลคำนวณที่ยังไม่ยืนยันความครบถ้วน"], [estimate, "ค่าประมาณจาก AI"] ].filter(([data]) => data).map(([data, title]) => (
                        <div key={title}>
                            <h4 className="font-semibold text-gray-900">{t(title)}</h4>
                            <p className="mb-2">{basis(data)}</p>
                            <dl className="space-y-1">{MACROS.map(([key, label, unit]) => <div key={key} className="flex justify-between gap-3"><dt>{t(label)}</dt><dd className="tabular-nums">{format(data[key], unit)}</dd></div>)}</dl>
                        </div>
                    ))}
                    {!computed && <p>{t("ไม่มีผลคำนวณจากฐานข้อมูลให้เปรียบเทียบ")}</p>}
                    {baseCalculation ? <>
                        {baseReasons.length > 0 && <ul className="list-disc pl-5 space-y-1">
                            {baseReasons.filter(code => Object.hasOwn(BASE_REASONS, code)).map(code => <li key={code}>{t(BASE_REASONS[code])}</li>)}
                            {namedReasons.filter(({ code }) => code !== "quantity_to_taste").map(({ code, reason, name }) => <li key={reason}>{t(CATALOG_REASONS[code], { name })}</li>)}
                        </ul>}
                        <p>{t("เป็นผลรวมสารอาหารจากวัตถุดิบ ยังไม่ปรับการสูญเสียจากการปรุงหรือการดูดซับน้ำมัน")}</p>
                    </> : ingredientEvidence.length ? <div>
                        <h4 className="mb-1 text-base font-semibold text-gray-900">{t("แหล่งข้อมูลรายวัตถุดิบ")}</h4>
                        <ul className="divide-y divide-gray-200">
                            {ingredientEvidence.map((item, index) => {
                                const manualLabel = item.source === "manual_product_label";
                                const productLabel = item.source === "product_label";
                                const labelBasis = manualLabel && item.basis?.kind === "serving"
                                    ? "ฉลากต่อหนึ่งหน่วยบริโภค ({quantity})" : "ฉลากต่อ {quantity}";
                                return <li key={index} className="py-3 wrap-anywhere">
                                    <p className="text-base font-medium leading-snug text-gray-900">{item.raw || item.ingredient}</p>
                                    <p className="mt-1 text-xs leading-relaxed text-gray-700">
                                        {t(Object.hasOwn(INGREDIENT_SOURCES, item.source) ? INGREDIENT_SOURCES[item.source] : "แหล่งข้อมูลทั่วไป")}
                                        {!manualLabel && typeof item.source_ref === "string" && ` ${t("เลขที่ {ref}", { ref: item.source_ref })}`}</p>
                                    <details className="group/source">
                                    <summary className="flex min-h-11 w-fit cursor-pointer items-center gap-2 rounded-lg text-xs font-semibold text-[#9F351F] focus-visible:outline-2 focus-visible:outline-[#B93E25]">
                                        {t("รายละเอียดแหล่งข้อมูล")}
                                        <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open/source:rotate-180" />
                                    </summary>
                                    <div className="space-y-2 rounded-xl bg-gray-50 px-3 py-2.5 text-xs leading-relaxed">
                                    {Object.hasOwn(INGREDIENT_STATUSES, item.status) && <p>{t(INGREDIENT_STATUSES[item.status])}</p>}
                                    {item.product_name && <p>{item.product_name}</p>}
                                    {productLabel && item.label_source === "manufacturer" && <p>{t("ข้อมูลจากผู้ผลิต")}</p>}
                                    {(manualLabel || productLabel) && <>
                                        {hasValue(item.basis?.quantity) && <p>{t(labelBasis, { quantity: `${item.basis.quantity} ${quantityLabel(item.basis.unit, locale)}` })}</p>}
                                        {hasValue(item.converted_quantity?.amount) && <p>{t("ปริมาณในสูตร {quantity}", { quantity: `${item.converted_quantity.amount} ${quantityLabel(item.converted_quantity.unit, locale)}` })}</p>}
                                    </>}
                                    {productLabel && <>
                                        {item.method === "reviewed_product_conversion" && <p>{t("แปลงหน่วยตามหลักฐานของสินค้า")}</p>}
                                        {typeof item.conversion_evidence?.source_url === "string" && item.conversion_evidence.source_url.startsWith("https://") &&
                                            <a href={item.conversion_evidence.source_url} target="_blank" rel="noreferrer" className="underline underline-offset-2">{t("แหล่งอ้างอิงการแปลงหน่วย")}</a>}
                                    </>}
                                    {manualLabel && MACROS.some(([key]) => hasValue(item.contribution?.[key])) && <>
                                        <p className="mt-2 font-medium">{t("สารอาหารที่วัตถุดิบนี้ให้กับสูตร")}</p>
                                        <dl className="space-y-1">{MACROS.map(([key, label, unit]) =>
                                            <div key={key} className="flex justify-between gap-3">
                                                <dt>{t(label)}</dt><dd className="tabular-nums">{format(item.contribution[key], unit)}</dd>
                                            </div>
                                        )}</dl>
                                    </>}
                                    {[...new Set([item.reason, item.manual_label_reason])].filter(reason => Object.hasOwn(INGREDIENT_REASONS, reason))
                                        .map(reason => <p key={reason}>{t(INGREDIENT_REASONS[reason])}</p>)}
                                    </div>
                                    </details>
                                </li>;
                            })}
                        </ul>
                    </div> : <p>{t("ระบบไม่ได้บันทึกเหตุผลหรือแหล่งข้อมูลรายวัตถุดิบไว้ในรายการนี้")}</p>}
                </div>
            </details>
        </section>
    );
}

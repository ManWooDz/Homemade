import { useEffect, useId, useRef, useState } from "react";
import { AdminSearchInput, AdminStatus } from "./AdminLayout";
import { button, field, errorText, primary, useAdminResource } from "./adminCatalogApi";

export function CatalogStatus({ status, copy }) {
    const labels = {
        active: ["ใช้งานอยู่", "Active"], pending_retirement: ["รอปิดใช้", "Pending retirement"],
        inactive: ["ปิดใช้งานแล้ว", "Inactive"], draft: ["ฉบับร่าง", "Draft"],
        published: ["เผยแพร่แล้ว", "Published"], disabled: ["ปิดใช้งานแล้ว", "Disabled"],
        verified: ["ยืนยันแล้ว", "Verified"], review: ["รอตรวจ", "Needs review"],
    };
    const tone = ["active", "published", "verified"].includes(status) ? "success"
        : ["pending_retirement", "review"].includes(status) ? "warning" : "neutral";
    return <AdminStatus tone={tone}>{copy(...(labels[status] ?? [status, status]))}</AdminStatus>;
}

export function Field({ label, children }) {
    return <label className="block min-w-0 space-y-1.5">
        <span className="block text-sm font-semibold">{label}</span>
        {children}
    </label>;
}

export function ResourceFeedback({ resource, copy }) {
    if (resource.pending) return <p role="status" className="text-sm text-gray-600">{copy("กำลังโหลด…", "Loading…")}</p>;
    if (!resource.error) return null;
    return <div className="space-y-2">
        <p role="alert" className="text-sm text-red-800">{errorText(resource.error, copy)}</p>
        <button type="button" className={button} onClick={resource.reload}>{copy("ลองอีกครั้ง", "Try again")}</button>
    </div>;
}

export function SearchForm({ label, copy, onSearch, focusOnMount = false }) {
    const [query, setQuery] = useState("");
    const inputRef = useRef(null);
    useEffect(() => {
        if (focusOnMount) inputRef.current?.focus();
    }, [focusOnMount]);
    return <div className="admin-search-form">
        <div className="admin-search-actions">
            <div className="min-w-0 flex-1">
                <Field label={label}>
                    <AdminSearchInput ref={inputRef} maxLength={200} className={field} value={query} onChange={event => setQuery(event.target.value)}
                        onKeyDown={event => { if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); onSearch(query.trim()); } }} />
                </Field>
            </div>
            <button type="button" className={button} onClick={() => onSearch(query.trim())}>{copy("ค้นหา", "Search")}</button>
        </div>
    </div>;
}

export function NutritionFacts({ item, copy }) {
    const missing = copy("ไม่มีข้อมูล", "No data");
    if (!item) return <p className="text-sm text-gray-600">{copy("ยังไม่มีข้อมูลโภชนาการอ้างอิง", "No reference nutrition data")}</p>;
    const volumeBasis = item.basis === "100ml";
    const lightSoySauce = item.source === "INMU" && item.source_ref === "N134" && volumeBasis;
    const fields = [
        [copy("ชื่อในฐานข้อมูล", "Reference name"), item.name],
        [copy("ฐานปริมาณ", "Nutrition basis"), volumeBasis ? copy("100 มล.", "100 mL") : item.basis],
        [copy("พลังงาน (kcal)", "Energy (kcal)"), item.calories],
        [copy("โปรตีน (g)", "Protein (g)"), item.protein_g],
        [lightSoySauce ? copy("คาร์บที่ใช้ได้ (g)", "Available carbohydrate (g)") : copy("คาร์โบไฮเดรต (g)", "Carbohydrate (g)"), item.carbs_g],
        [copy("ไขมัน (g)", "Fat (g)"), item.fat_g],
        [copy("แหล่งข้อมูล", "Source"), item.source],
        [copy("แหล่งอ้างอิง", "Reference"), item.source_ref],
    ];
    return <div className="space-y-2">
        {volumeBasis && <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900">
            {lightSoySauce
                ? copy("ใช้ฐาน 100 มล. ตามชื่ออาหารใน INMU กรอกเป็น มล. โดย 1 มล. หนัก 1.190 กรัม แหล่งข้อมูลไม่ระบุคาร์บทั้งหมด",
                    "Use the INMU food title basis of 100 mL. Enter mL using 1.190 g per mL. Total carbohydrate is unknown.")
                : copy("ข้อมูลต่อ 100 มล. ใช้คำนวณได้เมื่อกรอกปริมาณเป็นปริมาตร", "This reference requires a volume measurement.")}
        </p>}
        <dl className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
        {fields.map(([label, value]) => <div key={label} className="contents">
            <dt className="text-gray-600">{label}</dt>
            <dd className="wrap-anywhere font-medium">{typeof value === "number"
                ? (value > 0 && value < 0.01 ? "<0.01" : Number(value.toFixed(2))) : value ?? missing}</dd>
        </div>)}
        </dl>
    </div>;
}

export function CatalogPicker({ copy, onChoose, suggestions = [], endpoint = "/ingredients", nutrition = false }) {
    const [query, setQuery] = useState(nutrition || suggestions.length ? null : "");
    const resource = useAdminResource(query === null ? null : `${endpoint}?q=${encodeURIComponent(query)}`);
    const results = query === null ? suggestions : (resource.data ?? []);
    const choices = nutrition ? results : results.filter(item => item.status === "active");
    const [expanded, setExpanded] = useState({});
    return <div className="min-w-0 space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-3">
        <SearchForm label={nutrition ? copy("ค้นในฐานโภชนาการ", "Search nutrition references") : copy("ค้นหาวัตถุดิบกลาง", "Search catalog ingredients")}
            copy={copy} onSearch={setQuery} focusOnMount />
        <ResourceFeedback resource={resource} copy={copy} />
        {query !== null && !resource.pending && !resource.error && choices.length === 0 && <p className="text-sm text-gray-600">{copy("ไม่พบรายการที่ตรงกับคำค้น", "No matching items")}</p>}
        {choices.length > 0 && <ul className="grid max-h-96 gap-2 overflow-y-auto overscroll-contain p-1 md:grid-cols-2">
            {choices.map(item => <li className="min-w-0 space-y-2 rounded-xl border border-gray-200 bg-white p-3" key={item.id}>
                <span className="block font-semibold wrap-anywhere">{item.name}</span>
                {!nutrition && <p className="text-xs text-gray-600 wrap-anywhere">{[
                    item.units?.join(", "),
                    item.nutrition ? [item.nutrition.source, item.nutrition.source_ref].filter(Boolean).join(" ")
                        : copy("ยังไม่เชื่อมโภชนาการ", "No nutrition link yet"),
                ].filter(Boolean).join(" · ")}</p>}
                <div className="flex flex-wrap gap-2">
                    <button type="button" className={primary} onClick={() => onChoose(item)}>{copy("เลือกรายการนี้", "Select this item")}</button>
                    <button type="button" className={button} aria-expanded={Boolean(expanded[item.id])}
                        onClick={() => setExpanded(current => ({ ...current, [item.id]: !current[item.id] }))}>
                        {expanded[item.id] ? copy("ซ่อนข้อมูลโภชนาการ", "Hide nutrition") : copy("ดูข้อมูลโภชนาการ", "View nutrition")}
                    </button>
                </div>
                {expanded[item.id] && <>
                    {!nutrition && item.source_ref && <p className="text-xs text-gray-600 wrap-anywhere">{item.source_ref}</p>}
                    <NutritionFacts item={nutrition ? item : item.nutrition} copy={copy} />
                </>}
            </li>)}
        </ul>}
    </div>;
}

export function QuantityFields({ copy, value, onChange, units = [], draft = false, draftHint }) {
    const amount = value.amount ?? "";
    const unit = value.unit ?? "";
    const [previous, setPrevious] = useState(null);
    const [noteOpen, setNoteOpen] = useState(Boolean(value.note));
    const id = useId();
    const showPrevious = previous && amount === "" && unit === previous.nextUnit;
    const hints = [draftHint, showPrevious ? `${id}-previous` : null].filter(Boolean).join(" ") || undefined;
    return <div className="admin-quantity-fields">
        <Field label={copy("ปริมาณ", "Quantity")}>
            <input className={field} type="number" inputMode="decimal" aria-describedby={hints} min="0" max="100000" step="any" value={amount}
                onChange={event => { if (event.target.value !== "") setPrevious(null); onChange({ ...value, amount: event.target.value }); }} />
        </Field>
        <Field label={copy("หน่วย", "Unit")}>
            <select className={field} aria-describedby={hints} aria-label={copy("หน่วย", "Unit")} value={unit}
                onChange={event => {
                    const nextUnit = event.target.value;
                    const keepAmount = draft && !unit;
                    setPrevious(keepAmount ? null : amount !== "" ? { amount, unit, nextUnit }
                        : previous && { ...previous, nextUnit });
                    onChange({ ...value, amount: keepAmount ? amount : "", unit: nextUnit });
                }}>
                <option value="">{copy("เลือกหน่วย", "Select a unit")}</option>
                {unit && !units.includes(unit) && <option value={unit} disabled>{unit}</option>}
                {units.map(choice => <option key={choice} value={choice}>{choice}</option>)}
            </select>
        </Field>
        {showPrevious && <p id={`${id}-previous`} className="admin-quantity-note draft-issue" role="status">
            {copy("ค่าเดิม", "Previous amount")} {previous.amount} {previous.unit} · {copy("ระบุปริมาณสำหรับหน่วยใหม่", "Enter the amount for the new unit")}
        </p>}
        {draft && !noteOpen && !value.note ? <button type="button" className="admin-quantity-note admin-text-action" onClick={() => setNoteOpen(true)}>
            {copy("เพิ่มหมายเหตุ", "Add a note")}
        </button> : <div className="admin-quantity-note"><Field label={copy("หมายเหตุ เช่น ตามชอบ", "Note, e.g. to taste")}>
            {draft ? <textarea className={field} aria-describedby={draftHint} rows={3} maxLength={2048}
                value={value.note ?? ""} onChange={event => onChange({ ...value, note: event.target.value })} />
                : <input className={field} maxLength={254} value={value.note ?? ""} onChange={event => onChange({ ...value, note: event.target.value })} />}
        </Field></div>}
    </div>;
}

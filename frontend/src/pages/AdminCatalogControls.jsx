import { useState } from "react";
import { NavLink } from "react-router-dom";
import { button, field, errorText, useAdminResource } from "./adminCatalogApi";

export function AdminNavigation({ copy }) {
    return <nav aria-label={copy("เมนูจัดการระบบ", "Administration")}
        className="flex flex-wrap gap-x-2 gap-y-1 border-b border-gray-200 pb-3">
        {[["/admin", "บัญชีผู้ใช้", "User accounts"], ["/admin/ingredients", "วัตถุดิบกลาง", "Ingredients"],
            ["/admin/base-recipes", "เมนูต้นแบบ", "Base menus"],
            ["/admin/recipe-reports", "รายงานปัญหาสูตร", "Recipe reports"],
            ["/admin/food-blog", "บทความอาหาร", "Food blog"]].map(([to, th, en]) => (
            <NavLink end key={to} to={to} className={({ isActive }) => `inline-flex min-h-11 items-center rounded-lg px-3 py-2 text-sm font-semibold ${
                isActive ? "bg-[#FDECE5] text-[#9F351F]" : "text-gray-700 hover:bg-white"
            }`}>{copy(th, en)}</NavLink>
        ))}
    </nav>;
}

export function CatalogStatus({ status, copy }) {
    const labels = {
        active: ["ใช้งานอยู่", "Active"], pending_retirement: ["รอปิดใช้", "Pending retirement"],
        inactive: ["ปิดใช้งานแล้ว", "Inactive"], draft: ["ฉบับร่าง", "Draft"],
        published: ["เผยแพร่แล้ว", "Published"], disabled: ["ปิดใช้งานแล้ว", "Disabled"],
        verified: ["ยืนยันแล้ว", "Verified"], review: ["รอตรวจ", "Needs review"],
    };
    const color = ["active", "published", "verified"].includes(status) ? "bg-green-50 text-green-800"
        : ["pending_retirement", "review"].includes(status) ? "bg-amber-50 text-amber-900" : "bg-gray-100 text-gray-700";
    return <span className={`inline-flex max-w-full rounded-full px-3 py-1 text-xs font-semibold ${color}`}>{copy(...(labels[status] ?? [status, status]))}</span>;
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

export function SearchForm({ label, copy, onSearch }) {
    const [query, setQuery] = useState("");
    return <div className="space-y-1.5">
        <Field label={label}>
            <input type="search" maxLength={200} className={field} value={query} onChange={event => setQuery(event.target.value)}
                onKeyDown={event => { if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); onSearch(query.trim()); } }} />
        </Field>
        <button type="button" className={button} onClick={() => onSearch(query.trim())}>{copy("ค้นหา", "Search")}</button>
    </div>;
}

export function NutritionFacts({ item, copy }) {
    const missing = copy("ไม่มีข้อมูล", "No data");
    if (!item) return <p className="text-sm text-gray-600">{copy("ยังไม่มีข้อมูลโภชนาการอ้างอิง", "No reference nutrition data")}</p>;
    const fields = [
        [copy("ชื่อในฐานข้อมูล", "Reference name"), item.name],
        [copy("ฐานปริมาณ", "Nutrition basis"), item.basis],
        [copy("พลังงาน (kcal)", "Energy (kcal)"), item.calories],
        [copy("โปรตีน (g)", "Protein (g)"), item.protein_g],
        [copy("คาร์โบไฮเดรต (g)", "Carbohydrate (g)"), item.carbs_g],
        [copy("ไขมัน (g)", "Fat (g)"), item.fat_g],
        [copy("แหล่งข้อมูล", "Source"), item.source],
        [copy("แหล่งอ้างอิง", "Reference"), item.source_ref],
    ];
    return <dl className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
        {fields.map(([label, value]) => <div key={label} className="contents">
            <dt className="text-gray-600">{label}</dt>
            <dd className="wrap-anywhere font-medium">{value ?? missing}</dd>
        </div>)}
    </dl>;
}

export function CatalogPicker({ copy, onChoose, suggestions = [], endpoint = "/ingredients", nutrition = false }) {
    const [query, setQuery] = useState(null);
    const resource = useAdminResource(query === null ? null : `${endpoint}?q=${encodeURIComponent(query)}`);
    const results = query === null ? suggestions : (resource.data ?? []);
    const choices = nutrition ? results : results.filter(item => item.status === "active");
    const [expanded, setExpanded] = useState({});
    return <div className="min-w-0 space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-3">
        <SearchForm label={nutrition ? copy("ค้นในฐานโภชนาการ", "Search nutrition references") : copy("ค้นหาวัตถุดิบกลาง", "Search catalog ingredients")}
            copy={copy} onSearch={setQuery} />
        <ResourceFeedback resource={resource} copy={copy} />
        {query !== null && !resource.pending && !resource.error && choices.length === 0 && <p className="text-sm text-gray-600">{copy("ไม่พบรายการที่ตรงกับคำค้น", "No matching items")}</p>}
        {choices.length > 0 && <ul className="grid gap-2 md:grid-cols-2">
            {choices.map(item => <li className="min-w-0 space-y-2 rounded-xl border border-gray-200 bg-white p-3" key={item.id}>
                <span className="block font-semibold wrap-anywhere">{item.name}</span>
                {!nutrition && item.units?.length > 0 && <p className="text-xs text-gray-600 wrap-anywhere">{item.units.join(", ")}</p>}
                <div className="flex flex-wrap gap-2">
                    <button type="button" className={button} aria-expanded={Boolean(expanded[item.id])}
                        onClick={() => setExpanded(current => ({ ...current, [item.id]: !current[item.id] }))}>
                        {expanded[item.id] ? copy("ซ่อนข้อมูลโภชนาการ", "Hide nutrition") : copy("ดูข้อมูลโภชนาการ", "View nutrition")}
                    </button>
                    <button type="button" className={button} onClick={() => onChoose(item)}>{copy("เลือกรายการนี้", "Select this item")}</button>
                </div>
                {expanded[item.id] && <NutritionFacts item={nutrition ? item : item.nutrition} copy={copy} />}
            </li>)}
        </ul>}
    </div>;
}

export function QuantityFields({ copy, value, onChange, units = [] }) {
    const amount = value.amount ?? "";
    const unit = value.unit ?? "";
    return <div className="grid gap-3 sm:grid-cols-2">
        <Field label={copy("ปริมาณ", "Quantity")}>
            <input className={field} type="number" min="0" max="100000" step="any" value={amount}
                onChange={event => onChange({ ...value, amount: event.target.value })} />
        </Field>
        <Field label={copy("หน่วย", "Unit")}>
            <select className={field} aria-label={copy("หน่วย", "Unit")} value={unit}
                onChange={event => onChange({ ...value, amount: "", unit: event.target.value })}>
                <option value="">{copy("เลือกหน่วย", "Select a unit")}</option>
                {unit && !units.includes(unit) && <option value={unit} disabled>{unit}</option>}
                {units.map(choice => <option key={choice} value={choice}>{choice}</option>)}
            </select>
        </Field>
        <Field label={copy("หมายเหตุ เช่น ตามชอบ", "Note, e.g. to taste")}>
            <input className={field} maxLength={254} value={value.note ?? ""} onChange={event => onChange({ ...value, note: event.target.value })} />
        </Field>
    </div>;
}

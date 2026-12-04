import { useEffect, useRef, useState } from "react";
import { useLocale } from "../context/LocaleContext";

export default function FridgeCatalogPicker({ apiFetch, initialQuery, selected, onSelect, fixed = false, disabled = false }) {
    const { t } = useLocale();
    const [expanded, setExpanded] = useState(false);
    const [query, setQuery] = useState("");
    const [result, setResult] = useState(null);
    const searchPanel = useRef(null);
    const search = query.trim();

    useEffect(() => {
        if (expanded) searchPanel.current?.scrollIntoView({ block: "center" });
    }, [expanded]);

    useEffect(() => {
        if (!expanded || !search) return;
        const controller = new AbortController();
        const timer = setTimeout(async () => {
            try {
                const response = await apiFetch(`/api/ingredient-catalog?q=${encodeURIComponent(search)}`, { signal: controller.signal });
                const payload = await response.json();
                if (!controller.signal.aborted) {
                    const items = response.ok && payload.status === "success" && Array.isArray(payload.data) ? payload.data : null;
                    setResult({ search, items });
                }
            } catch {
                if (!controller.signal.aborted) setResult({ search, items: null });
            }
        }, 250);
        return () => {
            controller.abort();
            clearTimeout(timer);
        };
    }, [apiFetch, expanded, search]);

    const current = result?.search === search ? result : null;
    const updateQuery = value => {
        if (value.trim() !== search) setResult(null);
        setQuery(value);
    };
    const toggle = () => {
        if (!expanded) {
            setResult(null);
            setQuery(initialQuery ?? "");
        }
        setExpanded(!expanded);
    };
    const buttonStyle = "min-h-11 text-sm font-semibold text-[#9F351F] underline underline-offset-2 disabled:opacity-50";

    return <div className="mt-2 text-sm">
        {selected && <div className="flex flex-wrap items-center gap-x-3">
            <span className="rounded-full px-3 py-1 bg-green-50 text-green-900">
                {selected.name ? t("รายการกลาง: {name}", { name: selected.name }) : t("เชื่อมกับรายการกลางแล้ว")}
            </span>
            {!fixed && <button type="button" className={buttonStyle} disabled={disabled}
                onClick={() => { onSelect(null); setExpanded(false); }}>{t("ยกเลิกการเชื่อม")}</button>}
        </div>}
        {!fixed && <button type="button" aria-expanded={expanded} className={buttonStyle} disabled={disabled} onClick={toggle}>
            {t(expanded ? "ปิดการค้นหารายการกลาง" : "ค้นหาในรายการวัตถุดิบกลาง")}
        </button>}
        {!fixed && expanded && <div ref={searchPanel} className="rounded-xl border border-gray-200 bg-white p-3">
            <label className="block font-medium text-gray-700">
                {t("ชื่อในรายการวัตถุดิบกลาง")}
                <input type="search" value={query} maxLength={150} onChange={event => updateQuery(event.target.value)}
                    disabled={disabled} className="w-full min-h-11 rounded-lg border border-gray-300 px-3 mt-1" />
            </label>
            {search && !current && <p role="status" className="mt-2 text-gray-600">{t("กำลังค้นหาวัตถุดิบ...")}</p>}
            {current && !current.items && <p role="status" className="mt-2 text-gray-700">{t("ค้นหารายการกลางไม่สำเร็จ ลองใหม่หรือใช้ชื่อที่กรอกเอง")}</p>}
            {current?.items?.length === 0 && <p role="status" className="mt-2 text-gray-700">{t("ไม่พบรายการตรงกัน ใช้ชื่อที่กรอกเองได้")}</p>}
            {current?.items?.length > 0 && <ul className="mt-2 max-h-48 divide-y divide-gray-200 overflow-y-auto overscroll-contain">
                {current.items.map(item => <li key={item.id}>
                    <button type="button" onClick={() => { onSelect(item); setExpanded(false); }}
                        disabled={disabled} className="min-h-11 w-full rounded-lg px-2 text-left hover:bg-gray-100">
                        <span className="block font-medium text-gray-900 wrap-anywhere">{item.name}</span>
                        {item.category && <span className="block text-xs text-gray-600 wrap-anywhere">{t(item.category)}</span>}
                    </button>
                </li>)}
            </ul>}
        </div>}
    </div>;
}

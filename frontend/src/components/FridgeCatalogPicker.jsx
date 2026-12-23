import { useEffect, useRef, useState } from "react";
import { Check, Search } from "lucide-react";
import { useLocale } from "../context/LocaleContext";
import AppDialog from "./AppDialog";

export default function FridgeCatalogPicker({ apiFetch, initialQuery, selected, onSelect, fixed = false, disabled = false }) {
    const { t } = useLocale();
    const [expanded, setExpanded] = useState(false);
    const [query, setQuery] = useState("");
    const [result, setResult] = useState(null);
    const dialog = useRef(null);
    const search = query.trim();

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
    const open = () => {
        setResult(null);
        setQuery(initialQuery ?? "");
        setExpanded(true);
        dialog.current.showModal();
    };
    const buttonStyle = "min-h-11 text-sm font-semibold text-[#9F351F] underline underline-offset-2 disabled:opacity-50";

    return <div className="mt-3 space-y-2 text-sm">
        {selected && <div className="flex flex-wrap items-center gap-x-3">
            <span className="inline-flex items-center gap-2 rounded-xl bg-green-50 px-3 py-2 font-medium text-green-900 wrap-anywhere">
                <Check size={16} aria-hidden="true" className="shrink-0" /> {selected.name ? t("รายการกลาง: {name}", { name: selected.name }) : t("เชื่อมกับรายการกลางแล้ว")}
            </span>
            {!fixed && <button type="button" className={buttonStyle} disabled={disabled}
                onClick={() => onSelect(null)}>{t("ยกเลิกการเชื่อม")}</button>}
        </div>}
        {!fixed && <button type="button" aria-haspopup="dialog"
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-gray-400 px-3 text-sm font-semibold text-[#9F351F] hover:bg-orange-50 focus-visible:outline-2 focus-visible:outline-[#B93E25] disabled:opacity-60"
            disabled={disabled} onClick={open}>
            <Search size={17} aria-hidden="true" />{t("ค้นหาในรายการวัตถุดิบกลาง")}
        </button>}
        {!fixed && <AppDialog dialogRef={dialog} title={t("ค้นหาในรายการวัตถุดิบกลาง")} onClose={() => setExpanded(false)}>
            <label className="mt-4 block font-medium text-gray-700">
                {t("ชื่อในรายการวัตถุดิบกลาง")}
                <input autoFocus type="search" value={query} maxLength={150} onChange={event => updateQuery(event.target.value)}
                    onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }}
                    disabled={disabled} className="mt-1 min-h-11 w-full rounded-lg border border-gray-400 px-3 text-base" />
            </label>
            {search && !current && <p role="status" className="mt-2 text-gray-600">{t("กำลังค้นหาวัตถุดิบ...")}</p>}
            {current && !current.items && <p role="status" className="mt-2 text-gray-700">{t("ค้นหารายการกลางไม่สำเร็จ ลองใหม่หรือใช้ชื่อที่กรอกเอง")}</p>}
            {current?.items?.length === 0 && <p role="status" className="mt-2 text-gray-700">{t("ไม่พบรายการตรงกัน ใช้ชื่อที่กรอกเองได้")}</p>}
            {current?.items?.length > 0 && <ul className="mt-2 max-h-48 divide-y divide-gray-200 overflow-y-auto overscroll-contain">
                {current.items.map(item => <li key={item.id}>
                    <button type="button" onClick={() => { onSelect(item); dialog.current.close(); }}
                        disabled={disabled} className="min-h-11 w-full rounded-lg px-2 text-left hover:bg-gray-100">
                        <span className="block font-medium text-gray-900 wrap-anywhere">{item.name}</span>
                        {item.category && <span className="block text-xs text-gray-600 wrap-anywhere">{t(item.category)}</span>}
                    </button>
                </li>)}
            </ul>}
            <button type="button" onClick={() => dialog.current.close()}
                className="mt-4 min-h-11 w-full rounded-full border border-gray-400 px-3 text-sm font-semibold text-gray-700 hover:bg-gray-100">{t("ปิด")}</button>
        </AppDialog>}
    </div>;
}

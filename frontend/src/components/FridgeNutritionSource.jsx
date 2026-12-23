import { useEffect, useId, useState } from "react";
import { useLocale } from "../context/LocaleContext";
import NutritionBox from "./NutritionBox";

export default function FridgeNutritionSource({ apiFetch, item, source, onChange, children, disabled = false }) {
    const { t } = useLocale();
    const id = useId();
    const itemId = item?.id;
    const hasNutrition = item != null && Object.hasOwn(item, "nutrition");
    const [lookup, setLookup] = useState(null);
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        if (!itemId || hasNutrition || source !== "catalog") return;
        const controller = new AbortController();
        apiFetch(`/api/ingredient-catalog?id=${itemId}`, { signal: controller.signal }).then(async response => {
            const result = await response.json();
            if (!response.ok || result?.status !== "success" || !Array.isArray(result.data)) throw new Error("Catalog lookup failed");
            if (!controller.signal.aborted) setLookup({ itemId, attempt, nutrition: result.data[0]?.nutrition });
        }).catch(() => {
            if (!controller.signal.aborted) setLookup({ itemId, attempt, failed: true });
        });
        return () => controller.abort();
    }, [apiFetch, attempt, hasNutrition, itemId, source]);

    if (!item) return children;
    const current = lookup?.itemId === itemId && lookup?.attempt === attempt ? lookup : null;
    const pending = !hasNutrition && !current;
    const nutrition = hasNutrition ? item.nutrition : current?.nutrition;
    return <fieldset disabled={disabled} className="min-w-0 space-y-2">
        <legend className="mb-2 text-sm font-semibold text-gray-900">{t("แหล่งข้อมูลโภชนาการ")}</legend>
        {onChange && [["catalog", "ใช้ข้อมูลจากวัตถุดิบกลาง"], ["manual", "กรอกข้อมูลโภชนาการเอง"]].map(([value, label]) => (
            <label key={value} className={`flex min-h-12 items-center gap-3 rounded-xl border px-3 py-2 text-sm font-semibold text-gray-900 ${source === value ? "border-[#B93E25] bg-[#FDECE5]" : "border-gray-300 bg-white"}`}>
                <input type="radio" name={id} checked={source === value} onChange={() => onChange(value)} className="size-4 shrink-0 accent-[#B93E25]" />
                {t(label)}
            </label>
        ))}
        {source === "catalog" && (pending ? <p role="status" className="text-sm text-gray-700">{t("กำลังโหลดข้อมูลโภชนาการ…")}</p>
            : !hasNutrition && current?.failed ? <div className="text-sm text-gray-700">
                <p role="alert">{t("โหลดข้อมูลโภชนาการจากวัตถุดิบกลางไม่สำเร็จ")}</p>
                <button type="button" onClick={() => setAttempt(value => value + 1)} className="min-h-11 font-semibold text-[#9F351F] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-[#B93E25]">{t("ลองโหลดใหม่")}</button>
            </div> : nutrition ? <details className="px-1">
                <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold text-[#9F351F]">{t("ดูข้อมูลโภชนาการจากวัตถุดิบกลาง")}</summary>
                <div className="pb-3"><NutritionBox nutrition={nutrition} catalog /></div>
            </details> : <p className="text-sm text-gray-700">{t("วัตถุดิบกลางรายการนี้ยังไม่มีข้อมูลโภชนาการที่ใช้ได้")}</p>)}
        {source == null && <p className="text-sm text-gray-700">{t("ระบบจะเลือกแหล่งตามข้อมูลที่มีอยู่จนกว่าคุณจะเลือกแหล่งเอง")}</p>}
        {source !== "catalog" && children}
    </fieldset>;
}

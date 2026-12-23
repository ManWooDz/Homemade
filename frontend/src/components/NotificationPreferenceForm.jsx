import { useContext, useEffect, useState } from "react";
import { useLocale } from "../context/LocaleContext";
import { SuccessToastContext } from "../context/SuccessToastContext";
import { isExpiryLeadDays } from "../utils/notificationPreferences";

const switches = [
    ["expiry_enabled", "วันหมดอายุวัตถุดิบ"],
    ["history_saved_enabled", "บันทึกสูตรลงประวัติ"],
    ["favorite_added_enabled", "เพิ่มสูตรโปรด"],
];

export default function NotificationPreferenceForm({ loadPreferences, savePreferences }) {
    const { t } = useLocale();
    const showSuccessToast = useContext(SuccessToastContext);
    const [draft, setDraft] = useState(null);
    const [loadFailed, setLoadFailed] = useState(false);
    const [loadAttempt, setLoadAttempt] = useState(0);
    const [saveStatus, setSaveStatus] = useState("idle");
    const saving = saveStatus === "saving";

    useEffect(() => {
        const controller = new AbortController();
        loadPreferences(controller.signal).then(preferences => {
            if (!controller.signal.aborted && preferences) setDraft(preferences);
        }).catch(() => {
            if (!controller.signal.aborted) setLoadFailed(true);
        });
        return () => controller.abort();
    }, [loadPreferences, loadAttempt]);

    const edit = (field, value) => {
        setDraft(current => ({ ...current, [field]: value }));
        setSaveStatus("idle");
    };

    const submit = async event => {
        event.preventDefault();
        if (!draft || saving) return;
        const expiryLeadDays = Number(draft.expiry_lead_days);
        if (draft.expiry_lead_days === "" || !isExpiryLeadDays(expiryLeadDays)) {
            setSaveStatus("invalid");
            return;
        }
        setSaveStatus("saving");
        try {
            const saved = await savePreferences({ ...draft, expiry_lead_days: expiryLeadDays });
            if (saved) {
                setDraft(saved);
                showSuccessToast(t("บันทึกการตั้งค่าการแจ้งเตือนแล้ว"));
            }
            setSaveStatus("idle");
        } catch {
            setSaveStatus("failed");
        }
    };

    if (loadFailed) {
        return <div className="rounded-2xl bg-red-50 p-4 text-red-800">
            <p role="alert" className="text-sm">{t("โหลดการตั้งค่าการแจ้งเตือนไม่สำเร็จ")}</p>
            <button type="button" onClick={() => { setLoadFailed(false); setLoadAttempt(attempt => attempt + 1); }}
                className="min-h-11 font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2">
                {t("ลองอีกครั้ง")}
            </button>
        </div>;
    }
    if (!draft) return <p role="status" className="text-sm text-gray-600">{t("กำลังโหลดการตั้งค่าการแจ้งเตือน...")}</p>;

    return <form noValidate onSubmit={submit}>
        <p className="mb-3 text-sm leading-relaxed text-gray-600">{t("เมื่อปิดการแจ้งเตือน รายการเดิมจะยังอยู่ในกล่องแจ้งเตือน")}</p>
        <fieldset disabled={saving} aria-busy={saving} className="min-w-0 disabled:opacity-60">
            <div className="divide-y divide-gray-200 border-b border-gray-200">
                {switches.map(([field, label]) => <label key={field} className="flex min-h-16 cursor-pointer items-center justify-between gap-4 py-3">
                    <span className="text-base font-semibold text-gray-900">{t(label)}</span>
                    <input type="checkbox" role="switch" className="peer sr-only" checked={draft[field]}
                        onChange={event => edit(field, event.target.checked)} />
                    <span aria-hidden="true" className="relative h-7 w-12 shrink-0 rounded-full border border-gray-500 bg-gray-200 transition-colors after:absolute after:left-1 after:top-[3px] after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform peer-checked:border-[#B93E25] peer-checked:bg-[#B93E25] peer-checked:after:translate-x-5 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-[#B93E25] motion-reduce:transition-none motion-reduce:after:transition-none" />
                </label>)}
            </div>
            <div className="mt-5 flex items-center justify-between gap-4">
                <label htmlFor="notification-expiry-days" className="text-base font-semibold text-gray-900">{t("เตือนวันหมดอายุล่วงหน้า (วัน)")}</label>
                <input id="notification-expiry-days" type="number" inputMode="numeric" min={0} max={30} step={1} required
                    value={draft.expiry_lead_days} onChange={event => edit("expiry_lead_days", event.target.value)}
                    aria-describedby={saveStatus === "invalid" ? "notification-expiry-range notification-expiry-error" : "notification-expiry-range"}
                    aria-invalid={saveStatus === "invalid" || undefined}
                    className="min-h-12 w-21 shrink-0 rounded-xl border border-gray-400 px-3 text-base tabular-nums text-gray-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B93E25]" />
            </div>
            <p id="notification-expiry-range" className="mt-2 text-sm leading-relaxed text-gray-600">{t("เลือก 0–30 วัน โดย 0 คือเตือนในวันหมดอายุและวันที่ผ่านมา")}</p>
            {saveStatus === "invalid" && <p id="notification-expiry-error" role="alert" className="mt-2 text-sm text-red-700">{t("กรอกจำนวนเต็มตั้งแต่ 0 ถึง 30 วัน")}</p>}
            <button type="submit" className="mt-6 w-full min-h-12 rounded-full bg-[#B93E25] px-5 text-base font-semibold text-white transition-colors hover:bg-[#9F321C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B93E25]">
                {t(saving ? "กำลังบันทึก..." : "บันทึก")}
            </button>
        </fieldset>
        {saveStatus === "failed" && <p role="alert" className="mt-3 rounded-2xl bg-red-50 p-4 text-sm text-red-800">{t("บันทึกการตั้งค่าการแจ้งเตือนไม่สำเร็จ ค่าที่แก้ไว้ยังอยู่")}</p>}
    </form>;
}

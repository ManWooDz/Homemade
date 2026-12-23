import { useEffect, useId, useRef, useState } from "react";
import { Flag } from "lucide-react";
import { useLocale } from "../context/LocaleContext";
import { formatIngredientName } from "../utils/translations";
import { makeRecipeReportAttempt, recipeReportSnapshot, REPORT_DESCRIPTION_LIMIT } from "../utils/recipeReport.js";

const categories = [
    ["ingredients", "วัตถุดิบ", "Ingredients"],
    ["amount", "ปริมาณหรือหน่วย", "Quantities or units"],
    ["instructions", "ขั้นตอนการทำ", "Instructions"],
    ["nutrition", "ข้อมูลโภชนาการ", "Nutrition"],
    ["other", "อื่น ๆ", "Other"],
];
const input = "w-full rounded-xl border border-gray-400 px-3 py-2.5 text-base text-gray-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B93E25]";
const positiveId = value => Number.isInteger(value) && value > 0 && value <= 2_147_483_647;

export default function RecipeReportAction({ apiFetch, recipe, source, sourceId, sourceRevision }) {
    const { locale, t } = useLocale();
    const copy = (thai, english) => locale === "en" ? english : thai;
    const id = useId();
    const dialog = useRef(null);
    const trigger = useRef(null);
    const confirmation = useRef(null);
    const lastAttempt = useRef(null);
    const inFlight = useRef(false);
    const [category, setCategory] = useState("");
    const [description, setDescription] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [sent, setSent] = useState(false);
    useEffect(() => { if (sent) confirmation.current?.focus({ preventScroll: true }); }, [sent]);

    const isBase = source === "base_recipe";
    if (!apiFetch || !recipe || (isBase && (!positiveId(sourceId) || !positiveId(sourceRevision)))) return null;
    const snapshot = recipeReportSnapshot(recipe, isBase ? {
        text: t, ingredient: name => formatIngredientName(name, locale),
    } : undefined);
    if (!snapshot.name) return null;

    async function submit(event) {
        event.preventDefault();
        const details = description.trim();
        if (inFlight.current || !category || !details) return;
        inFlight.current = true;
        setBusy(true);
        setError("");
        try {
            lastAttempt.current = makeRecipeReportAttempt({
                source,
                source_id: positiveId(sourceId) ? sourceId : null,
                source_revision: isBase ? sourceRevision : null,
                category,
                description: details,
                displayed_snapshot: snapshot,
            }, lastAttempt.current);
            const response = await apiFetch("/api/recipe-reports", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: lastAttempt.current.body,
            });
            const payload = await response.json();
            if (!response.ok || payload.status !== "success" || !positiveId(payload.data?.id)) {
                setError(payload.detail?.code === "report_account_changed" ? "account" : "send");
                return;
            }
            setSent(true);
            dialog.current?.close();
        } catch {
            setError("send");
        } finally {
            inFlight.current = false;
            setBusy(false);
        }
    }

    return (
        <div className="my-2">
            {!sent && <button ref={trigger} type="button" aria-haspopup="dialog"
                className="inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm font-semibold text-[#9F351F] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B93E25]"
                onClick={() => dialog.current?.showModal()}>
                <Flag size={16} aria-hidden="true" />
                {copy("รายงานปัญหาสูตร", "Report a recipe issue")}
            </button>}
            <p ref={confirmation} tabIndex={sent ? -1 : undefined} role="status" className={sent ? "rounded-xl bg-green-50 px-3 py-2 text-sm text-green-900" : undefined}>
                {sent && copy("ส่งรายงานปัญหาแล้ว", "Issue report sent.")}
            </p>
            <dialog ref={dialog} aria-labelledby={`${id}-title`} aria-describedby={`${id}-snapshot`}
                onCancel={event => { if (inFlight.current) event.preventDefault(); }}
                onClose={() => trigger.current?.focus({ preventScroll: true })}
                className="fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl bg-white px-5 py-5 text-gray-900 shadow-lg backdrop:bg-black/45">
                <h3 id={`${id}-title`} className="text-xl font-semibold">{copy("รายงานปัญหาสูตร", "Report a recipe issue")}</h3>
                <p className="mt-1 wrap-anywhere text-sm font-semibold">{snapshot.name}</p>
                <p id={`${id}-snapshot`} className="mt-1 text-sm text-gray-600">{copy(
                    "ระบบจะแนบสำเนาสูตรที่คุณเห็นไปกับรายงาน",
                    "The report includes a copy of the recipe you see.",
                )}</p>
                <form className="mt-4 space-y-3" onSubmit={submit} aria-busy={busy}>
                    <fieldset disabled={busy} className="space-y-3">
                        <div>
                            <label htmlFor={`${id}-category`} className="mb-1 block text-sm font-medium">{copy("ประเภทปัญหา", "Issue category")}</label>
                            <select id={`${id}-category`} className={input} value={category} required autoFocus
                                onChange={event => setCategory(event.target.value)}>
                                <option value="">{copy("เลือกประเภท", "Choose a category")}</option>
                                {categories.map(([value, thai, english]) => <option key={value} value={value}>{copy(thai, english)}</option>)}
                            </select>
                        </div>
                        <div>
                            <label htmlFor={`${id}-description`} className="mb-1 block text-sm font-medium">{copy("รายละเอียดปัญหา", "Describe the issue")}</label>
                            <textarea id={`${id}-description`} className={input} required rows={4} maxLength={REPORT_DESCRIPTION_LIMIT}
                                value={description} onChange={event => setDescription(event.target.value)} />
                        </div>
                    </fieldset>
                    {error && <p role="alert" className="text-sm text-red-700">{error === "account" ? copy(
                        "บัญชีเปลี่ยนระหว่างเปิดหน้านี้ กรุณากลับไปใช้บัญชีเดิมก่อนส่งรายงาน",
                        "The signed-in account changed. Return to the original account before submitting.",
                    ) : copy(
                        "ส่งรายงานไม่สำเร็จ รายละเอียดที่กรอกไว้ยังอยู่ กรุณาลองอีกครั้ง",
                        "Could not send the report. Your details are still here. Try again.",
                    )}</p>}
                    <div className="flex flex-wrap justify-end gap-2">
                        <button type="button" disabled={busy} onClick={() => dialog.current?.close()}
                            className="min-h-11 rounded-lg px-3 text-sm font-semibold text-gray-700 disabled:opacity-50">
                            {copy("ยกเลิก", "Cancel")}
                        </button>
                        <button type="submit" disabled={busy || !category || !description.trim()}
                            className="min-h-11 rounded-lg bg-[#B93E25] px-4 text-sm font-semibold text-white disabled:opacity-50">
                            {busy ? copy("กำลังส่งรายงาน…", "Sending report…") : copy("ส่งรายงาน", "Send report")}
                        </button>
                    </div>
                </form>
            </dialog>
        </div>
    );
}

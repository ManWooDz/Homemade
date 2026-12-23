import { useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useLocale } from "../context/LocaleContext";
import { Field, ResourceFeedback } from "./AdminCatalogControls";
import AdminLayout, { AdminEmpty, AdminRow, AdminStatus } from "./AdminLayout";
import { button, card, field, primary, useAdminMutation, useAdminResource } from "./adminCatalogApi";

const reportPath = "/recipe-reports";
const statuses = {
    received: ["รับเรื่องแล้ว", "Received"],
    reviewing: ["กำลังตรวจสอบ", "In review"],
    closed: ["ปิดเรื่องแล้ว", "Closed"],
};
const sources = {
    base_recipe: ["เมนูต้นแบบ", "Base menu"],
    generated_recipe: ["สูตรที่ AI สร้าง", "AI-generated recipe"],
};
const categories = {
    ingredients: ["วัตถุดิบ", "Ingredients"],
    amount: ["ปริมาณหรือหน่วย", "Quantity or unit"],
    instructions: ["ขั้นตอนการทำ", "Cooking instructions"],
    nutrition: ["โภชนาการ", "Nutrition"],
    other: ["อื่น ๆ", "Other"],
};
const outcomes = {
    fixed: ["แก้ไขแล้ว", "Fixed"],
    escalated: ["ส่งให้ทีมตรวจต่อ", "Sent for further review"],
    no_issue: ["ตรวจแล้วไม่พบข้อผิดพลาด", "Reviewed, no issue found"],
};
const origins = {
    base_revision: ["สำเนาฉบับเผยแพร่ที่ระบบเก็บไว้", "Saved published revision"],
    generated_history: ["สำเนาสูตรจากประวัติของผู้แจ้ง", "Recipe from the reporter’s history"],
    user_snapshot: ["สำเนาจากฝั่งผู้แจ้ง", "Snapshot provided by the reporter"],
};

function label(options, value, copy) {
    return copy(...(Object.hasOwn(options, value) ? options[value] : [value, value]));
}

function ReportStatus({ value, copy }) {
    const tone = value === "received" ? "accent" : value === "reviewing" ? "warning" : "neutral";
    return <AdminStatus tone={tone}>{label(statuses, value, copy)}</AdminStatus>;
}

function ReportTime({ value, locale }) {
    if (!value) return null;
    const instant = new Date(value);
    if (!Number.isFinite(instant.getTime())) return null;
    const text = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "th-TH", {
        dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok",
    }).format(instant);
    return <time className="text-sm text-gray-600" dateTime={value}>{text}</time>;
}

function ReportQueue({ copy, locale, source, status, cursor, onSource, onStatus, onSelect, onNext, onPrevious }) {
    const params = new URLSearchParams({ limit: "25" });
    if (source) params.set("source", source);
    if (status) params.set("status", status);
    if (cursor) params.set("before_id", cursor);
    const resource = useAdminResource(`${reportPath}?${params}`);
    const items = resource.data?.items ?? [];

    return <section className="space-y-4" aria-label={copy("คิวรายงาน", "Report queue")}>
        <div className="admin-panel grid gap-3 sm:grid-cols-2">
            <Field label={copy("สถานะรายงาน", "Report status")}>
                <select className={field} aria-label={copy("สถานะรายงาน", "Report status")} value={status} onChange={event => onStatus(event.target.value)}>
                    <option value="">{copy("ทุกสถานะ", "All statuses")}</option>
                    {Object.entries(statuses).map(([value, names]) => <option key={value} value={value}>{copy(...names)}</option>)}
                </select>
            </Field>
            <Field label={copy("ประเภทสูตร", "Recipe source")}>
                <select className={field} aria-label={copy("ประเภทสูตร", "Recipe source")} value={source} onChange={event => onSource(event.target.value)}>
                    <option value="">{copy("ทุกประเภทสูตร", "All recipe types")}</option>
                    {Object.entries(sources).map(([value, names]) => <option key={value} value={value}>{copy(...names)}</option>)}
                </select>
            </Field>
        </div>
        <ResourceFeedback resource={resource} copy={copy} />
        {!resource.pending && !resource.error && items.length === 0 && (
            <div>
                <AdminEmpty>{copy("ยังไม่มีรายงานในมุมมองนี้", "No reports in this view.")}</AdminEmpty>
                {(status || source) && <button type="button" className={`${button} mt-3`} onClick={() => { onStatus(""); onSource(""); }}>
                    {copy("ล้างตัวกรองรายงาน", "Clear report filters")}
                </button>}
            </div>
        )}
        {items.length > 0 && <ul className="admin-list">
            {items.map(report => <AdminRow key={report.id} title={report.recipe_name} onClick={() => onSelect(report.id)}
                aside={<ReportStatus value={report.status} copy={copy} />}>
                <span className="admin-row-meta">
                    {[label(sources, report.source, copy), label(categories, report.category, copy)].filter(Boolean).join(" · ")}
                </span>
                <ReportTime value={report.created_at} locale={locale} />
            </AdminRow>)}
        </ul>}
        {(cursor || resource.data?.next_before_id != null) && <div className="flex flex-wrap gap-2">
            {cursor && <button type="button" className={button} onClick={onPrevious}>
                {copy("หน้าก่อนหน้า", "Previous page")}
            </button>}
            {resource.data?.next_before_id != null && <button type="button" className={button}
                disabled={resource.pending} onClick={() => onNext(resource.data.next_before_id)}>
                {copy("หน้าถัดไป", "Next page")}
            </button>}
        </div>}
    </section>;
}

function TextList({ title, values, ordered, copy }) {
    const List = ordered ? "ol" : "ul";
    return <section className="space-y-1.5">
        <h3 className="font-semibold">{title}</h3>
        {values?.length ? <List className={`space-y-1 pl-5 text-sm wrap-anywhere ${ordered ? "list-decimal" : "list-disc"}`}>
            {values.map((text, index) => <li key={index}>{text}</li>)}
        </List> : <p className="text-sm text-gray-600">{copy("ไม่มีข้อมูลในสำเนานี้", "No data in this snapshot.")}</p>}
    </section>;
}

function Snapshot({ snapshot, copy }) {
    const nutrition = snapshot.nutrition;
    const facts = [
        ["calories", "พลังงาน (kcal)", "Energy (kcal)"], ["protein_g", "โปรตีน (g)", "Protein (g)"],
        ["carbs_g", "คาร์โบไฮเดรต (g)", "Carbohydrate (g)"], ["fat_g", "ไขมัน (g)", "Fat (g)"],
        ...[
            ["sugar_g", "น้ำตาล (g)", "Sugar (g)"], ["sodium_mg", "โซเดียม (mg)", "Sodium (mg)"],
            ["fiber_g", "ใยอาหาร (g)", "Fiber (g)"], ["vitamin_c_mg", "วิตามินซี (mg)", "Vitamin C (mg)"],
        ].filter(([key]) => nutrition?.[key] != null),
    ];
    return <div className="min-w-0 space-y-4 text-gray-800">
        {snapshot.name && <p className="font-medium wrap-anywhere">{snapshot.name}</p>}
        {snapshot.servings != null && <p className="text-sm text-gray-700">{copy("จำนวนเสิร์ฟ", "Servings")} {snapshot.servings}</p>}
        <TextList title={copy("วัตถุดิบ", "Ingredients")} values={snapshot.ingredients} copy={copy} />
        <TextList title={copy("ขั้นตอนการทำ", "Instructions")} values={snapshot.instructions} copy={copy} ordered />
        {snapshot.safety_warning && <section className="space-y-1">
            <h3 className="font-semibold">{copy("คำเตือนในสูตร", "Recipe warning")}</h3>
            <p className="whitespace-pre-wrap text-sm wrap-anywhere">{snapshot.safety_warning}</p>
        </section>}
        {nutrition && <section className="space-y-1.5">
            <h3 className="font-semibold">{copy("โภชนาการ", "Nutrition")}</h3>
            {nutrition.basis && <p className="text-sm text-gray-600">
                {nutrition.basis === "per_serving" ? copy("ต่อหนึ่งเสิร์ฟ", "Per serving") : nutrition.basis}
            </p>}
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                {facts.map(([key, th, en]) => <div className="contents" key={key}>
                    <dt>{copy(th, en)}</dt>
                    <dd className="font-medium">{nutrition[key] ?? "—"}</dd>
                </div>)}
            </dl>
        </section>}
    </div>;
}

function Review({ report, copy, locale, disabled, onReload }) {
    const [outcome, setOutcome] = useState("");
    const [publicMessage, setPublicMessage] = useState(report.public_message ?? "");
    const [internalEdit, setInternalEdit] = useState(null);
    const [message, setMessage] = useState("");
    const [submittedVersion, setSubmittedVersion] = useState(null);
    const [confirmClose, setConfirmClose] = useState(false);
    const mutation = useAdminMutation();
    const savedNote = report.internal_note ?? "";
    const internalNote = internalEdit?.value ?? savedNote;
    const noteConflict = internalEdit !== null && internalEdit.from !== savedNote;

    async function save(status) {
        setMessage("");
        setSubmittedVersion(report.version);
        const result = await mutation.run(request => request(`${reportPath}/${report.id}/review`, {
            method: "PATCH",
            body: {
                expected_version: report.version, status,
                outcome: status === "closed" ? outcome : null,
                public_message: status === "closed" ? publicMessage.trim() || null : null,
                internal_note: internalNote.trim() || null,
            },
        }));
        if (result) {
            setConfirmClose(false);
            setInternalEdit(null);
            setMessage(status === "closed" ? copy("ปิดเรื่องและแจ้งผลแล้ว", "Report closed and reporter notified.")
                : copy("บันทึกว่าเริ่มตรวจสอบแล้ว", "Report marked as in review."));
            onReload();
        }
    }

    const conflict = mutation.error?.status === 409 && report.version === submittedVersion;
    const busy = disabled || mutation.busy || conflict || noteConflict;
    const error = conflict || (mutation.error && mutation.error.status !== 409);
    return <section className={`${card} admin-review-summary`} id="report-review" tabIndex={-1}>
        <h2 className="text-lg font-bold">{copy("ผลการตรวจสอบ", "Review result")}</h2>
        {report.status === "closed" ? <div className="space-y-3">
            <p className="font-medium">{label(outcomes, report.outcome, copy)}</p>
            <ReportTime value={report.reviewed_at} locale={locale} />
            {report.public_message && <div>
                <h3 className="text-sm font-semibold">{copy("ข้อความที่ผู้แจ้งเห็น", "Message shown to the reporter")}</h3>
                <p className="whitespace-pre-wrap text-sm wrap-anywhere">{report.public_message}</p>
            </div>}
            {report.internal_note && <div>
                <h3 className="text-sm font-semibold">{copy("บันทึกภายใน", "Internal notes")}</h3>
                <p className="whitespace-pre-wrap text-sm wrap-anywhere">{report.internal_note}</p>
            </div>}
        </div> : <form className="space-y-4" onSubmit={event => {
            event.preventDefault();
            if (confirmClose) void save("closed");
            else {
                setConfirmClose(true);
                requestAnimationFrame(() => document.getElementById("report-close-preview")?.focus());
            }
        }}>
            <fieldset disabled={busy} className="space-y-4">
                {report.status === "received" && <button className={button} type="button" onClick={() => save("reviewing")}>
                    {copy("เริ่มตรวจสอบ", "Start review")}
                </button>}
                <Field label={copy("บันทึกภายใน", "Internal notes")}>
                    <textarea rows={3} maxLength={1000} className={field} value={internalNote}
                        onChange={event => setInternalEdit({ value: event.target.value, from: savedNote })} />
                </Field>
                <Field label={copy("สรุปผลสำหรับปิดเรื่อง", "Resolution for closing the report")}>
                    <select required className={field} value={outcome} onChange={event => { setOutcome(event.target.value); setConfirmClose(false); }}>
                        <option value="">{copy("เลือกผลการตรวจสอบ", "Choose a resolution")}</option>
                        {Object.entries(outcomes).map(([value, names]) => <option key={value} value={value}>{copy(...names)}</option>)}
                    </select>
                </Field>
                <Field label={copy("ข้อความเพิ่มเติมที่ผู้แจ้งจะเห็น", "Additional message to the reporter")}>
                    <textarea rows={3} maxLength={1000} className={field} value={publicMessage}
                        onChange={event => { setPublicMessage(event.target.value); setConfirmClose(false); }} />
                </Field>
                {confirmClose ? <section className="admin-disclosure space-y-2" id="report-close-preview" tabIndex={-1}>
                    <h3 className="font-semibold">{copy("ตรวจผลก่อนแจ้งผู้รายงาน", "Review the result before notifying the reporter")}</h3>
                    <p className="font-medium">{label(outcomes, outcome, copy)}</p>
                    <p className="text-sm whitespace-pre-wrap wrap-anywhere">{publicMessage.trim() || copy("ไม่มีข้อความเพิ่มเติม", "No additional message")}</p>
                    <p className="text-sm">{copy("เมื่อปิดเรื่องแล้วจะแก้ผลตรวจไม่ได้", "The result cannot be edited after closing the report.")}</p>
                    <div className="admin-inline-actions">
                        <button className={primary} type="submit" disabled={!outcome || busy}>{copy("ยืนยันปิดเรื่องและแจ้งผล", "Confirm close and notify")}</button>
                        <button className={button} type="button" onClick={() => {
                            setConfirmClose(false);
                            requestAnimationFrame(() => document.getElementById("report-preview-button")?.focus());
                        }}>{copy("กลับไปแก้ไข", "Back to editing")}</button>
                    </div>
                </section> : <button id="report-preview-button" className={primary} type="submit" disabled={!outcome || busy}>
                    {copy("ตรวจผลก่อนปิดเรื่อง", "Review before closing")}
                </button>}
            </fieldset>
        </form>}
        {noteConflict && report.status !== "closed" && <div className="space-y-2 rounded-xl bg-amber-50 p-3 text-amber-950">
            <p role="alert">{copy("บันทึกภายในถูกแก้ระหว่างตรวจ กรุณาเลือกบันทึกที่จะใช้", "The internal note changed during review. Choose which note to use.")}</p>
            <p className="whitespace-pre-wrap text-sm wrap-anywhere">{savedNote || copy("บันทึกล่าสุดว่าง", "The latest note is empty.")}</p>
            <div className="flex flex-wrap gap-2">
                <button type="button" className={button} onClick={() => setInternalEdit(null)}>{copy("ใช้บันทึกล่าสุด", "Use latest note")}</button>
                <button type="button" className={button} onClick={() => setInternalEdit({ value: internalNote, from: savedNote })}>{copy("ใช้บันทึกที่กำลังแก้", "Use my draft note")}</button>
            </div>
        </div>}
        {message && <p role="status" className="text-sm text-green-800">{message}</p>}
        {error && <div className="space-y-2">
            <p role="alert" className="text-sm text-red-800">{conflict
                ? copy("รายงานนี้เปลี่ยนแล้ว โหลดข้อมูลล่าสุดก่อนยืนยันอีกครั้ง", "This report changed. Load the latest details before confirming again.")
                : copy("บันทึกผลไม่สำเร็จ กรุณาลองอีกครั้ง", "Could not save the review. Try again.")}</p>
            {conflict && <button type="button" className={button} onClick={onReload}>
                {copy("โหลดข้อมูลล่าสุด", "Load latest details")}
            </button>}
        </div>}
    </section>;
}

function ReportDetail({ id, copy, locale, goBack }) {
    const resource = useAdminResource(`${reportPath}/${id}`);
    const report = resource.data;

    return <div className="space-y-4">
        <button type="button" className={button} onClick={goBack}>{copy("กลับไปคิวรายงาน", "Back to report queue")}</button>
        <ResourceFeedback resource={resource} copy={copy} />
        {report && <>
            <section className={card}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                    <h2 className="min-w-0 text-xl font-bold wrap-anywhere">{report.recipe_name}</h2>
                    <ReportStatus value={report.status} copy={copy} />
                </div>
                <p className="text-sm text-gray-700">
                    {[label(sources, report.source, copy), label(categories, report.category, copy)].filter(Boolean).join(" · ")}
                </p>
                <ReportTime value={report.created_at} locale={locale} />
                {report.reporter && <p className="text-sm wrap-anywhere">
                    <span className="font-semibold">{copy("ผู้แจ้ง", "Reporter")}</span>{" "}
                    {[report.reporter.display_name, report.reporter.email].filter(Boolean).join(" · ")}
                </p>}
                {report.description && <div>
                    <h3 className="text-sm font-semibold">{copy("รายละเอียดที่แจ้ง", "Reported details")}</h3>
                    <p className="whitespace-pre-wrap text-sm wrap-anywhere">{report.description}</p>
                </div>}
                <div className="admin-section-links">
                    <a href="#report-review">{copy("ไปที่ผลการตรวจสอบ", "Go to review result")}</a>
                    <a href="#report-snapshots">{copy("ดูสำเนาสูตร", "View recipe snapshots")}</a>
                </div>
            </section>
            <Review report={report} copy={copy} locale={locale} disabled={resource.pending || Boolean(resource.error)}
                onReload={resource.reload} />
            <section className={`${card} admin-review-summary`} id="report-snapshots" tabIndex={-1}>
                <div>
                    <h2 className="font-bold">{copy("สำเนาสูตรที่ถูกรายงาน", "Reported recipe snapshot")}</h2>
                    <p className="text-sm text-gray-600">{label(origins, report.snapshot_origin, copy)}
                        {report.source_revision != null && ` · ${copy("ฉบับ", "Revision")} ${report.source_revision}`}
                    </p>
                </div>
                {report.recipe_snapshot && <details className="admin-disclosure">
                    <summary>{copy("ดูสำเนาที่ระบบเก็บไว้", "View the saved recipe snapshot")}</summary>
                    <Snapshot snapshot={report.recipe_snapshot} copy={copy} />
                </details>}
                {report.source === "base_recipe" && report.source_id != null && (
                    <Link className={`${button} mt-2`} to={`/admin/base-recipes?menu=${report.source_id}`}>
                        {copy("เปิดเมนูต้นแบบฉบับปัจจุบัน", "Open current base menu")}
                    </Link>
                )}
                {report.displayed_snapshot && <details className="admin-disclosure">
                    <summary>
                        {copy("ดูข้อมูลที่แสดงกับผู้แจ้งเพิ่มเติม", "View additional details shown to the reporter")}
                    </summary>
                    <Snapshot snapshot={report.displayed_snapshot} copy={copy} />
                </details>}
            </section>
        </>}
    </div>;
}

export default function AdminRecipeReports() {
    const { user } = useAuth();
    const { locale } = useLocale();
    const copy = (th, en) => locale === "en" ? en : th;
    const [search, setSearch] = useSearchParams();
    const [source, setSource] = useState("");
    const [status, setStatus] = useState("");
    const [cursors, setCursors] = useState([]);
    if (!user?.is_admin) return <Navigate to="/home" replace />;

    const id = search.get("report");
    const selectedId = id && /^\d+$/.test(id) ? id : null;
    return <AdminLayout copy={copy} title={copy("รายงานปัญหาสูตร", "Recipe reports")}>
        {selectedId ? <ReportDetail key={selectedId} id={selectedId} copy={copy} locale={locale} goBack={() => setSearch({})} />
            : <ReportQueue copy={copy} locale={locale} source={source} status={status} cursor={cursors.at(-1)}
                onSource={value => { setSource(value); setCursors([]); }}
                onStatus={value => { setStatus(value); setCursors([]); }}
                onSelect={report => setSearch({ report })}
                onNext={cursor => setCursors(current => [...current, cursor])}
                onPrevious={() => setCursors(current => current.slice(0, -1))} />}
    </AdminLayout>;
}

import { useEffect } from "react";
import { ChevronRight } from "lucide-react";
import { AdminEmpty, AdminSearchInput, AdminStatus } from "./AdminLayout";
import { Field, ResourceFeedback } from "./AdminCatalogControls";
import { field, useAdminResource } from "./adminCatalogApi";
import { draftTarget, fieldLabels, filterDrafts, issueLabels } from "./draftReadiness";

const states = {
    ready: ["พร้อมเผยแพร่", "Ready to publish", "success"],
    blocked: ["รอแก้ไข", "Needs edits", "warning"],
    stale: ["ฉบับเดิมเปลี่ยน", "Revision changed", "danger"],
    published: ["เผยแพร่ฉบับนี้แล้ว", "Already published", "neutral"],
};

function Result({ state, copy }) {
    const [th, en, tone] = states[state];
    return <AdminStatus tone={tone}>{copy(th, en)}</AdminStatus>;
}

export function MenuViews({ copy, checking, setParams }) {
    return <div className="draft-views">
        <button type="button" aria-pressed={!checking} onClick={() => setParams({})}>{copy("รายการเมนู", "Menus")}</button>
        <button type="button" aria-pressed={checking} onClick={() => setParams({ view: "readiness" })}>
            {copy("ตรวจความพร้อม", "Check readiness")}
        </button>
    </div>;
}

export default function AdminDraftReadiness({ copy, params, setParams }) {
    const resource = useAdminResource("/base-recipes/readiness");
    const q = params.get("q") || "";
    const issue = params.get("issue") || "";
    const last = params.get("last");
    const filters = {
        "": ["ทุกสถานะ", "All drafts"],
        ...states,
        catalog_ingredient_unavailable: ["ต้องเลือกวัตถุดิบ", "Ingredient needed"],
        imported_ingredient_needs_review: ["รอทวนข้อความต้นทาง", "Source text to review"],
        quantity: ["ทวนปริมาณหรือหน่วย", "Review quantity or unit"],
        servings: ["ข้อมูลเสิร์ฟไม่ครบ", "Serving details missing"],
    };
    const items = resource.data ?? [];
    const visible = filterDrafts(items, q, issue);
    const update = (query, filter) => setParams({ view: "readiness", ...(query && { q: query }),
        ...(filter && { issue: filter }) }, { replace: true });
    const open = item => setParams({ view: "draft", menu: item.id, from: "readiness",
        q, issue, target: draftTarget(item, issue), version: item.version });
    useEffect(() => {
        if (last && resource.data) {
            const button = document.getElementById("open-draft-" + last) ?? document.getElementById("draft-search");
            button?.focus();
        }
    }, [last, resource.data]);
    const headings = [copy("ร่างเมนู", "Draft"), copy("เชื่อมชื่อ", "Linked"), copy("ปริมาณและหน่วย", "Qty & unit"),
        copy("รอทวนข้อความ", "Source review"), copy("เสิร์ฟ", "Servings"), copy("ผลตรวจ", "Status")];
    return <section className="draft-queue">
        <div className="draft-tools">
            <Field label={copy("ค้นหาชื่อหรือรหัสร่าง", "Search by name or draft ID")}>
                <AdminSearchInput id="draft-search" className={field} maxLength={200} value={q}
                    onChange={event => update(event.target.value, issue)} />
            </Field>
            <Field label={copy("กรองตามงาน", "Filter drafts")}>
                <select className={field} value={issue} onChange={event => update(q, event.target.value)}>
                    {Object.entries(filters).map(([key, label]) => <option key={key} value={key}>{copy(...label)}</option>)}
                </select>
            </Field>
        </div>
        <ResourceFeedback resource={resource} copy={copy} />
        {resource.data && <>
            <div className="draft-count">
                <span role="status">{copy("แสดง", "Showing")} <strong>{visible.length}</strong> {copy("จาก", "of")} {items.length} {copy("ร่างที่บันทึก", "saved drafts")}</span>
                {(q || issue) && <button type="button" onClick={() => update("", "")}>{copy("ล้างตัวกรอง", "Clear filters")}</button>}
            </div>
            {visible.length === 0 ? <AdminEmpty>{items.length ? copy("ไม่พบร่างที่ตรงกับตัวกรอง", "No matching drafts")
                : copy("ยังไม่มีร่างที่บันทึก", "No saved drafts yet")}</AdminEmpty> :
                <table className="draft-table">
                    <thead><tr>{headings.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
                    <tbody>{visible.map(item => {
                        const { total, linked, measured, imported } = item.counts;
                        return <tr key={item.id}>
                            <th scope="row"><button type="button" id={"open-draft-" + item.id} onClick={() => open(item)}>
                                <span>#{item.id}</span> {item.name}<ChevronRight size={18} aria-hidden="true" />
                            </button></th>
                            <td data-label={headings[1]}>{linked}/{total}</td>
                            <td data-label={headings[2]}>{measured}/{total}</td>
                            <td data-label={headings[3]}>{imported} {copy("แถว", imported === 1 ? "row" : "rows")}</td>
                            <td data-label={headings[4]}>{item.servings ?? copy("ยังไม่ระบุ", "Missing")}</td>
                            <td data-label={headings[5]}><Result state={item.state} copy={copy} /></td>
                        </tr>;
                    })}</tbody>
                </table>}
        </>}
    </section>;
}

const limitations = {
    quantity_to_taste: ["มีเฉพาะหมายเหตุ จึงไม่รวมในยอด", "Note only, excluded"],
    quantity_unresolved: ["แปลงปริมาณไม่ได้", "Cannot convert quantity"],
    composition_unavailable: ["ไม่มีแหล่งโภชนาการ", "Nutrition unavailable"],
    macro_incomplete: ["สารอาหารไม่ครบ", "Missing nutrients"],
    portion_unverified: ["น้ำหนักต่อหน่วยเป็นค่าประมาณ", "Estimated portion weight"],
    source_unverified: ["หลักฐานยังไม่ครบ", "Incomplete source evidence"],
    proxy_composition: ["ใช้วัตถุดิบเทียบ", "Substitute composition"],
    derived_macros: ["ใช้สารอาหารที่คำนวณเพิ่มเติม", "Derived nutrients"],
};

function NutritionPreview({ preview, servings, copy }) {
    if (!preview) return <p>{!servings ? copy("ระบุจำนวนเสิร์ฟเพื่อคำนวณโภชนาการต่อเสิร์ฟ", "Enter servings to calculate nutrition per serving.")
        : copy("ทวนร่างและวัตถุดิบก่อนคำนวณโภชนาการ", "Review the draft and ingredients before calculating nutrition.")}</p>;
    const { nutrition, reasons } = preview;
    const partial = reasons.some(reason => /^(quantity_to_taste|quantity_unresolved|composition_unavailable|macro_incomplete): /.test(reason));
    const nutrients = [
        ["calories", copy("พลังงาน", "Energy"), "kcal"], ["protein_g", copy("โปรตีน", "Protein"), "g"],
        ["carbs_g", copy("คาร์บ", "Carbs"), "g"], ["fat_g", copy("ไขมัน", "Fat"), "g"],
    ];
    return <div>
        <strong>{partial
            ? copy("โภชนาการบางส่วนต่อเสิร์ฟ", "Partial nutrition per serving")
            : copy("โภชนาการต่อเสิร์ฟ", "Nutrition per serving")}</strong>
        {partial
            ? <p>{copy("รวมเฉพาะวัตถุดิบและสารอาหารที่มีข้อมูลพอคำนวณ", "Includes ingredients and nutrients with enough data to calculate.")}</p>
            : reasons.length > 0 && <span> · {copy("ข้อมูลมีข้อจำกัด", "Limited data")}</span>}
        <dl>{nutrients.map(([key, label, unit]) => <div key={key}><dt>{label}</dt>
            <dd>{nutrition[key] == null ? copy("ไม่ทราบ", "Unknown") : nutrition[key] + " " + unit}</dd></div>)}</dl>
        {reasons.length > 0 && <details>
            <summary>{copy("ดูข้อจำกัด", "View limitations")} ({reasons.length})</summary>
            <ul>{reasons.map(reason => {
                const [code, ...name] = reason.split(": ");
                return <li key={reason}>{name.join(": ")} · {limitations[code] ? copy(...limitations[code]) : code}</li>;
            })}</ul>
        </details>}
    </div>;
}

function focusDraft(target) {
    const element = document.getElementById("draft-" + target);
    if (!element) return;
    element.focus({ preventScroll: true });
    element.scrollIntoView({ block: "center" });
}

export function SavedCheck({ baseline, copy, target, version, message }) {
    const check = baseline.readiness;
    const outdated = version && Number(version) !== baseline.version;
    useEffect(() => {
        if (target) focusDraft(outdated ? "summary" : target);
    }, [target, outdated]);
    if (!check) return <p role="alert">{copy("ยังตรวจร่างไม่ได้ กรุณาโหลดร่างอีกครั้ง", "Readiness unavailable. Reload the draft.")}</p>;
    return <section className="draft-summary" id="draft-summary" tabIndex={-1}>
        {message && <p role="status" className="text-green-800">{message}</p>}
        <div className="flex flex-wrap items-center gap-2">
            <strong>{copy("ผลตรวจร่าง", "Draft check")} #{check.id}</strong>
            <Result state={check.state} copy={copy} />
        </div>
        {outdated && <p>{copy("ร่างเปลี่ยนจากตอนเปิดคิว ตรวจรายการล่าสุดด้านล่าง", "The draft changed since the list loaded. Check the current issues below.")}</p>}
        <p className="flex flex-wrap gap-x-4 gap-y-1">
            <span>{copy("มีปริมาณและหน่วย", "Quantity and unit")} {check.counts.measured}/{check.counts.total}</span>
            <span>{copy("รอทวนข้อความ", "Source review")} {check.counts.imported}</span>
            <span>{copy("มีเฉพาะหมายเหตุ", "Notes only")} {check.counts.notes}</span>
        </p>
        <div className="draft-jumps">
            {check.fields.map(key => <button key={key} type="button" onClick={() => focusDraft(key)}>{copy(...fieldLabels[key])}</button>)}
            {Object.entries(check.rows).map(([code, positions]) => <div key={code}>
                <span className="block">{copy(...issueLabels[code])}</span> {positions.map(n =>
                    <button type="button" key={n} onClick={() => focusDraft("row-" + n)}>{copy("แถว", "Row")} {n}</button>)}
            </div>)}
        </div>
        <NutritionPreview preview={baseline.preview} servings={check.servings} copy={copy} />
    </section>;
}

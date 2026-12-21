import { useState } from "react";
import { Plus } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { CatalogPicker, CatalogStatus, Field, NutritionFacts, QuantityFields, ResourceFeedback, SearchForm } from "./AdminCatalogControls";
import { button, card, errorText, field, listValues, primary, useAdminMutation, useAdminResource } from "./adminCatalogApi";
import { AdminEmpty, AdminRow } from "./AdminLayout";
import { reviewedIngredient } from "../utils/menuIngredientName";
import AdminDraftReadiness, { MenuViews, SavedCheck } from "./AdminDraftReadiness";
import { draftRowIssues, issueLabels } from "./draftReadiness";

const basePath = "/base-recipes";

function quantity(row) {
    if (row.amount == null || row.amount === "") return { amount: null, unit: null, note: row.note?.trim() || null };
    return { amount: Number(row.amount), unit: row.unit || null, note: row.note?.trim() || null };
}

function hasQuantity(row, units) {
    const value = quantity(row);
    return value.amount == null ? Boolean(value.note)
        : Number.isFinite(value.amount) && value.amount > 0 && value.amount <= 100000 && units?.includes(value.unit);
}

function chooseIngredient(current, item) {
    const keep = item.units?.includes(current.unit);
    return {
        ...current, catalog_ingredient_id: item.id, catalog_ingredient: item,
        amount: keep ? current.amount : "", unit: keep ? current.unit : "",
    };
}

function hydrateDraft(draft) {
    const values = draft.data;
    return {
        name: values.name ?? "",
        short_description: values.short_description ?? "",
        image: values.image ?? "",
        tags: values.tags?.join(", ") ?? "",
        servings: values.servings ?? "",
        servings_basis: values.servings_basis ?? "",
        servings_evidence: values.servings_evidence ?? "",
        instructions: values.instructions?.join("\n") ?? "",
        source_ref: values.source_ref ?? "",
        ingredients: (values.ingredients ?? []).map((row, index) => ({ ...row, key: index })),
    };
}

function DraftRow({ row, index, copy, onChange, onRemove, issues }) {
    const [open, setOpen] = useState(false);
    const resource = useAdminResource(row.catalog_ingredient_id && !row.catalog_ingredient ? "/ingredients/" + row.catalog_ingredient_id : null);
    const item = row.catalog_ingredient ?? resource.data;
    const hint = issues.length ? "draft-issue-" + index : undefined;
    return <li className="space-y-3 rounded-xl border border-gray-200 p-3" tabIndex={-1}
        id={"draft-row-" + (index + 1)} aria-describedby={hint}>
        <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold wrap-anywhere">{index + 1}. {item?.name ?? copy("เลือกวัตถุดิบกลาง", "Select catalog ingredient")}</p>
            <button type="button" className={button} onClick={onRemove}>{copy("นำแถวนี้ออก", "Remove row")}</button>
        </div>
        <ResourceFeedback resource={resource} copy={copy} />
        {item && item.status !== "active" && <CatalogStatus status={item.status} copy={copy} />}
        <button type="button" className={button} aria-expanded={open} onClick={() => setOpen(previous => !previous)}>
            {item ? copy("เปลี่ยนวัตถุดิบ", "Change ingredient") : copy("เลือกวัตถุดิบ", "Choose ingredient")}
        </button>
        {open && <CatalogPicker copy={copy} onChoose={chosen => { onChange(chooseIngredient(row, chosen)); setOpen(false); }} />}
        {hint && <p id={hint} className="draft-issue">{issues.map(code => copy(...issueLabels[code])).join(" · ")}</p>}
        <QuantityFields copy={copy} value={row} units={item?.units} onChange={onChange} draftHint={hint} draft />
    </li>;
}

function DraftForm({ id, recipe, initial, copy, onChangeRecipe, active, syncing, onReview }) {
    const [params] = useSearchParams();
    const [jump, setJump] = useState(() => ({ target: params.get("target"), version: params.get("version") }));
    const [baseline, setBaseline] = useState(initial);
    const [values, setValues] = useState(() => hydrateDraft(initial));
    const [lastInitial, setLastInitial] = useState(initial);
    const [message, setMessage] = useState("");
    const [confirmDisable, setConfirmDisable] = useState(false);
    const mutation = useAdminMutation();
    const capture = key => event => setValues(current => ({ ...current, [key]: event.target.value }));
    const changed = JSON.stringify(values) !== JSON.stringify(hydrateDraft(baseline));
    const stale = baseline.stale || (baseline.base_revision != null && baseline.base_revision !== recipe.revision);
    if (lastInitial !== initial) {
        setLastInitial(initial);
        if (!changed) {
            setBaseline(initial);
            setValues(hydrateDraft(initial));
        }
    }
    const lines = values.instructions.split("\n").map(line => line.trim()).filter(Boolean);
    const issues = values.ingredients.map((row, index) => {
        const saved = baseline.data.ingredients?.[row.key];
        const same = saved && row.catalog_ingredient_id === saved.catalog_ingredient_id
            && row.amount === saved.amount && row.unit === saved.unit && row.note === saved.note;
        return draftRowIssues(row, same ? row.key : index, same ? baseline.readiness : null);
    });
    const servings = Number(values.servings);
    const needsServingEvidence = recipe.revision === 0 || servings !== recipe.servings
        || Boolean(recipe.servings_basis || values.servings_basis || values.servings_evidence.trim());
    const checks = [
        [Boolean(values.name.trim()), copy("ชื่อเมนู", "Menu name")],
        [Number.isInteger(servings) && servings > 0 && servings <= 1000, copy("จำนวนเสิร์ฟ", "Serving count")],
        [!needsServingEvidence || Boolean(values.servings_basis && values.servings_evidence.trim()),
            copy("ที่มาและหลักฐานจำนวนเสิร์ฟ", "Serving count basis and evidence")],
        [Boolean(values.source_ref.trim()), copy("แหล่งอ้างอิง", "Source reference")],
        [lines.length > 0, copy("ขั้นตอนการทำ", "Instructions")],
        [values.ingredients.length > 0 && issues.every(row => !row.length),
        copy("วัตถุดิบพร้อมปริมาณและหน่วย หรือหมายเหตุว่าตามชอบ", "Ingredients with quantities and units, or a to-taste note")],
    ];
    const missing = checks.filter(([complete]) => !complete).map(([, label]) => label);

    const save = async event => {
        event.preventDefault();
        const data = {
            name: values.name.trim(), short_description: values.short_description.trim() || null,
            image: values.image.trim() || null, tags: listValues(values.tags), servings: servings || null,
            servings_basis: values.servings_basis || null, servings_evidence: values.servings_evidence.trim() || null,
            instructions: lines, source_ref: values.source_ref.trim() || null,
            ingredients: values.ingredients.map(row => ({
                catalog_ingredient_id: row.catalog_ingredient_id ?? null,
                ...quantity(row), unit: row.unit || null,
            })),
        };
        const result = await mutation.run(request => request(basePath + "/" + id + "/draft", {
            method: "PUT", body: {
                expected_version: baseline.version, expected_revision: recipe.revision,
                rebase: event.nativeEvent.submitter?.value === "rebase", data,
            },
        }));
        if (result) {
            setJump({ target: "summary" });
            setBaseline({ ...result, saved: true });
            setValues(hydrateDraft(result));
            setMessage(copy("บันทึกร่างแล้ว", "Draft saved"));
            onChangeRecipe();
        }
    };
    const updateState = async (kind) => {
        const payload = { expected_revision: recipe.revision };
        if (kind === "publish") payload.expected_version = baseline.version;
        const result = await mutation.run(request => request(basePath + "/" + id + "/" + kind, { method: "POST", body: payload }));
        if (result) {
            setConfirmDisable(false);
            setMessage(kind === "publish" ? copy("เผยแพร่เมนูแล้ว", "Menu published") : copy("ปิดใช้งานแล้ว รายการโปรดเดิมยังอ่านสูตรได้", "Menu disabled. Existing favorites can still read the recipe."));
            if (kind === "publish") setBaseline(current => ({
                ...current, version: result.draft_version ?? current.version + 1,
                base_revision: result.revision, stale: false, saved: false,
            }));
            onChangeRecipe();
        }
    };
    const reloadDraft = async () => {
        const result = await mutation.run(request => request(basePath + "/" + id + "/draft"));
        if (result) {
            setBaseline(result);
            setValues(hydrateDraft(result));
        }
        onChangeRecipe();
    };

    return <section className={card} hidden={!active}>
        <form onSubmit={save} className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-xl font-bold">{copy("ร่างเมนูต้นแบบ", "Base menu draft")}</h2>
                {changed && <p className="text-xs font-semibold text-amber-900">{copy("มีการแก้ไขที่ยังไม่ได้บันทึก", "Unsaved changes")}</p>}
            </div>
            {baseline.saved && !changed && active && <SavedCheck key={baseline.version} baseline={baseline}
                copy={copy} {...jump} message={message} />}
            {stale && <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
                <p role="status">{copy("ฉบับเผยแพร่เปลี่ยนหลังสร้างร่างนี้ ทบทวนวัตถุดิบที่ตรวจแล้วและปรับร่างก่อนยืนยันกับฉบับล่าสุด", "The published menu changed after this draft was created. Review the confirmed ingredients and reconcile this draft before confirming it against the latest revision.")}</p>
                <button type="button" className={button} onClick={onReview}>{copy("ทบทวนวัตถุดิบฉบับล่าสุด", "Review the latest ingredients")}</button>
            </div>}
            <fieldset disabled={mutation.busy} className="min-w-0 space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                    <Field label={copy("ชื่อเมนู (จำเป็น)", "Menu name (required)")}><input className={field} required maxLength={200} value={values.name} onChange={capture("name")} /></Field>
                    <Field label={copy("จำนวนเสิร์ฟ", "Servings")}><input id="draft-servings" type="number" min="1" max="1000" step="1" className={field} value={values.servings} onChange={capture("servings")} /></Field>
                    <Field label={copy("ที่มาของจำนวนเสิร์ฟ", "Serving count basis")}>
                        <select id="draft-servings_evidence" className={field} value={values.servings_basis} onChange={capture("servings_basis")}>
                            <option value="">{copy("ยังไม่ระบุ", "Unspecified")}</option>
                            <option value="source_stated">{copy("ต้นฉบับระบุจำนวนเสิร์ฟ", "Stated by the source")}</option>
                            <option value="team_measured">{copy("ทีมทดลองปรุงและแบ่งเสิร์ฟ", "Portioned by the team after cooking")}</option>
                            <option value="estimated_from_yield">{copy("ประเมินจากหลักฐานผลผลิต", "Estimated from documented yield")}</option>
                        </select>
                    </Field>
                    <Field label={copy("หลักฐานจำนวนเสิร์ฟ (สำหรับแอดมิน)", "Serving count evidence (admin only)")}>
                        <textarea className={field} rows={2} maxLength={2048} value={values.servings_evidence}
                            onChange={capture("servings_evidence")} placeholder={values.servings_basis === "estimated_from_yield"
                                ? copy("เช่น ต้นฉบับตักได้ 2 ชาม ทีมยืนยันว่าหนึ่งชามเป็นหนึ่งเสิร์ฟ", "For example, the source yields two bowls and the team confirmed one bowl per serving") : undefined} />
                    </Field>
                    <Field label={copy("ลิงก์รูป", "Image URL")}><input className={field} value={values.image} maxLength={2048} onChange={capture("image")} /></Field>
                    <Field label={copy("แท็ก คั่นด้วยจุลภาค", "Tags, comma-separated")}><input className={field} value={values.tags} onChange={capture("tags")} /></Field>
                    <Field label={copy("คำอธิบายสั้น", "Short description")}><input className={field} value={values.short_description} onChange={capture("short_description")} /></Field>
                    <Field label={copy("แหล่งอ้างอิงสูตร", "Recipe source")}><input id="draft-source_ref" className={field} value={values.source_ref} maxLength={2048} onChange={capture("source_ref")} /></Field>
                </div>
                <Field label={copy("ขั้นตอนการทำ (หนึ่งขั้นต่อบรรทัด)", "Cooking instructions (one step per line)")}>
                    <textarea id="draft-instructions" className={field} rows={5} value={values.instructions} onChange={capture("instructions")} />
                </Field>
                <section className="space-y-3">
                    <h3 className="font-bold">{copy("วัตถุดิบของเมนู", "Menu ingredients")}</h3>
                    <ul className="space-y-3">
                        {values.ingredients.map((row, index) => <DraftRow key={row.key} row={row} index={index} copy={copy}
                            issues={issues[index]}
                            onChange={next => setValues(current => ({ ...current, ingredients: current.ingredients.map(entry => entry.key === row.key ? next : entry) }))}
                            onRemove={() => setValues(current => ({ ...current, ingredients: current.ingredients.filter(entry => entry.key !== row.key) }))} />)}
                    </ul>
                    <button id="draft-ingredients" className={button} type="button" onClick={() => {
                        setValues(current => ({ ...current, ingredients: [...current.ingredients, {
                            key: Math.max(-1, ...current.ingredients.map(row => row.key)) + 1,
                        }] }));
                    }}>{copy("เพิ่มแถววัตถุดิบ", "Add ingredient row")}</button>
                </section>
            </fieldset>
            {stale ? <button className={primary} type="submit" value="rebase" disabled={mutation.busy || syncing || !values.name.trim()}>
                {copy("ยืนยันร่างกับฉบับล่าสุด", "Confirm draft against the latest revision")}
            </button> : <button className={primary} type="submit" disabled={mutation.busy || syncing || !values.name.trim() || (!changed && baseline.saved)}>
                {copy("บันทึกร่าง", "Save draft")}
            </button>}
        </form>
        <section className="space-y-3 border-t border-gray-200 pt-4">
            <h3 className="font-bold">{copy("เผยแพร่เมนู", "Publish menu")}</h3>
            {missing.length > 0 && <p className="text-sm text-amber-900 wrap-anywhere">{copy("ก่อนเผยแพร่ให้กรอก", "Before publishing, add")}: {missing.join(", ")}</p>}
            {changed && <p className="text-sm text-gray-700">{copy("บันทึกร่างก่อนเผยแพร่", "Save the draft before publishing")}</p>}
            <div className="flex flex-wrap gap-2">
                <button type="button" className={primary} disabled={mutation.busy || syncing || changed || stale || !baseline.saved || missing.length > 0 || baseline.readiness?.state !== "ready"}
                    onClick={() => updateState("publish")}>{copy("เผยแพร่ฉบับนี้", "Publish this revision")}</button>
                {recipe.status === "published" && <button type="button" className={button} disabled={mutation.busy || syncing}
                    onClick={() => setConfirmDisable(current => !current)} aria-expanded={confirmDisable}>{copy("ปิดใช้งาน", "Disable menu")}</button>}
            </div>
            {confirmDisable && <div className="space-y-2 rounded-xl bg-amber-50 p-3">
                <p className="text-sm text-amber-950">{copy("เมนูจะหายจากหน้าค้นหา ผู้ที่บันทึกเป็นรายการโปรดยังอ่านฉบับสุดท้ายได้", "The menu will leave search. Users who favorited it can still read the last published revision.")}</p>
                <button type="button" className={primary} disabled={mutation.busy || syncing} onClick={() => updateState("disable")}>{copy("ยืนยันปิดใช้งาน", "Confirm disabling")}</button>
            </div>}
        </section>
        {message && !baseline.saved && <p role="status" className="text-green-800">{message}</p>}
        {mutation.error && <p role="alert" className="text-red-800">{errorText(mutation.error, copy)}</p>}
        {mutation.error?.status === 409 && <button type="button" className={button} onClick={reloadDraft}>
            {copy("ทิ้งการแก้ไขในหน้านี้และโหลดร่างล่าสุด", "Discard these edits and load the latest draft")}
        </button>}
    </section>;
}

function ReviewRow({ row, copy, chosen, onChange, highlight, readOnly, recommendation }) {
    const [open, setOpen] = useState(highlight && !readOnly);
    return <li className={"space-y-3 rounded-xl border p-3 " + (highlight ? "border-[#B93E25]" : "border-gray-200")}>
        <div className="flex flex-wrap items-center gap-2">
            <strong className="wrap-anywhere">{row.position + 1}. {row.original_name}</strong>
            <CatalogStatus status={row.catalog_ingredient_id == null ? "review" : "verified"} copy={copy} />
        </div>
        <p className="text-sm text-gray-700 wrap-anywhere">{[row.amount, row.unit, row.note].filter(value => value !== null && value !== undefined && value !== "").join(" ") || copy("ไม่มีปริมาณที่ยืนยันได้จากข้อมูลเดิม", "No confirmed quantity in the original data")}</p>
        {recommendation && !row.catalog_ingredient_id && !chosen && <p className="text-sm font-medium wrap-anywhere">
            {copy("ชนิดที่แนะนำในเมนูนี้", "Suggested for this recipe")} · {recommendation[0]}
        </p>}
        {row.catalog_ingredient && <p className="text-sm font-medium">{copy("เชื่อมกับ", "Linked to")} {row.catalog_ingredient.name}</p>}
        {!readOnly && <button type="button" className={button} aria-expanded={open} onClick={() => setOpen(value => !value)}>{copy("ดูและเลือกตัวเลือก", "View and choose a match")}</button>}
        {open && !readOnly && <CatalogPicker copy={copy} suggestions={row.suggestions} onChoose={item => onChange(chooseIngredient(chosen ?? row, item))} />}
        {chosen && !readOnly && <div className="space-y-3 rounded-xl bg-gray-50 p-3">
            <p className="font-semibold wrap-anywhere">{copy("เลือกไว้", "Selected")}: {chosen.catalog_ingredient.name}</p>
            <NutritionFacts item={chosen.catalog_ingredient.nutrition} copy={copy} />
            <QuantityFields copy={copy} value={chosen} units={chosen.catalog_ingredient.units} onChange={onChange} />
            {(row.amount != null || row.catalog_ingredient_id != null) && !hasQuantity(chosen, chosen.catalog_ingredient.units) &&
                <p className="text-sm text-amber-900">{copy("ระบุปริมาณและหน่วยที่รองรับ หรือระบุว่าตามชอบ ก่อนบันทึกตัวแทน", "Set a supported quantity and unit, or mark to taste, before saving this replacement")}</p>}
            <button type="button" className={button} onClick={() => onChange(null)}>{copy("นำตัวเลือกนี้ออก", "Clear this choice")}</button>
        </div>}
    </li>;
}

function MenuReview({ id, recipe, copy, focusRow, onChangeRecipe, active, readOnly }) {
    const resource = useAdminResource(active ? basePath + "/" + id + "/ingredient-links" : null);
    const mutation = useAdminMutation();
    const [selected, setSelected] = useState({});
    const [notice, setNotice] = useState("");
    const [pendingOnly, setPendingOnly] = useState(false);
    const data = resource.data;
    const pending = data?.items.filter(row => row.catalog_ingredient_id == null) ?? [];
    const visible = pendingOnly ? pending : (data?.items ?? []);
    const ready = (data?.items ?? []).filter(row => {
        const value = selected[row.row_id];
        if (!value) return false;
        if (row.catalog_ingredient_id == null && row.amount == null && (value.amount == null || value.amount === "") && !value.note) return true;
        return hasQuantity(value, value.catalog_ingredient.units);
    });

    const confirm = async () => {
        const result = await mutation.run(request => request(basePath + "/" + id + "/ingredient-links/review", {
            method: "POST", body: {
                expected_revision: data.revision,
                items: ready.map(row => ({ row_id: row.row_id, catalog_ingredient_id: selected[row.row_id].catalog_ingredient_id, ...quantity(selected[row.row_id]) })),
            },
        }));
        if (result) {
            setSelected(current => Object.fromEntries(Object.entries(current).filter(([key]) => !ready.some(row => row.row_id === Number(key)))));
            setNotice(copy("บันทึกแถวที่ยืนยันแล้ว", "Confirmed rows saved"));
            resource.reload();
            onChangeRecipe();
        }
    };

    return <section className={card} hidden={!active}>
        <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-bold">{copy("ตรวจวัตถุดิบรายแถว", "Review ingredient matches")}</h2>
            {data && <span className="text-sm font-semibold text-amber-900">{copy("รอตรวจ", "Needs review")} {pending.length}/{data.items.length}</span>}
        </div>
        <ResourceFeedback resource={resource} copy={copy} />
        {data && <>
            {readOnly && <p className="text-sm text-gray-600">{copy("แก้วัตถุดิบจากฉบับร่างก่อนเผยแพร่เมนูนี้", "Edit ingredients in the draft before publishing this menu.")}</p>}
            <details className="space-y-2 rounded-xl bg-gray-50 p-3">
                <summary className="cursor-pointer font-semibold">{copy("ดูขั้นตอนและปริมาณเดิม", "View original steps and amounts")}</summary>
                <ol className="list-decimal space-y-1 pl-5 text-sm">
                    {(data.instructions ?? []).map((step, index) => <li key={index}>{typeof step === "string" ? step : step?.text ?? step?.instruction ?? JSON.stringify(step)}</li>)}
                </ol>
                {(data.ingredient_quantities ?? []).length > 0 && <ul className="space-y-1 text-sm">
                    {data.ingredient_quantities.map((entry, index) => <li key={index}>
                        {entry?.name ? `${entry.name} ${entry.quantity_g == null ? [entry.amount, entry.unit].filter(Boolean).join(" ") : entry.quantity_g + " g"}` : JSON.stringify(entry)}
                    </li>)}
                </ul>}
            </details>
            <label className="inline-flex min-h-11 items-center gap-2">
                <input type="checkbox" className="size-5" checked={pendingOnly} onChange={event => setPendingOnly(event.target.checked)} />
                {copy("เฉพาะแถวรอตรวจ", "Show only rows needing review")}
            </label>
            {visible.length === 0 && <p className="text-gray-600">{copy("ไม่มีแถวในรายการนี้", "No rows to show")}</p>}
            <fieldset disabled={mutation.busy} className="min-w-0">
                <ul className="space-y-3">
                    {visible.map(row => <ReviewRow key={row.row_id} row={row} copy={copy} chosen={selected[row.row_id]} highlight={focusRow === row.row_id} readOnly={readOnly}
                        recommendation={data.revision === recipe.revision && reviewedIngredient(recipe, row.original_name)}
                        onChange={value => setSelected(current => ({ ...current, [row.row_id]: value }))} />)}
                </ul>
            </fieldset>
            {!readOnly && <button type="button" className={primary} disabled={mutation.busy || resource.pending || !ready.length} onClick={confirm}>
                {copy("ยืนยันการจับคู่", "Confirm matching")} ({ready.length})
            </button>}
        </>}
        {notice && <p role="status" className="text-green-800">{notice}</p>}
        {mutation.error && <p role="alert" className="text-red-800">{errorText(mutation.error, copy)}</p>}
        {mutation.error?.status === 409 && <button type="button" className={button} onClick={() => { setSelected({}); resource.reload(); onChangeRecipe(); }}>
            {copy("โหลดแถวฉบับล่าสุด", "Reload current rows")}
        </button>}
    </section>;
}

function MenuDetail({ id, copy, recipe, view, setView, onChangeRecipe, focusRow, syncing }) {
    const [loaded, setLoaded] = useState(view !== "review");
    const resource = useAdminResource(loaded || view !== "review" ? basePath + "/" + id + "/draft" : null);
    const body = resource.data;
    return <>
        <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-xl font-bold">{recipe.name}</h2>
            <CatalogStatus status={recipe.status} copy={copy} />
        </div>
        <div className="flex flex-wrap gap-2">
            <button className={button} type="button" aria-pressed={view !== "review"} onClick={() => { setLoaded(true); setView("draft"); }}>{copy("ร่างและเผยแพร่", "Draft and publish")}</button>
            <button className={button} type="button" aria-pressed={view === "review"} onClick={() => { setLoaded(true); setView("review"); }}>{copy("ตรวจวัตถุดิบรายแถว", "Review ingredient matches")}</button>
        </div>
        {view !== "review" && <ResourceFeedback resource={resource} copy={copy} />}
        {body && <DraftForm id={id} recipe={recipe} initial={body} copy={copy} onChangeRecipe={onChangeRecipe} active={view !== "review"}
            syncing={syncing || resource.pending} onReview={() => setView("review")} />}
        <MenuReview id={id} recipe={recipe} copy={copy} focusRow={focusRow} onChangeRecipe={() => { onChangeRecipe(); resource.reload(); }} active={view === "review"} readOnly={recipe.status !== "published"} />
    </>;
}

export default function AdminBaseRecipes({ copy }) {
    const [params, setParams] = useSearchParams();
    const [query, setQuery] = useState("");
    const [pendingOnly, setPendingOnly] = useState(false);
    const [create, setCreate] = useState(false);
    const [name, setName] = useState("");
    const mutation = useAdminMutation();
    const id = Number(params.get("menu")) || null;
    const view = params.get("view");
    const focusRow = Number(params.get("row")) || null;
    const checking = view === "readiness";
    const fromQueue = params.get("from") === "readiness";
    const resource = useAdminResource(id == null && !checking ? basePath + "?q=" + encodeURIComponent(query) : null);
    const detail = useAdminResource(id == null ? null : basePath + "/" + id);
    const [selection, setSelection] = useState(null);
    const recipe = detail.data ?? (selection?.id === id ? selection : null);
    const open = item => {
        setSelection(item);
        setParams({ menu: String(item.id) });
    };
    const submit = async event => {
        event.preventDefault();
        const result = await mutation.run(request => request(basePath, { method: "POST", body: { name: name.trim() } }));
        if (result) {
            setName("");
            setCreate(false);
            open(result);
        }
    };

    if (id != null) return <div className="space-y-4">
        <button className={button} type="button" onClick={() => setParams(fromQueue ? {
            view: "readiness", q: params.get("q") || "", issue: params.get("issue") || "", last: id,
        } : {})}>{fromQueue ? copy("กลับคิวตรวจความพร้อม", "Back to readiness") : copy("กลับไปรายชื่อเมนู", "Back to base menus")}</button>
        {(!recipe || detail.error) && <ResourceFeedback resource={detail} copy={copy} />}
        {!recipe && !detail.pending && !detail.error && <p className="text-gray-600">{copy("ไม่พบเมนูนี้", "This menu was not found")}</p>}
        {recipe && <MenuDetail key={id} id={id} copy={copy} recipe={recipe} view={view} focusRow={focusRow}
            setView={next => setParams({ ...Object.fromEntries(params), view: next })}
            onChangeRecipe={detail.reload} syncing={detail.pending || Boolean(detail.error)} />}
    </div>;

    const items = resource.data ?? [];
    const visible = pendingOnly ? items.filter(item => item.pending_ingredients?.length) : items;
    const views = <MenuViews copy={copy} checking={checking} setParams={setParams} />;
    if (checking) return <div className="space-y-4">{views}
        <AdminDraftReadiness copy={copy} params={params} setParams={setParams} />
    </div>;
    return <div className="space-y-4">
        {views}
        <section className="admin-panel admin-toolbar">
            <SearchForm label={copy("ค้นหาชื่อเมนูต้นแบบ", "Search base menus by name")} copy={copy} onSearch={setQuery} />
            <label className="admin-toolbar-check">
                <input type="checkbox" className="size-5" checked={pendingOnly} onChange={event => setPendingOnly(event.target.checked)} />
                {copy("รอเปลี่ยนวัตถุดิบ", "Awaiting ingredient replacement")}
            </label>
            <button type="button" className={primary} aria-expanded={create} onClick={() => setCreate(current => !current)}>
                <Plus size={17} aria-hidden="true" />{copy("เพิ่มเมนูต้นแบบ", "Add base menu")}
            </button>
        </section>
        {create && <form onSubmit={submit} className={card}>
            <Field label={copy("ชื่อเมนู (จำเป็น)", "Menu name (required)")}><input className={field} required maxLength={200}
                value={name} disabled={mutation.busy} onChange={event => setName(event.target.value)} /></Field>
            {mutation.error && <p role="alert" className="text-red-800">{errorText(mutation.error, copy)}</p>}
            <button type="submit" className={primary} disabled={mutation.busy || !name.trim()}>{copy("สร้างฉบับร่าง", "Create draft")}</button>
        </form>}
        <ResourceFeedback resource={resource} copy={copy} />
        {resource.data && visible.length === 0 && <AdminEmpty>{copy("ไม่พบเมนูต้นแบบ", "No base menus found")}</AdminEmpty>}
        {visible.length > 0 && <ul className="admin-list">
            {visible.map(item => <AdminRow key={item.id} title={item.name} onClick={() => open(item)}
                aside={<CatalogStatus status={item.status} copy={copy} />}>
                {!!item.pending_ingredients?.length && <span className="admin-row-meta admin-row-meta--warning">
                    {copy("รอเปลี่ยนวัตถุดิบ", "Awaiting ingredient replacement")}: {item.pending_ingredients.join(", ")}
                </span>}
            </AdminRow>)}
        </ul>}
    </div>;
}

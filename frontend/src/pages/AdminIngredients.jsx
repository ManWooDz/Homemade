import { useState } from "react";
import { Plus } from "lucide-react";
import { Link } from "react-router-dom";
import {
    CatalogPicker, CatalogStatus, Field, NutritionFacts, QuantityFields, ResourceFeedback, SearchForm,
} from "./AdminCatalogControls";
import { button, card, errorText, field, listValues, primary, useAdminMutation, useAdminResource } from "./adminCatalogApi";
import { AdminEmpty, AdminRow, AdminStatus } from "./AdminLayout";

function ingredientFields(item) {
    return {
        name: item?.name ?? "",
        aliases: item?.aliases?.join(", ") ?? "",
        image: item?.image ?? "",
        category: item?.category ?? "",
        units: item?.units?.join(", ") ?? "",
        source_ref: item?.source_ref ?? "",
        nutrition: item?.nutrition ?? null,
        nutrition_id: item?.nutrition_id ?? null,
    };
}

function IngredientForm({ initial, copy, onSave, onCancel, onReload, references = [] }) {
    const [values, setValues] = useState(() => ingredientFields(initial));
    const [pickNutrition, setPickNutrition] = useState(false);
    const mutation = useAdminMutation();
    const changed = JSON.stringify(values) !== JSON.stringify(ingredientFields(initial));
    const aliases = listValues(values.aliases);
    const allowedUnits = listValues(values.units);
    const blockedMenus = [...new Set(references.filter(row => row.status === "published" &&
        row.unit && initial?.units?.includes(row.unit) && !allowedUnits.includes(row.unit)).map(row => row.recipe_name))];
    const capture = (key) => (event) => setValues(current => ({ ...current, [key]: event.target.value }));
    const save = async (event) => {
        event.preventDefault();
        const payload = {
            name: values.name.trim(), aliases, image: values.image.trim() || null,
            category: values.category.trim(), units: allowedUnits,
            source_ref: values.source_ref.trim() || null, nutrition_id: values.nutrition_id,
        };
        if (initial) payload.expected_version = initial.version;
        const saved = await mutation.run(request => request(initial ? "/ingredients/" + initial.id : "/ingredients", {
            method: initial ? "PATCH" : "POST", body: payload,
        }));
        if (saved) onSave(saved);
    };

    return <form className={card} onSubmit={save}>
        <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-bold">{initial ? copy("แก้ไขวัตถุดิบ", "Edit ingredient") : copy("เพิ่มวัตถุดิบกลาง", "Add catalog ingredient")}</h2>
            {changed && <p className="text-xs font-semibold text-amber-900">{copy("มีการแก้ไขที่ยังไม่ได้บันทึก", "Unsaved changes")}</p>}
        </div>
        <fieldset disabled={mutation.busy} className="min-w-0 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
                <Field label={copy("ชื่อหลัก (จำเป็น)", "Name (required)")}><input className={field} required maxLength={200} value={values.name} onChange={capture("name")} /></Field>
                <Field label={copy("หมวดหมู่ (จำเป็น)", "Category (required)")}><input className={field} required maxLength={100} value={values.category} onChange={capture("category")} /></Field>
                <div className="min-w-0 space-y-2">
                    <Field label={copy("ชื่อเรียกอื่น", "Other names")}><input className={field} value={values.aliases} onChange={capture("aliases")} aria-describedby="ingredient-alias-help" /></Field>
                    <p id="ingredient-alias-help" className="text-sm text-gray-600">{copy("คั่นชื่อของวัตถุดิบชนิดเดียวกันด้วยจุลภาค เช่น พริกหวาน, พริกระฆัง", "Separate names for the same ingredient with commas, for example bell pepper, sweet pepper.")}</p>
                    {aliases.length > 0 && <ul className="flex flex-wrap gap-2" aria-label={copy("ชื่อเรียกอื่นในฟอร์มนี้", "Other names in this form")}>
                        {aliases.map(name => <li key={name} className="min-w-0 wrap-anywhere"><AdminStatus>{name}</AdminStatus></li>)}
                    </ul>}
                </div>
                <div className="min-w-0 space-y-2">
                    <Field label={copy("หน่วยที่อนุญาต คั่นด้วยจุลภาค", "Allowed units, comma-separated")}>
                        <input className={field} placeholder="g, ml" value={values.units} onChange={capture("units")} aria-describedby="ingredient-unit-help" />
                    </Field>
                    <p id="ingredient-unit-help" className="text-sm text-gray-600">
                        {copy("ตัวอย่าง g, ml · หน่วยที่เมนูเผยแพร่ใช้อยู่ต้องคงไว้", "Example: g, ml. Keep units that published menus still use.")}
                    </p>
                    {allowedUnits.length > 0 && <ul className="flex flex-wrap gap-2" aria-label={copy("หน่วยในฟอร์มนี้", "Units in this form")}>
                        {allowedUnits.map(unit => <li key={unit}><AdminStatus>{unit}</AdminStatus></li>)}
                    </ul>}
                </div>
                <Field label={copy("ลิงก์รูป", "Image URL")}><input className={field} maxLength={2048} value={values.image} onChange={capture("image")} /></Field>
                <Field label={copy("แหล่งยืนยันตัววัตถุดิบ", "Ingredient reference")}><input className={field} maxLength={2048} value={values.source_ref} onChange={capture("source_ref")} /></Field>
            </div>
            <section className="space-y-3 border-t border-gray-200 pt-4">
                <h3 className="font-bold">{copy("โภชนาการอ้างอิง", "Reference nutrition")}</h3>
                <NutritionFacts copy={copy} item={values.nutrition} />
                <div className="flex flex-wrap gap-2">
                    <button type="button" className={button} aria-expanded={pickNutrition} onClick={() => setPickNutrition(value => !value)}>
                        {pickNutrition ? copy("ปิดตัวเลือก", "Close picker") : copy("เลือกข้อมูลอ้างอิง", "Choose nutrition reference")}
                    </button>
                    {values.nutrition_id != null && <button type="button" className={button}
                        onClick={() => setValues(current => ({ ...current, nutrition: null, nutrition_id: null }))}>{copy("ยกเลิกการเชื่อม", "Unlink")}</button>}
                </div>
                {pickNutrition && <CatalogPicker copy={copy} endpoint="/nutrition" nutrition onChoose={item => {
                    setValues(current => ({ ...current, nutrition: item, nutrition_id: item.id }));
                    setPickNutrition(false);
                }} />}
            </section>
        </fieldset>
        {blockedMenus.length > 0 && <p role="alert" className="text-amber-900 wrap-anywhere">
            {copy("หน่วยที่นำออกยังถูกใช้ในเมนู", "A removed unit is still used by")}: {blockedMenus.join(", ")}
        </p>}
        {mutation.error && <p role="alert" className="text-red-800">{errorText(mutation.error, copy)}</p>}
        {mutation.error?.status === 409 && onReload && <button type="button" className={button} onClick={onReload}>
            {copy("ทิ้งการแก้ไขในหน้านี้และโหลดล่าสุด", "Discard these edits and reload")}
        </button>}
        <div className="flex flex-wrap gap-2">
            <button className={primary} type="submit" disabled={mutation.busy || !changed || blockedMenus.length > 0}>{copy("บันทึกวัตถุดิบ", "Save ingredient")}</button>
            <button className={button} type="button" disabled={mutation.busy} onClick={onCancel}>{copy("ยกเลิก", "Cancel")}</button>
        </div>
    </form>;
}

function replacement(row, item) {
    const canKeepUnit = item.units?.includes(row.unit);
    return { item, amount: canKeepUnit ? row.amount : "", unit: canKeepUnit ? row.unit : "", note: row.note };
}

function isReady(plan) {
    return plan?.amount === "" || plan?.amount == null
        ? Boolean(plan?.note?.trim())
        : Number.isFinite(Number(plan.amount)) && Number(plan.amount) > 0 && Number(plan.amount) <= 100000 && plan.item.units?.includes(plan.unit);
}

function References({ item, rows, copy, onReload, reloading }) {
    const [selection, setSelection] = useState({});
    const [picks, setPicks] = useState({});
    const [plans, setPlans] = useState({});
    const [bulk, setBulk] = useState(false);
    const [reviewResult, setReviewResult] = useState(null);
    const mutation = useAdminMutation();
    const editable = item.status === "pending_retirement";
    const busy = mutation.busy || reloading;
    const published = rows.filter(row => row.status === "published");
    const checked = published.filter(row => selection[row.row_id]);
    const ready = published.filter(row => isReady(plans[row.row_id]));
    const choose = (selected, targets) => {
        if (selected.id === item.id) return;
        setPlans(current => ({
            ...current,
            ...Object.fromEntries(targets.map(row => [row.row_id, replacement(row, selected)])),
        }));
        setBulk(false);
        setPicks({});
    };

    const save = async () => {
        const result = await mutation.run(async request => {
            const grouped = new Map();
            for (const row of ready) {
                if (!grouped.has(row.recipe_id)) grouped.set(row.recipe_id, []);
                grouped.get(row.recipe_id).push(row);
            }
            const completed = [];
            const failed = [];
            for (const [recipeId, group] of grouped) {
                try {
                    const links = await request("/base-recipes/" + recipeId + "/ingredient-links");
                    const items = group.map(row => {
                        const current = links.items.find(entry => entry.row_id === row.row_id);
                        if (current?.catalog_ingredient_id !== item.id || current.amount !== row.amount ||
                            current.unit !== row.unit || current.note !== row.note) throw new Error("Reference changed");
                        const plan = plans[row.row_id];
                        return {
                            row_id: row.row_id, catalog_ingredient_id: plan.item.id,
                            amount: plan.amount === "" || plan.amount == null ? null : Number(plan.amount),
                            unit: plan.amount === "" || plan.amount == null ? null : plan.unit || null,
                            note: plan.note?.trim() || null,
                        };
                    });
                    await request("/base-recipes/" + recipeId + "/ingredient-links/review", {
                        method: "POST", body: { expected_revision: links.revision, items },
                    });
                    completed.push(...group.map(row => row.row_id));
                } catch {
                    failed.push(group[0].recipe_name);
                }
            }
            return { completed, failed };
        });
        if (result) {
            setPlans(current => Object.fromEntries(Object.entries(current).filter(([id]) => !result.completed.includes(Number(id)))));
            setSelection({});
            setReviewResult(result);
            onReload();
        }
    };

    const menuCount = new Set(published.map(row => row.recipe_id)).size;
    return <section className={card} id="ingredient-references">
        <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">{copy("เมนูที่ใช้วัตถุดิบนี้", "Menus using this ingredient")}</h2>
            {editable && <span className="rounded-full bg-amber-50 px-3 py-1 text-sm font-semibold text-amber-900">{copy("รอเปลี่ยน", "Awaiting replacement")} {menuCount}</span>}
        </div>
        {rows.length === 0 && <p className="text-gray-600">{copy("ไม่มีเมนูที่อ้างถึง", "No menus reference this ingredient")}</p>}
        {editable && published.length > 0 && <>
            <div className="admin-editor-actions" role="group" aria-label={copy("การแทนวัตถุดิบ", "Ingredient replacement")}>
                <span className="admin-editor-state" role="status">{copy("เลือก", "Selected")} {checked.length} · {copy("พร้อมยืนยัน", "Ready")} {ready.length}</span>
                <button type="button" className={primary} disabled={!ready.length || busy} onClick={save}>
                    {copy("ยืนยันแถวที่พร้อม", "Confirm ready rows")} ({ready.length})
                </button>
            </div>
            <button type="button" className={button} disabled={!checked.length || busy}
                aria-expanded={bulk} onClick={() => setBulk(current => !current)}>
                {copy("เลือกวัตถุดิบแทนแถวที่เลือก", "Choose one replacement for selected rows")}
            </button>
            {bulk && <fieldset disabled={busy}><CatalogPicker copy={copy} onChoose={option => choose(option, checked)} /></fieldset>}
        </>}
        <ul className="space-y-3">
            {rows.map(row => <li key={row.row_id} className="space-y-2 rounded-xl border border-gray-200 p-3">
                <div className="flex flex-wrap items-center gap-2">
                    {editable && row.status === "published" && <label className="admin-touch-check">
                        <input type="checkbox" className="size-5" checked={Boolean(selection[row.row_id])}
                            aria-label={copy("เลือกแถว", "Select row") + " " + row.recipe_name + " " + (row.position + 1)}
                            disabled={busy} onChange={event => setSelection(current => ({ ...current, [row.row_id]: event.target.checked }))} />
                        <span>{copy("เลือกแถว", "Select row")} {row.position + 1}</span>
                    </label>}
                    <Link to={"/admin/base-recipes?menu=" + row.recipe_id + "&view=" + (row.status === "published" ? "review" : "draft") + "&row=" + row.row_id}
                        className="min-h-11 inline-flex items-center font-semibold text-[#9F351F] underline wrap-anywhere">{row.recipe_name}</Link>
                    <CatalogStatus status={row.status} copy={copy} />
                </div>
                <p className="text-sm text-gray-700 wrap-anywhere">{[row.amount, row.unit, row.note].filter(value => value !== null && value !== undefined && value !== "").join(" ") || copy("ยังไม่ระบุปริมาณ", "Quantity not specified")}</p>
                {editable && row.status === "published" && <fieldset disabled={busy} className="min-w-0 space-y-2">
                    <button type="button" className={button} aria-expanded={Boolean(picks[row.row_id])}
                        onClick={() => setPicks(current => ({ ...current, [row.row_id]: !current[row.row_id] }))}>{copy("เลือกตัวแทน", "Choose replacement")}</button>
                    {picks[row.row_id] && <CatalogPicker copy={copy} onChoose={option => choose(option, [row])} />}
                    {plans[row.row_id] && <div className="space-y-2 rounded-xl bg-gray-50 p-3">
                        <p className="font-semibold">{item.name} → {plans[row.row_id].item.name}</p>
                        <QuantityFields copy={copy} value={plans[row.row_id]} units={plans[row.row_id].item.units}
                            onChange={plan => setPlans(current => ({ ...current, [row.row_id]: plan }))} />
                        <NutritionFacts item={plans[row.row_id].item.nutrition} copy={copy} />
                        {!isReady(plans[row.row_id]) && <p className="text-sm text-amber-900">{copy("ตรวจหน่วยและกรอกปริมาณ หรือระบุว่าตามชอบ", "Check the unit and enter a quantity, or specify to taste")}</p>}
                    </div>}
                </fieldset>}
            </li>)}
        </ul>
        {reviewResult?.completed.length > 0 && <p role="status" className="text-green-800">{copy("บันทึกแถวที่ยืนยันแล้ว", "Confirmed rows saved")} {reviewResult.completed.length}</p>}
        {reviewResult?.failed.length > 0 && <p role="alert" className="text-red-800">{copy("ตรวจข้อมูลล่าสุดก่อนลองใหม่", "Check the latest details and try again")}: {reviewResult.failed.join(", ")}</p>}
    </section>;
}

function IngredientDetail({ id, copy, onBack }) {
    const resource = useAdminResource("/ingredients/" + id);
    const references = useAdminResource("/ingredients/" + id + "/references");
    const [editing, setEditing] = useState(false);
    const [message, setMessage] = useState("");
    const mutation = useAdminMutation();
    const item = resource.data;
    async function transition(status) {
        const saved = await mutation.run(request => request("/ingredients/" + id + "/status", {
            method: "PATCH", body: { status, expected_version: item.version },
        }));
        if (saved) {
            setMessage(copy("บันทึกสถานะแล้ว", "Status saved"));
            resource.reload();
            references.reload();
        }
    }
    return <div className="space-y-4">
        <button type="button" className={button} onClick={onBack}>{copy("กลับไปรายการวัตถุดิบ", "Back to ingredients")}</button>
        <ResourceFeedback resource={resource} copy={copy} />
        {message && <p role="status" className="text-green-800">{message}</p>}
        {item && (editing ? <IngredientForm initial={item} references={references.data} copy={copy} onCancel={() => setEditing(false)} onReload={() => {
            setEditing(false);
            resource.reload();
            references.reload();
        }} onSave={() => {
            setEditing(false);
            setMessage(copy("บันทึกวัตถุดิบแล้ว", "Ingredient saved"));
            resource.reload();
            references.reload();
        }} /> : <section className={card}>
            <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-2xl font-bold wrap-anywhere">{item.name}</h2>
                <CatalogStatus status={item.status} copy={copy} />
            </div>
            {item.status === "pending_retirement" && references.data?.some(row => row.status === "published") && <p className="text-sm text-amber-900">
                {copy("เมนูเผยแพร่ยังใช้วัตถุดิบนี้อยู่", "Published menus still use this ingredient.")}{" "}
                <a className="admin-text-action" href="#ingredient-references">{copy("ดูเมนูที่ต้องเปลี่ยน", "View menus needing replacement")}</a>
            </p>}
            <p className="text-sm text-gray-700 wrap-anywhere">{[item.category, item.aliases?.join(", "), item.units?.join(", ")].filter(Boolean).join(" · ")}</p>
            {item.source_ref && <p className="text-sm text-gray-600 wrap-anywhere">{item.source_ref}</p>}
            <NutritionFacts item={item.nutrition} copy={copy} />
            <div className="flex flex-wrap gap-2">
                <button type="button" className={button} disabled={mutation.busy || resource.pending} onClick={() => setEditing(true)}>{copy("แก้ไขวัตถุดิบ", "Edit ingredient")}</button>
                {item.status === "active" && <button type="button" className={button} disabled={mutation.busy || resource.pending} onClick={() => transition("pending_retirement")}>{copy("เริ่มปิดใช้งาน", "Start retirement")}</button>}
                {item.status === "pending_retirement" && <>
                    <button type="button" className={button} disabled={mutation.busy || resource.pending} onClick={() => transition("active")}>{copy("ยกเลิกการปิดใช้", "Cancel retirement")}</button>
                    <button type="button" className={primary} disabled={mutation.busy || resource.pending || references.pending || Boolean(references.error) || !references.data || references.data.some(row => row.status === "published")}
                        onClick={() => transition("inactive")}>{copy("ยืนยันปิดใช้งาน", "Confirm retirement")}</button>
                </>}
                {item.status === "inactive" && <button type="button" className={button} disabled={mutation.busy || resource.pending} onClick={() => transition("active")}>{copy("เปิดใช้งานอีกครั้ง", "Reactivate")}</button>}
            </div>
            {mutation.error && <p role="alert" className="text-red-800">{errorText(mutation.error, copy)}</p>}
            {mutation.error?.status === 409 && <button type="button" className={button} onClick={() => { resource.reload(); references.reload(); }}>{copy("โหลดข้อมูลล่าสุด", "Reload latest data")}</button>}
        </section>)}
        <ResourceFeedback resource={references} copy={copy} />
        {item && <References item={item} rows={references.data ?? []} copy={copy} onReload={references.reload} reloading={references.pending || Boolean(references.error)} />}
    </div>;
}

export default function AdminIngredients({ copy }) {
    const [query, setQuery] = useState("");
    const [id, setId] = useState(null);
    const [creating, setCreating] = useState(false);
    const resource = useAdminResource("/ingredients?q=" + encodeURIComponent(query));
    const goBack = () => { setId(null); resource.reload(); };
    if (id != null) return <IngredientDetail key={id} id={id} copy={copy} onBack={goBack} />;
    if (creating) return <IngredientForm copy={copy} onCancel={() => setCreating(false)}
        onSave={ingredient => { setCreating(false); setId(ingredient.id); }} />;

    return <div className="space-y-4">
        <section className="admin-panel admin-toolbar">
            <SearchForm label={copy("ค้นด้วยชื่อหลักหรือชื่อเรียกอื่น", "Search by name or alias")} copy={copy} onSearch={setQuery} />
            <button type="button" className={primary} onClick={() => setCreating(true)}>
                <Plus size={17} aria-hidden="true" />{copy("เพิ่มวัตถุดิบกลาง", "Add catalog ingredient")}
            </button>
        </section>
        <ResourceFeedback resource={resource} copy={copy} />
        {resource.data?.length === 0 && <AdminEmpty>{copy("ไม่พบวัตถุดิบ", "No ingredients found")}</AdminEmpty>}
        {!!resource.data?.length && <ul className="admin-list">
            {resource.data.map(item => <AdminRow key={item.id} title={item.name} onClick={() => setId(item.id)}
                aside={<CatalogStatus status={item.status} copy={copy} />}>
                <span className="admin-row-meta">{item.category}</span>
                {item.status === "pending_retirement" && <span className="admin-row-meta admin-row-meta--warning">
                    {copy("เมนูค้าง", "Menus pending")} {item.pending_menu_count ?? 0}
                </span>}
            </AdminRow>)}
        </ul>}
    </div>;
}

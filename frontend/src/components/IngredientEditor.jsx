import { useState, useRef } from "react";
import { useLocale } from "../context/LocaleContext";
import { useAuth } from "../context/AuthContext";
import { barcodeProductDescription, toUserIngredientCreate } from "../utils/ingredientPayload";
import { manualNutritionCopy, manualNutritionDraft, parseManualNutrition, sameManualNutrition } from "../utils/manualNutrition";
import { QUANTITY_UNITS } from "../utils/quantityUnits";
import ExpiryTimeField from "./ExpiryTimeField";
import FridgeCatalogPicker from "./FridgeCatalogPicker";
import FridgeNutritionSource from "./FridgeNutritionSource";
import ManualNutritionFields from "./ManualNutritionFields";
import NutritionBox from "./NutritionBox";
import { hasIncompleteExpiryTime, INCOMPLETE_EXPIRY_TIME_MESSAGE } from "../utils/expiry";

export default function IngredientEditor({ ingredient, onSaved, onCancel, onBusyChange, expiryTimeEnabled = false }) {
    const { t, locale } = useLocale();
    const { apiFetch } = useAuth();
    const copy = manualNutritionCopy[locale];
    const [name, setName] = useState(ingredient.name);
    const [catalogItem, setCatalogItem] = useState(ingredient.catalog_ingredient_id != null
        ? { id: ingredient.catalog_ingredient_id }
        : null);
    const [nutritionSource, setNutritionSource] = useState(ingredient.nutrition_source ?? null);
    const [category, setCategory] = useState(ingredient.category || "Other");
    const [quantityAmount, setQuantityAmount] = useState(String(ingredient.quantity_amount ?? ""));
    const [quantityUnit, setQuantityUnit] = useState(ingredient.quantity_unit || "");
    const [expiryDate, setExpiryDate] = useState(ingredient.expiry_date || "");
    const [expiryTime, setExpiryTime] = useState(ingredient.expiry_time ?? "");
    const [busy, setBusy] = useState(false);
    const pending = useRef(false);
    const [error, setError] = useState("");
    const [baseline, setBaseline] = useState(ingredient);
    const [manualDraft, setManualDraft] = useState(() => manualNutritionDraft(ingredient.manual_nutrition));
    const [manualDirty, setManualDirty] = useState(false);
    const [manualConfirmed, setManualConfirmed] = useState(false);
    const [removeManual, setRemoveManual] = useState(false);
    const [manualError, setManualError] = useState("");
    const [conflict, setConflict] = useState(null);
    const savedLabel = baseline.manual_nutrition;
    const catalogIngredientId = catalogItem?.id ?? null;
    const linkChanged = catalogIngredientId !== (baseline.catalog_ingredient_id ?? null);
    const sourceChanged = nutritionSource !== (baseline.nutrition_source ?? null) || Boolean(linkChanged && nutritionSource);
    const productChanged = Boolean(savedLabel && (name.trim() !== baseline.name.trim() || linkChanged));
    const identityChanged = conflict?.latest && conflict.latest.manual_nutrition_identity !== baseline.manual_nutrition_identity;
    const inputClass = "mt-1 w-full min-h-11 rounded-full border border-gray-300 px-4 py-2 bg-white text-gray-900 focus:outline-2 focus:outline-[#EF5A3A]";
    const changeExpiryTime = value => {
        setExpiryTime(value);
        if (error === INCOMPLETE_EXPIRY_TIME_MESSAGE && !hasIncompleteExpiryTime(value)) setError("");
    };
    const changeExpiryDate = value => {
        setExpiryDate(value);
        if (!value) changeExpiryTime("");
    };

    const loadSavedLabel = async () => {
        if (conflict.loading) return;
        setConflict({ loading: true });
        try {
            const response = await apiFetch("/api/user-ingredients");
            const result = await response.json();
            const latest = response.ok && result.status === "success" && result.data?.find(item => item.id === ingredient.id);
            setConflict(latest ? { latest } : { failed: true });
        } catch {
            setConflict({ failed: true });
        }
    };

    const resolveConflict = (keepDraft) => {
        const { latest } = conflict;
        const latestLabel = latest.manual_nutrition;
        if (name === baseline.name) setName(latest.name);
        if (category === (baseline.category || "Other")) setCategory(latest.category || "Other");
        const useLatestLink = (catalogItem?.id ?? null) === (baseline.catalog_ingredient_id ?? null);
        const resolvedCatalogId = useLatestLink ? latest.catalog_ingredient_id : catalogItem?.id;
        if (useLatestLink) {
            setCatalogItem(latest.catalog_ingredient_id == null ? null : { id: latest.catalog_ingredient_id });
        }
        if (resolvedCatalogId == null) setNutritionSource(null);
        else if (!keepDraft || !sourceChanged) setNutritionSource(latest.nutrition_source ?? null);
        if (quantityAmount === String(baseline.quantity_amount ?? "") && quantityUnit === (baseline.quantity_unit || "")) {
            setQuantityAmount(String(latest.quantity_amount ?? ""));
            setQuantityUnit(latest.quantity_unit || "");
        }
        if (expiryDate === (baseline.expiry_date || "") && expiryTime === (baseline.expiry_time ?? "")) {
            setExpiryDate(latest.expiry_date || "");
            setExpiryTime(latest.expiry_time ?? "");
        }
        setBaseline(latest);
        if (keepDraft) {
            if (manualConfirmed) setManualDirty(true);
        } else {
            setManualDraft(manualNutritionDraft(latestLabel));
            setManualDirty(false);
            setRemoveManual(false);
        }
        setManualConfirmed(false);
        setManualError("");
        setConflict(null);
    };

    const save = async (event) => {
        event.preventDefault();
        if (pending.current || conflict) return;
        if (!name.trim()) { setError("กรุณาระบุชื่อวัตถุดิบ"); return; }
        if (expiryTimeEnabled && hasIncompleteExpiryTime(expiryTime)) {
            setError(INCOMPLETE_EXPIRY_TIME_MESSAGE);
            return;
        }
        const amount = quantityAmount.trim();
        if (amount && !(Number.isFinite(Number(amount)) && Number(amount) > 0 && Number(amount) <= 100000)) {
            setError("กรุณาระบุปริมาณมากกว่า 0 และไม่เกิน 100,000"); return;
        }
        setError("");
        let manualValue;
        if (nutritionSource !== "catalog" && removeManual) {
            manualValue = null;
        } else if (nutritionSource !== "catalog" && (manualDirty || manualConfirmed)) {
            const manual = parseManualNutrition(manualDraft);
            if (manual.error) { setManualError(manual.error); return; }
            if (manual.value === undefined && savedLabel) { setManualError("emptyLabel"); return; }
            if (manual.value && (manualConfirmed || !sameManualNutrition(manual.value, savedLabel))) {
                if ((savedLabel?.active === false || productChanged) && !manualConfirmed) {
                    setManualError("confirmRequired");
                    return;
                }
                manualValue = manual.value;
            }
        }
        pending.current = true;
        setBusy(true);
        onBusyChange(true);
        try {
            const payload = toUserIngredientCreate({ name, category, expiryDate, expiryTime: expiryTimeEnabled ? expiryTime : undefined, quantityAmount, quantityUnit,
                catalogIngredientId: linkChanged ? catalogIngredientId : undefined });
            const response = await apiFetch(`/api/user-ingredients/${ingredient.id}`, {
                method: "PUT", headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: payload.name, category: payload.category, expiry_date: payload.expiry_date,
                    expiry_time: payload.expiry_time, quantity_amount: payload.quantity_amount, quantity_unit: payload.quantity_unit,
                    catalog_ingredient_id: payload.catalog_ingredient_id,
                    ...(sourceChanged ? {
                        nutrition_source: nutritionSource,
                        expected_nutrition_source_version: baseline.nutrition_source_version,
                    } : {}),
                    ...(manualValue !== undefined ? {
                        manual_nutrition: manualValue,
                        expected_manual_nutrition_revision: savedLabel?.revision ?? null,
                        expected_manual_nutrition_identity: baseline.manual_nutrition_identity,
                    } : {}),
                }),
            });
            const result = await response.json();
            if (!response.ok || result.status !== "success" || result.data?.id !== ingredient.id) {
                if (response.status === 409 && ["manual_nutrition_changed", "nutrition_source_changed"].includes(result.detail?.code)) {
                    setConflict({});
                } else if (response.status === 409 && result.detail?.code === "catalog_ingredient_unavailable") {
                    setError("รายการกลางนี้เลือกไม่ได้แล้ว กรุณาเลือกรายการอื่นหรือยกเลิกการเชื่อม");
                } else {
                    setError(response.status === 404 ? "ไม่พบวัตถุดิบนี้ กลับไปโหลดตู้เย็นใหม่" : "บันทึกวัตถุดิบไม่สำเร็จ ข้อมูลที่แก้ยังอยู่ กรุณาลองอีกครั้ง");
                }
                return;
            }
            onSaved(result.data);
        } catch {
            setError("บันทึกวัตถุดิบไม่สำเร็จ ข้อมูลที่แก้ยังอยู่ กรุณาลองอีกครั้ง");
        } finally {
            pending.current = false;
            setBusy(false);
            onBusyChange(false);
        }
    };

    return <form noValidate onSubmit={save} aria-label={t("แก้ไขวัตถุดิบ")}>
        <h3 className="text-xl font-bold text-gray-900 mb-4">{t("แก้ไขวัตถุดิบ")}</h3>
        <fieldset disabled={busy} className="space-y-4 disabled:opacity-60">
            <label className="block text-sm font-semibold text-gray-700">{t("ชื่อวัตถุดิบ")}<input autoFocus required maxLength={200} value={name}
                onChange={event => { setName(event.target.value); setManualConfirmed(false); setManualError(""); }} className={inputClass} /></label>
            <FridgeCatalogPicker apiFetch={apiFetch} initialQuery={name} selected={catalogItem}
                onSelect={item => {
                    if ((item?.id ?? null) !== catalogIngredientId) setNutritionSource(item ? "catalog" : null);
                    setCatalogItem(item); setManualConfirmed(false); setManualError("");
                }} disabled={busy} />
            <label className="block text-sm font-semibold text-gray-700">{t("Category")}<select required value={category} onChange={event => setCategory(event.target.value)} className={inputClass}>
                {["Meat & poultry", "Vegetables", "Fruits", "Other"].map(value => <option key={value} value={value}>{t(value)}</option>)}
            </select></label>
            <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm font-semibold text-gray-700 min-w-0">{t("ปริมาณ")}<input type="number" min="0" max="100000" step="any" value={quantityAmount} onChange={event => { setQuantityAmount(event.target.value); if (!event.target.value) setQuantityUnit(""); }} className={inputClass} /></label>
                <label className="block text-sm font-semibold text-gray-700 min-w-0">{t("หน่วย")}<select disabled={!quantityAmount.trim()} value={quantityUnit} onChange={event => setQuantityUnit(event.target.value)} className={inputClass}><option value="">{t("ไม่ได้ระบุ")}</option>{QUANTITY_UNITS.map(value => <option key={value} value={value}>{t(value)}</option>)}</select></label>
            </div>
            <label className="block text-sm font-semibold text-gray-700">{t("วันหมดอายุ (โดยประมาณ)")}<input id="ingredient-expiry" type="date" value={expiryDate} onChange={event => changeExpiryDate(event.target.value)} className={`${inputClass} min-w-0`} /></label>
            {expiryDate && <button type="button" onClick={() => changeExpiryDate("")} className="min-h-11 text-sm text-gray-700 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-[#EF5A3A]">{t("ล้างวันหมดอายุ")}</button>}
            {expiryTimeEnabled && expiryDate && <ExpiryTimeField value={expiryTime} onChange={changeExpiryTime} inputClass={inputClass} />}
            <p className="text-sm text-gray-600">{t("เว้นปริมาณหรือวันหมดอายุว่างได้ หากยังไม่ทราบ")}</p>
            <FridgeNutritionSource apiFetch={apiFetch} item={catalogItem} source={nutritionSource} onChange={source => { setNutritionSource(source); setManualError(""); }}>
            <ManualNutritionFields draft={manualDraft} savedLabel={savedLabel} removing={removeManual} productChanged={productChanged} confirmed={manualConfirmed}
                error={manualError} onChange={(field, value) => {
                    setManualDraft(current => ({ ...current, [field]: value }));
                    setManualDirty(true);
                    setManualError("");
                }}
                onConfirmChange={confirmed => { setManualConfirmed(confirmed); setManualError(""); }}
                onRemoveChange={removing => { setRemoveManual(removing); setManualError(""); }} />
            </FridgeNutritionSource>
            {conflict && <section className="space-y-2 rounded-2xl border border-amber-300 bg-amber-50 p-4">
                <p role="alert" className="text-sm font-medium text-amber-950">{copy.conflict}</p>
                {conflict.latest ? <>
                    <p className="wrap-anywhere text-sm font-semibold text-gray-900">{copy.latestTitle(conflict.latest.name)}</p>
                    {conflict.latest.barcode_product && <p className="wrap-anywhere text-sm text-gray-700">
                        {barcodeProductDescription(conflict.latest.barcode_product)}
                    </p>}
                    {conflict.latest.manual_nutrition
                        ? <NutritionBox nutrition={conflict.latest.manual_nutrition} manual />
                        : <p className="text-sm text-gray-700">{copy.latestMissing}</p>}
                    {identityChanged && <>
                        <p className="text-sm text-amber-950">{copy.identityChanged}</p>
                        <label className="flex min-h-11 items-center gap-2 text-sm text-gray-800">
                            <input type="checkbox" className="size-4 shrink-0 accent-[#B93E25]" checked={Boolean(conflict.reviewed)}
                                onChange={event => setConflict({ ...conflict, reviewed: event.target.checked })} />
                            {copy.reviewProduct}
                        </label>
                    </>}
                    <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => resolveConflict(true)} disabled={identityChanged && !conflict.reviewed}
                            className="min-h-11 rounded-full border border-[#B93E25] px-4 text-sm font-semibold text-[#9F351F] disabled:opacity-60">
                            {removeManual ? copy.keepRemoval : copy.keepDraft}
                        </button>
                        <button type="button" onClick={() => resolveConflict(false)} className="min-h-11 rounded-full border border-gray-400 px-4 text-sm font-semibold text-gray-800">{copy.useLatest}</button>
                    </div>
                </> : <>
                    {conflict.failed && <p role="alert" className="text-sm text-red-700">{copy.loadError}</p>}
                    <button type="button" onClick={loadSavedLabel} disabled={conflict.loading}
                        className="min-h-11 rounded-full border border-[#B93E25] px-4 text-sm font-semibold text-[#9F351F] disabled:opacity-60">
                        {conflict.loading ? copy.loadingLatest : copy.loadLatest}
                    </button>
                </>}
            </section>}
            {!nutritionSource && ingredient.nutrition_data && <p className="text-sm text-gray-600">{t("ข้อมูลโภชนาการยังอ้างอิงสินค้าที่สแกนเดิม การแก้ชื่อไม่เปลี่ยนข้อมูลนี้")}</p>}
            {(error || manualError) && <p role={error ? "alert" : undefined} className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{error ? t(error) : copy[manualError]}</p>}
            <div className="flex gap-3 pt-2">
                <button type="button" onClick={onCancel} className="flex-1 min-h-11 rounded-full border border-gray-300 text-gray-700 font-semibold focus-visible:outline-2 focus-visible:outline-[#EF5A3A]">{t("ยกเลิก")}</button>
                <button type="submit" disabled={Boolean(conflict)} className="flex-1 min-h-11 rounded-full bg-[#EF5A3A] text-white font-semibold focus-visible:outline-2 focus-visible:outline-gray-900 disabled:opacity-60">{t(busy ? "กำลังบันทึก..." : "บันทึก")}</button>
            </div>
        </fieldset>
    </form>;
}

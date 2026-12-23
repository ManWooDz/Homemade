import PageShell from "../components/PageShell";
import { PageBackButton } from "../components/BackButton";
import { useLocale } from "../context/LocaleContext";
import { SuccessToastContext } from "../context/SuccessToastContext";
import { useContext, useState, useRef } from "react";
import { Barcode, Trash2, PenLine } from "lucide-react";
import logo from "../assets/HomeMade_Logo.png";
import BottomMenu from "../components/bottomMenu";
import NutritionBox from "../components/NutritionBox";
import IngredientEditor from "../components/IngredientEditor";
import AppDialog from "../components/AppDialog";
import FoodThumbnail from "../components/FoodThumbnail";
import FridgeNutritionSource from "../components/FridgeNutritionSource";
import { expiryBadgeLabel, sortByExpiry } from "../utils/expiry";
import { useAuth } from "../context/AuthContext";
import { barcodeProductDescription } from "../utils/ingredientPayload";

export default function IngredientDetail({
    ingredient,
    expiryTimeEnabled = false,
    setUserIngredients,
    onBack,
    onDeleted,
    onUpdated,
    barcodeCandidate,
    onScanBarcode,
    onCancelBarcode,
    activeTab,
    setActiveTab,
}) {
    const { t, locale } = useLocale();
    const showSuccessToast = useContext(SuccessToastContext);
    const { apiFetch } = useAuth();
    const [isDeleting, setIsDeleting] = useState(false);
    const [deleteError, setDeleteError] = useState("");
    const [editing, setEditing] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [barcodeError, setBarcodeError] = useState("");
    const editButton = useRef(null);
    const relinkPending = useRef(false);
    const deleteDialog = useRef(null);
    const deletePending = useRef(false);

    if (!ingredient) {
        onBack();
        return null;
    }

    const badge = expiryBadgeLabel(ingredient.expiry_date, locale, ingredient.expiry_time);

    const confirmBarcode = async () => {
        if (relinkPending.current) return;
        relinkPending.current = true;
        setIsSaving(true);
        setBarcodeError("");
        const linkError = "ยืนยันข้อมูลสินค้าจากบาร์โค้ดไม่สำเร็จ ลองอีกครั้ง";
        try {
            const response = await apiFetch(`/api/user-ingredients/${ingredient.id}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ barcode_code: barcodeCandidate.barcode_code }),
            });
            const result = await response.json();
            if (!response.ok || result.status !== "success" || result.data?.id !== ingredient.id) {
                setBarcodeError(response.status === 404 ? "ไม่พบวัตถุดิบนี้ กลับไปโหลดตู้เย็นใหม่" : linkError);
                return;
            }
            setUserIngredients(items => items.map(item => item.id === result.data.id ? { ...result.data, selected: item.selected } : item));
            onUpdated(result.data);
            showSuccessToast(t("บันทึกวัตถุดิบแล้ว"));
        } catch {
            setBarcodeError(linkError);
        } finally {
            relinkPending.current = false;
            setIsSaving(false);
        }
    };

    const handleDelete = async () => {
        if (deletePending.current) return;
        deletePending.current = true;
        setIsDeleting(true);
        setDeleteError("");
        try {
            const response = await apiFetch(
                `/api/user-ingredients/${ingredient.id}`,
                { method: "DELETE" },
            );
            const result = await response.json();
            if (response.ok && result.status === "success") {
                setUserIngredients(
                    items => items.filter(ing => ing.id !== ingredient.id),
                );
                deleteDialog.current?.close();
                onDeleted();
            } else {
                setDeleteError("ลบไม่สำเร็จ ลองใหม่อีกครั้ง");
            }
        } catch {
            setDeleteError("ลบไม่สำเร็จ ลองใหม่อีกครั้ง");
        } finally {
            deletePending.current = false;
            setIsDeleting(false);
        }
    };

    return (
        <PageShell className="ingredient-detail-screen">

                {/* Header Actions */}
                <div className="shrink-0 pt-8 px-6 flex items-center justify-center relative z-20 mb-6">
                    <PageBackButton onClick={onBack} disabled={isSaving} />
                    <img
                        src={logo}
                        alt="HomeMade"
                        className="h-18 object-contain"
                    />
                </div>

                <main className="ingredient-detail-content flex-1 min-h-0 scrollbar-hide px-5 pb-6">
                    {/* Image Preview */}
                    <div className="flex items-center gap-5 mb-8">
                        <div className="w-24 h-24 shrink-0 bg-gray-100 rounded-full overflow-hidden">
                            <FoodThumbnail ingredient image={ingredient.image} category={ingredient.category} />
                        </div>
                        <div className="min-w-0">
                            <h2 className="text-2xl leading-snug font-bold text-gray-900 wrap-anywhere">
                                {ingredient.name}
                            </h2>
                            <p className="mt-2 text-sm leading-relaxed text-gray-600">
                                <span className="block">{t("Category")}</span>
                                <span className="font-medium text-gray-900">{t(ingredient.category)}</span>
                            </p>
                        </div>
                    </div>

                    {editing ? <IngredientEditor
                        ingredient={ingredient}
                        expiryTimeEnabled={expiryTimeEnabled}
                        onBusyChange={setIsSaving}
                        onCancel={() => { setEditing(false); setDeleteError(""); requestAnimationFrame(() => editButton.current?.focus()); }}
                        onSaved={(updated) => {
                            setUserIngredients(items => sortByExpiry(items.map(item => item.id === updated.id ? { ...updated, selected: item.selected } : item)));
                            onUpdated(updated);
                            setEditing(false);
                            showSuccessToast(t("บันทึกวัตถุดิบแล้ว"));
                            requestAnimationFrame(() => editButton.current?.focus());
                        }}
                    /> : <dl className="divide-y divide-gray-200 border-y border-gray-200">
                        <div className="flex items-start justify-between gap-4 py-4">
                            <dt className="text-sm leading-7 text-gray-600">{t("ปริมาณ")}</dt>
                            <dd className="min-w-0 text-right text-lg leading-7 font-semibold text-gray-900 wrap-anywhere">
                                {ingredient.quantity_amount != null ? (
                                    <span>
                                        {ingredient.quantity_amount}
                                        {ingredient.quantity_unit
                                            ? ` ${t(ingredient.quantity_unit)}`
                                            : ""}
                                    </span>
                                ) : (
                                    <span className="text-sm font-normal text-gray-600">{t("ไม่ได้ระบุ")}</span>
                                )}
                            </dd>
                        </div>
                        <div className="flex items-start justify-between gap-4 py-4">
                            <dt className="text-sm leading-7 text-gray-600">{t("วันหมดอายุ (โดยประมาณ)")}</dt>
                            <dd className="min-w-0 text-right leading-7 text-gray-900">
                                {ingredient.expiry_date ? <>
                                    <time dateTime={ingredient.expiry_time ? `${ingredient.expiry_date}T${ingredient.expiry_time}+07:00` : ingredient.expiry_date}
                                        className="font-medium tabular-nums">
                                        {ingredient.expiry_date}{ingredient.expiry_time && ` · ${ingredient.expiry_time} (${t("เวลาไทย")})`}
                                    </time>
                                    {badge && <span className="block mt-1 text-sm leading-relaxed font-medium text-red-700">{badge}</span>}
                                </> : <span className="text-sm text-gray-600">{t("ไม่ได้ระบุ")}</span>}
                            </dd>
                        </div>
                    </dl>}

                    {!editing && !barcodeCandidate && <button
                        ref={editButton}
                        onClick={() => { setEditing(true); setDeleteError(""); }}
                        disabled={isDeleting}
                        className="w-full mt-6 min-h-12 flex items-center justify-center gap-2 rounded-full bg-[#B93E25] text-white font-semibold hover:bg-[#9F351F] transition-colors disabled:opacity-50"
                    ><PenLine className="w-5 h-5" />{t("แก้ไขวัตถุดิบ")}</button>}

                    {!editing && (ingredient.nutrition_source || ingredient.manual_nutrition || ingredient.nutrition_data) && <section className="mt-8 space-y-3" aria-label={t("Nutrition")}>
                        {ingredient.nutrition_source === "catalog" ? <FridgeNutritionSource apiFetch={apiFetch}
                            item={{ id: ingredient.catalog_ingredient_id }} source="catalog" /> : <>
                            <NutritionBox nutrition={ingredient.manual_nutrition} manual />
                            {ingredient.nutrition_source === "manual" && !ingredient.manual_nutrition && <p className="text-sm text-gray-700">{t("ยังไม่มีข้อมูลโภชนาการที่คุณกรอกสำหรับรายการนี้")}</p>}
                            {!ingredient.nutrition_source && <NutritionBox nutrition={ingredient.nutrition_data} />}
                        </>}
                    </section>}

                    {!editing && ingredient.barcode_product && <p className="mt-3 text-sm text-gray-700 wrap-anywhere">
                        {barcodeProductDescription(ingredient.barcode_product)}
                        {!ingredient.nutrition_source && ingredient.barcode_product.active === false && <span className="block">{t("สแกนบาร์โค้ดอีกครั้งเพื่อใช้ข้อมูลฉลากกับสูตร")}</span>}
                    </p>}

                    {barcodeCandidate ? <section className="mt-6 rounded-2xl border border-gray-200 p-4" aria-labelledby="confirm-ingredient-barcode">
                        <h3 id="confirm-ingredient-barcode" className="font-semibold text-gray-900">{t("ยืนยันสินค้าสำหรับวัตถุดิบนี้")}</h3>
                        <p className="mt-2 text-sm text-gray-700 wrap-anywhere">{t("สินค้า {name} · บาร์โค้ด {barcode}", { name: barcodeCandidate.name, barcode: barcodeCandidate.barcode_code })}</p>
                        {barcodeError && <p role="alert" className="mt-2 text-sm text-red-700">{t(barcodeError)}</p>}
                        <div className="mt-3 flex flex-wrap gap-2">
                            <button type="button" onClick={confirmBarcode} disabled={isSaving}
                                className="min-h-11 rounded-full bg-[#B93E25] px-4 text-sm font-semibold text-white disabled:opacity-50">{t(isSaving ? "กำลังบันทึก..." : "ยืนยัน")}</button>
                            <button type="button" onClick={onCancelBarcode} disabled={isSaving}
                                className="min-h-11 rounded-full border border-gray-300 px-4 text-sm font-semibold text-gray-700 disabled:opacity-50">{t("ยกเลิก")}</button>
                        </div>
                    </section> : !editing && onScanBarcode && <button type="button" onClick={onScanBarcode} disabled={isDeleting}
                        className="mt-4 min-h-11 w-full flex items-center justify-center gap-2 rounded-full border border-[#B93E25] px-4 text-sm font-semibold text-[#9F351F] disabled:opacity-50">
                        <Barcode aria-hidden="true" className="w-5 h-5" />{t("สแกนเพื่อผูกบาร์โค้ด")}
                    </button>}

                    {!editing && !barcodeCandidate && <button
                        onClick={() => { setDeleteError(""); deleteDialog.current?.showModal(); }}
                        aria-haspopup="dialog"
                        disabled={isDeleting}
                        className="w-full mt-6 min-h-11 flex items-center justify-center gap-2 rounded-full text-red-700 text-sm font-medium hover:bg-red-50 transition-colors disabled:opacity-50"
                    >
                        <Trash2 className="w-5 h-5" />
                        {isDeleting ? t("กำลังลบ...") : t("ลบออกจาก My Fridge")}
                    </button>}
                </main>

                <AppDialog dialogRef={deleteDialog} busy={isDeleting} title={t('ลบ "{name}" ออกจากตู้เย็นของฉัน?', { name: ingredient.name })}>
                    {deleteError && <p role="alert" className="mt-3 text-sm text-red-800">{t(deleteError)}</p>}
                    <div className="mt-5 flex flex-wrap justify-end gap-2">
                        <button type="button" autoFocus disabled={isDeleting} onClick={() => deleteDialog.current?.close()}
                            className="min-h-11 rounded-full border border-gray-400 px-4 font-semibold hover:bg-gray-100 disabled:opacity-60">{t("ยกเลิก")}</button>
                        <button type="button" disabled={isDeleting} onClick={handleDelete}
                            className="min-h-11 rounded-full bg-red-700 px-4 font-semibold text-white hover:bg-red-800 disabled:opacity-60">{t(isDeleting ? "กำลังลบ..." : "ลบวัตถุดิบ")}</button>
                    </div>
                </AppDialog>

                {/* === Bottom Navigation === */}
                <BottomMenu activeTab={activeTab} setActiveTab={tab => { if (!isSaving) setActiveTab(tab); }} />

        </PageShell>
    );
}

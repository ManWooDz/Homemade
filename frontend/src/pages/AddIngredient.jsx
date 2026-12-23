import PageShell from "../components/PageShell";
import { PageBackButton } from "../components/BackButton";
import { useLocale } from "../context/LocaleContext";
import { useState, useEffect, useRef } from "react";
import { Search, Upload, Loader2 } from "lucide-react";
import logo from "../assets/HomeMade_Logo.png";
import BottomMenu from "../components/bottomMenu";
import NutritionBox from "../components/NutritionBox";
import ManualNutritionFields from "../components/ManualNutritionFields";
import ExpiryTimeField from "../components/ExpiryTimeField";
import FridgeCatalogPicker from "../components/FridgeCatalogPicker";
import AvatarCropper from "../components/AvatarCropper";
import { profileImageError, profileErrorKey } from "../utils/profileValidation";
import { toUserIngredientCreate } from "../utils/ingredientPayload";
import { manualNutritionCopy, manualNutritionDraft, parseManualNutrition } from "../utils/manualNutrition";
import FridgeNutritionSource from "../components/FridgeNutritionSource";
import FoodThumbnail from "../components/FoodThumbnail";
import { hasIncompleteExpiryTime, INCOMPLETE_EXPIRY_TIME_MESSAGE, sortByExpiry } from "../utils/expiry";
import { QUANTITY_UNITS, ENGLISH_QUANTITY_LABELS } from "../utils/quantityUnits";
import { useAuth } from "../context/AuthContext";

const categories = ["Meat & poultry", "Vegetables", "Fruits", "Other"];

export default function AddIngredient({
    setUserIngredients,
    onBack,
    onSaved,
    activeTab,
    setActiveTab,
    prefill,
    recipeIngredient,
    expiryTimeEnabled = false,
}) {
    const { t, locale } = useLocale();
    const { apiFetch } = useAuth();
    const [name, setName] = useState(prefill?.name || recipeIngredient?.name || "");
    const [category, setCategory] = useState(prefill?.category ||
        (recipeIngredient ? (categories.includes(recipeIngredient.category) ? recipeIngredient.category : "Other") : "Meat & poultry"));
    const [catalogItem, setCatalogItem] = useState(recipeIngredient ?? null);
    const [nutritionSource, setNutritionSource] = useState(recipeIngredient ? "catalog" : null);

    const [searchTerm, setSearchTerm] = useState("");
    const [searchResults, setSearchResults] = useState([]);
    const [isSearching, setIsSearching] = useState(false);
    const [searchError, setSearchError] = useState("");
    // Never start blank — an empty src is a real (pre-existing) latent bug:
    // saving before the fallback-image fetch below resolves would send
    // image: "" to the backend, which the browser then warns about when
    // later rendering <img src="">. Seed with the same static fallback path
    // the backend itself defaults to (UserIngredientCreate.image).
    const [selectedImage, setSelectedImage] = useState(
        prefill?.image || recipeIngredient?.image || "/images/No-image-available.png",
    );
    const [isSaving, setIsSaving] = useState(false);
    const [isUploading, setIsUploading] = useState(false);
    const [expiryDate, setExpiryDate] = useState("");
    const [expiryTime, setExpiryTime] = useState("");
    const [quantityAmount, setQuantityAmount] = useState("");
    const [quantityUnit, setQuantityUnit] = useState("");
    const [saveError, setSaveError] = useState("");
    const [manualDraft, setManualDraft] = useState(() => manualNutritionDraft(null));
    const [manualError, setManualError] = useState("");
    const [confirmedName, setConfirmedName] = useState(null);
    const [barcodeLinkFailed, setBarcodeLinkFailed] = useState(false);
    const fileInputRef = useRef(null);
    const [cropSource, setCropSource] = useState("");
    const [uploadError, setUploadError] = useState("");
    const uploadRequest = useRef(null);
    const uploadButton = useRef(null);
    const previousCropSource = useRef("");

    useEffect(() => () => { if (cropSource) URL.revokeObjectURL(cropSource); }, [cropSource]);
    useEffect(() => () => uploadRequest.current?.abort(), []);
    useEffect(() => {
        if (cropSource) previousCropSource.current = cropSource;
        else if (!isUploading && previousCropSource.current) {
            uploadButton.current?.focus();
            previousCropSource.current = "";
        }
    }, [cropSource, isUploading]);

    const closeCrop = () => setCropSource("");

    const inputClass = "w-full min-w-0 min-h-12 bg-white border border-gray-300 rounded-xl px-4 py-3 text-base text-gray-900 placeholder:text-gray-500 focus:outline-2 focus:outline-[#B93E25]";

    useEffect(() => {
        const fetchFallback = async () => {
            try {
                const response = await fetch(
                    "/api/ingredient-images",
                );
                const result = await response.json();
                if (result.status === "success") {
                    // don't stomp an image already set from a barcode prefill
                    setSelectedImage((prev) => prev || result.data.fallback);
                }
            } catch (error) {
                console.error("Error fetching fallback image:", error);
            }
        };
        fetchFallback();
    }, []);

    // debounced online image search, keyed off the ingredient name
    useEffect(() => {
        const query = searchTerm.trim() || name.trim();
        if (!query) {
            setSearchResults([]);
            setSearchError("");
            setIsSearching(false);
            return;
        }
        const controller = new AbortController();
        const timer = setTimeout(async () => {
            setIsSearching(true);
            setSearchError("");
            try {
                const response = await fetch(
                    `/api/ingredient-images/search?q=${encodeURIComponent(query)}`,
                    { signal: controller.signal },
                );
                const result = await response.json();
                if (controller.signal.aborted) return;
                if (response.ok && result?.status === "success" && Array.isArray(result.data?.images)) {
                    setSearchResults(result.data.images.filter(image => typeof image === "string" && image.trim()));
                } else {
                    setSearchResults([]);
                    setSearchError("Search failed");
                }
            } catch {
                if (controller.signal.aborted) return;
                setSearchResults([]);
                setSearchError("Could not reach image search");
            } finally {
                if (!controller.signal.aborted) setIsSearching(false);
            }
        }, 400);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [searchTerm, name]);

    const handleFileChange = (e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file) return;
        const code = profileImageError(file);
        setUploadError(code ? profileErrorKey(code) : "");
        if (!code) setCropSource(URL.createObjectURL(file));
    };

    const uploadCrop = async (blob) => {
        if (uploadRequest.current) return;
        const controller = new AbortController();
        uploadRequest.current = controller;
        closeCrop();
        setIsUploading(true);
        setUploadError("");
        try {
            const formData = new FormData();
            formData.append("file", blob, "ingredient.jpg");
            const response = await fetch(
                "/api/ingredient-images/upload",
                { method: "POST", body: formData, signal: controller.signal },
            );
            const result = await response.json();
            if (controller.signal.aborted) return;
            if (response.ok && result.status === "success") {
                setSelectedImage(result.data.image);
            } else {
                setUploadError("Upload failed");
            }
        } catch {
            if (!controller.signal.aborted) setUploadError("Could not reach upload server");
        } finally {
            uploadRequest.current = null;
            if (!controller.signal.aborted) setIsUploading(false);
        }
    };

    const barcodeCode = prefill?.barcode_code;
    const renamedProduct = barcodeCode && name.trim() !== prefill.name.trim();
    const needsConfirmation = renamedProduct && confirmedName !== name.trim();

    const changeExpiryTime = value => {
        setExpiryTime(value);
        if (saveError === INCOMPLETE_EXPIRY_TIME_MESSAGE && !hasIncompleteExpiryTime(value)) setSaveError("");
    };

    const handleSave = async (withoutBarcode = false) => {
        if (isSaving || isUploading || cropSource) return;
        if (!name.trim()) { setSaveError("กรุณาระบุชื่อวัตถุดิบ"); return; }
        if (needsConfirmation && !withoutBarcode) return;
        if (expiryTimeEnabled && hasIncompleteExpiryTime(expiryTime)) {
            setSaveError(INCOMPLETE_EXPIRY_TIME_MESSAGE);
            return;
        }
        setSaveError("");
        // Backend rejects amount <= 0 or > 100000 with a 422 that retrying
        // never fixes -- min="0" on the input still lets someone type 0,
        // so check before sending instead of showing a generic failure.
        const trimmedAmount = quantityAmount.trim();
        if (trimmedAmount !== "") {
            const parsed = Number(trimmedAmount);
            if (!(parsed > 0 && parsed <= 100000)) {
                setSaveError("กรุณาระบุปริมาณมากกว่า 0 และไม่เกิน 100,000");
                return;
            }
        }
        const manual = nutritionSource === "catalog" ? {} : parseManualNutrition(manualDraft);
        if (manual.error) {
            setManualError(manual.error);
            return;
        }
        setIsSaving(true);
        try {
            const response = await apiFetch(
                "/api/user-ingredients",
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        ...toUserIngredientCreate({
                            name,
                            category,
                            image: selectedImage,
                            expiryDate,
                            expiryTime: expiryTimeEnabled ? expiryTime : undefined,
                            nutritionData: withoutBarcode ? null : prefill?.nutrition_data,
                            quantityAmount,
                            quantityUnit,
                            barcodeCode: withoutBarcode ? null : barcodeCode,
                            catalogIngredientId: catalogItem?.id,
                        }),
                        ...(manual.value ? { manual_nutrition: manual.value } : {}),
                        ...(catalogItem && nutritionSource ? { nutrition_source: nutritionSource } : {}),
                    }),
                },
            );
            const result = await response.json();
            if (response.ok && result.status === "success") {
                // sorted here too — the list only gets re-fetched (and thus
                // re-sorted server-side) on page load, not on every append
                setUserIngredients(
                    (current) => sortByExpiry([...current, result.data]),
                );
                if (onSaved) onSaved(result.data);
                else onBack();
            } else if (response.status === 409 && result.detail?.code === "catalog_ingredient_unavailable") {
                setSaveError(recipeIngredient
                    ? "วัตถุดิบกลางนี้ปิดรับรายการใหม่แล้ว กรุณากลับไปเลือกจากเมนู"
                    : "รายการกลางนี้เลือกไม่ได้แล้ว กรุณาเลือกรายการอื่นหรือยกเลิกการเชื่อม");
            } else if (!withoutBarcode && barcodeCode && response.status === 502) {
                setBarcodeLinkFailed(true);
                setSaveError("ยืนยันข้อมูลสินค้าจากบาร์โค้ดไม่สำเร็จ ลองอีกครั้งหรือบันทึกโดยไม่ผูกบาร์โค้ด");
            } else {
                console.error("Failed to add ingredient", result.message);
                setSaveError("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง");
            }
        } catch (error) {
            console.error("Error adding ingredient:", error);
            setSaveError("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง");
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <PageShell className="add-ingredient-screen">

                {/* Header Actions */}
                <div className="shrink-0 pt-8 pb-3 px-6 flex items-center justify-center relative z-20">
                    <PageBackButton onClick={cropSource ? closeCrop : onBack} disabled={isSaving} />
                    <img
                        src={logo}
                        alt="HomeMade"
                        className="h-18 object-contain"
                    />
                </div>

                {cropSource && <AvatarCropper key={cropSource} source={cropSource} title="ครอปรูปวัตถุดิบ" imageLabel="รูปวัตถุดิบ" cropShape="rect" onCancel={closeCrop} onConfirm={uploadCrop} />}
                <main hidden={!!cropSource} className="flex-1 min-h-0 scrollbar-hide px-5 pb-6">
                    <div className="mb-6">
                        <h2 className="text-2xl font-bold text-gray-900">{t("Add Ingredient")}</h2>
                    </div>

                    <div className="flex flex-col gap-6">
                        {/* Image Picker */}
                        <section className="border-b border-gray-200 pb-6" aria-labelledby="ingredient-image-heading">
                            <div className="flex items-center gap-4 mb-4">
                                <div className="w-16 h-16 shrink-0 rounded-xl bg-gray-50 overflow-hidden">
                                    <FoodThumbnail ingredient image={selectedImage} category={category} />
                                </div>
                                <h3 id="ingredient-image-heading" className="text-lg font-bold text-gray-900">{t("Find an Image")}</h3>
                            </div>
                            <div className="relative mb-3">
                                <Search className="w-4 h-4 text-gray-400 absolute left-4 top-1/2 -translate-y-1/2" />
                                <input
                                    type="text"
                                    aria-labelledby="ingredient-image-heading"
                                    placeholder={
                                        name.trim()
                                            ? t('ค้นหารูป "{name}"...', { name: name.trim() })
                                            : t("Search online images...")
                                    }
                                    className={`${inputClass} pl-10`}
                                    value={searchTerm}
                                    onChange={(e) =>
                                        setSearchTerm(e.target.value)
                                    }
                                />
                            </div>

                            {isSearching && (
                                <div role="status" className="flex items-center gap-2 text-sm text-gray-600 py-2">
                                    <Loader2 className="w-4 h-4 animate-spin" />{t("Searching...")}</div>
                            )}

                            {!isSearching && searchError && (
                                <p role="alert" className="text-sm text-red-700 py-2">
                                    {t(searchError)}{t("— try uploading a photo instead.")}</p>
                            )}

                            {!isSearching &&
                                !searchError &&
                                searchResults.length === 0 && (
                                    <p className="text-sm leading-relaxed text-gray-600 py-2">{t("No results yet. Type an ingredient name to search, or upload your own.")}</p>
                                )}

                            {searchResults.length > 0 && (
                                <div className="grid grid-cols-4 gap-3 mb-1">
                                    {searchResults.map((img, idx) => (
                                        <button
                                            key={idx}
                                            disabled={isUploading || isSaving}
                                            aria-label={`${t("Ingredient option")} ${idx + 1}`}
                                            aria-pressed={selectedImage === img}
                                            onClick={() =>
                                                setSelectedImage(img)
                                            }
                                            className={`aspect-square min-w-0 rounded-xl overflow-hidden border-2 transition-colors ${selectedImage === img ? "border-[#B93E25] p-0.5" : "border-transparent"}`}
                                        >
                                            <div className="w-full h-full rounded-xl overflow-hidden">
                                                <img
                                                    src={img}
                                                    alt={t("Ingredient option")}
                                                    className="w-full h-full object-cover"
                                                />
                                            </div>
                                        </button>
                                    ))}
                                </div>
                            )}

                            <input
                                ref={fileInputRef}
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                aria-label={t("เลือกรูป")}
                                className="hidden"
                                onChange={handleFileChange}
                            />
                            <button
                                ref={uploadButton}
                                onClick={() => fileInputRef.current?.click()}
                                disabled={isUploading || isSaving}
                                className="w-full mt-3 min-h-12 flex items-center justify-center gap-2 border border-gray-300 text-gray-700 rounded-xl py-3 text-sm font-medium hover:border-[#B93E25] hover:text-[#B93E25] transition-colors disabled:opacity-50"
                            >
                                {isUploading ? (
                                    <>
                                        <Loader2 className="w-4 h-4 animate-spin" />{t("Uploading...")}</>
                                ) : (
                                    <>
                                        <Upload className="w-4 h-4" />{t("Upload or Take Photo")}</>
                                )}
                            </button>
                            <p className="mt-2 text-sm text-gray-600">{t("JPG, PNG หรือ WebP ไม่เกิน 5 MB")}</p>
                            {uploadError && <p role="alert" className="mt-3 text-sm text-red-700">{t(uploadError)}</p>}
                        </section>

                        {/* Name Input */}
                        <div>
                            <label htmlFor="ingredient-name" className="block text-sm font-semibold text-gray-700 mb-2">{t("Ingredient Name")}</label>
                            <input
                                id="ingredient-name"
                                type="text"
                                placeholder={t("e.g. Eggs, Pork Belly...")}
                                className={inputClass}
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                            />
                            <FridgeCatalogPicker apiFetch={apiFetch} initialQuery={name} selected={catalogItem}
                                fixed={Boolean(recipeIngredient)} disabled={isSaving} onSelect={item => {
                                    setCatalogItem(item);
                                    setNutritionSource(item ? "catalog" : null);
                                    setManualError("");
                                    if (!item) return;
                                    if (!name.trim()) setName(item.name);
                                    if (categories.includes(item.category)) setCategory(item.category);
                                }} />
                        </div>

                        {/* Category Selection */}
                        <fieldset>
                            <legend className="text-sm font-semibold text-gray-700 mb-2">{t("Category")}</legend>
                            <div className="grid grid-cols-2 gap-3">
                                {categories.map((cat) => (
                                    <button
                                        key={cat}
                                        aria-pressed={category === cat}
                                        onClick={() => setCategory(cat)}
                                        className={`min-h-12 py-3 px-4 rounded-xl text-sm font-medium transition-colors ${
                                            category === cat
                                                ? "bg-[#FDECE5] text-[#9F351F] border border-[#B93E25]"
                                                : "bg-white border border-gray-300 text-gray-700 hover:bg-gray-50"
                                        }`}
                                    >
                                        {t(cat)}
                                    </button>
                                ))}
                            </div>
                        </fieldset>

                        {/* Quantity (optional) */}
                        <div>
                            <label htmlFor="ingredient-amount" className="block text-sm font-semibold text-gray-700 mb-2">{t("ปริมาณ (ไม่บังคับ)")}</label>
                            <div className="grid grid-cols-2 gap-3">
                                <input
                                    id="ingredient-amount"
                                    type="number"
                                    inputMode="decimal"
                                    step="any"
                                    min="0"
                                    placeholder={t("เช่น 2")}
                                    className={inputClass}
                                    value={quantityAmount}
                                    onChange={(e) => {
                                        const value = e.target.value;
                                        setQuantityAmount(value);
                                        // Backend rejects a unit with no
                                        // amount -- keep the UI from ever
                                        // reaching that state.
                                        if (!value.trim()) setQuantityUnit("");
                                    }}
                                />
                                <select
                                    aria-label={t("หน่วย")}
                                    value={quantityUnit}
                                    onChange={(e) =>
                                        setQuantityUnit(e.target.value)
                                    }
                                    className={inputClass}
                                >
                                    <option value="">{t("หน่วย")}</option>
                                    {QUANTITY_UNITS.map((unit) => (
                                        <option key={unit} value={unit}>
                                            {locale === "en" ? ENGLISH_QUANTITY_LABELS[unit] : t(unit)}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        {/* Expiry Date (optional) */}
                        <div>
                            <label htmlFor="ingredient-expiry" className="block text-sm font-semibold text-gray-700 mb-2">{t("วันหมดอายุ (โดยประมาณ, ไม่บังคับ)")}</label>
                            <input
                                id="ingredient-expiry"
                                type="date"
                                className={inputClass}
                                value={expiryDate}
                                onChange={event => {
                                    setExpiryDate(event.target.value);
                                    if (!event.target.value) changeExpiryTime("");
                                }}
                            />
                        </div>

                        {expiryTimeEnabled && expiryDate && <ExpiryTimeField value={expiryTime}
                            onChange={changeExpiryTime} inputClass={inputClass} />}

                        <FridgeNutritionSource apiFetch={apiFetch} item={catalogItem} source={nutritionSource} disabled={isSaving} onChange={source => { setNutritionSource(source); setManualError(""); }}>
                        <ManualNutritionFields draft={manualDraft} error={manualError} disabled={isSaving}
                            onChange={(field, value) => {
                                setManualDraft(current => ({ ...current, [field]: value }));
                                setManualError("");
                            }} />
                        </FridgeNutritionSource>

                        {/* Nutrition (read-only, from Open Food Facts scan) */}
                        {!nutritionSource && <NutritionBox nutrition={prefill?.nutrition_data} />}
                        {barcodeCode && <p className="text-sm text-gray-700 wrap-anywhere">
                            {t("สินค้า {name} · บาร์โค้ด {barcode}", { name: prefill.name, barcode: barcodeCode })}
                        </p>}
                        {renamedProduct && <label className="flex items-start gap-2 text-sm text-gray-700">
                            <input type="checkbox" checked={!needsConfirmation}
                                onChange={(event) => setConfirmedName(event.target.checked ? name.trim() : null)} />
                            {t("ฉันเปลี่ยนชื่อที่แสดงและยืนยันว่ายังเป็นสินค้าที่สแกน")}
                        </label>}
                    </div>

                </main>

                <div hidden={!!cropSource} className="page-actions add-ingredient-actions shrink-0 border-t border-gray-200 bg-white px-5 pt-3 pb-4">
                    {(saveError || manualError) && (
                        <p role={saveError || nutritionSource === "catalog" ? "alert" : undefined} className="mb-3 text-pretty text-sm leading-relaxed text-red-700">
                            {saveError ? t(saveError) : manualNutritionCopy[locale][manualError]}
                        </p>
                    )}

                    <button
                        onClick={() => handleSave()}
                        disabled={isSaving || isUploading || needsConfirmation}
                        className="w-full min-h-12 bg-[#B93E25] text-white py-3 px-4 rounded-full text-base font-semibold hover:bg-[#9F351F] disabled:opacity-50 transition-colors flex justify-center items-center"
                    >
                        {isSaving ? t("Saving...") : t("Add to My Fridge")}
                    </button>
                    {(barcodeLinkFailed || needsConfirmation) && <button type="button" onClick={() => handleSave(true)}
                        disabled={!name.trim() || isSaving || isUploading}
                        className="mt-2 min-h-11 w-full rounded-full text-sm font-medium text-[#9F351F] disabled:opacity-50">
                        {t("บันทึกโดยไม่ผูกบาร์โค้ด")}
                    </button>}
                </div>

                {/* === Bottom Navigation === */}
                <BottomMenu activeTab={activeTab} setActiveTab={(tab) => { if (!isSaving) setActiveTab(tab); }} />

        </PageShell>
    );
}

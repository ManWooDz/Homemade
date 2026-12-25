import PageShell from "../components/PageShell";
import { PageBackButton } from "../components/BackButton";
import { useLocale } from "../context/LocaleContext";
import NotificationBell from "../components/NotificationBell";
import { useEffect, useState, useRef } from "react";
import { Check, ChefHat, Refrigerator } from "lucide-react";
import logo from "../assets/HomeMade_Logo.png";
import BottomMenu from "../components/bottomMenu";
import { OptionChips } from "../components/OptionPicker";
import { TASTE_ICONS } from "../constants/preferenceIcons";
import { OTHER_OPTION, TASTE_OPTIONS } from "../constants/preferenceOptions";
import CookingPreferenceFields, { PreferenceLoadStatus } from "../components/CookingPreferenceFields";
import useSavedCookingPreferences from "../hooks/useSavedCookingPreferences";
import { cookingPreferenceError, generationPreferences } from "../utils/cookingPreferences.js";
import MacroTargetDialog from "../components/MacroTargetDialog";
import { barcodeProductDescription, isSelectedFridgeIngredient, selectFridgeIngredient, toPresenceIngredients } from "../utils/ingredientPayload";
import { expiryBadgeLabel } from "../utils/expiry";
import { toUserFacingFridgeSelectionError, toUserFacingGenerateError } from "../utils/generateError";
import CustomCookingOptions from "./CustomCookingOptions";

export default function CustomCookingPage({
    userIngredients,
    onBack,
    activeTab,
    setActiveTab,
    apiFetch,
    onRecipeReady,
    onFridgeStale,
    savedDraft,
    notificationCount, onNotifications,
}) {
    const { t, locale } = useLocale();
    const [taste, setTaste] = useState(savedDraft?.taste ?? "");
    const [tasteOther, setTasteOther] = useState(savedDraft?.tasteOther ?? "");
    const [allergyError, setAllergyError] = useState(null);
    const allergyInput = useRef(null);
    const [extra, setExtra] = useState(savedDraft?.extra ?? "");
    const [nutritionTargets, setNutritionTargets] = useState(savedDraft?.nutritionTargets ?? {});
    const preferences = useSavedCookingPreferences(savedDraft?.preferences);
  const preferenceIssue = cookingPreferenceError(preferences.value);
    const [fridgeChoices, setFridgeChoices] = useState(savedDraft?.fridgeChoices ?? []);
    const [menu, setMenu] = useState(null);
    const [selected, setSelected] = useState(null);
    const [recipeError, setRecipeError] = useState(null);
    const [generating, setGenerating] = useState(false);
    const operation = useRef(0);
    const busy = useRef(false);
    useEffect(() => () => { operation.current += 1; }, []);
    const selectedIngredients = fridgeChoices.filter((selected) => userIngredients?.some((ingredient) => (
        isSelectedFridgeIngredient([selected], ingredient)
    )));

    const toggleIngredient = (ingredient) => {
        setFridgeChoices((prev) => isSelectedFridgeIngredient(prev, ingredient)
            ? prev.filter((item) => item.fridge_ingredient_id !== ingredient.id)
            : selectFridgeIngredient(prev, ingredient));
    };

    const post = async (path, input) => {
        const response = await apiFetch(path, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(input),
        });
        const result = await response.json();
        return response.ok ? result : { status: "error", code: result.detail?.code };
    };

    const leaveMenu = () => {
        operation.current += 1;
        busy.current = false;
        setMenu(null);
        setSelected(null);
        setRecipeError(null);
    };

    const requestOptions = async input => {
        if (busy.current) return;
        const serial = ++operation.current;
        busy.current = true;
        setSelected(null);
        setRecipeError(null);
        setMenu({ input, status: "loading", options: [] });
        try {
            const result = await post("/api/custom-cooking/menu-options", input);
            if (serial !== operation.current) return;
            if (result.status === "success") {
                setMenu({ input, status: "ready", options: result.data.options });
            } else if (result.code === "allergy_preferences_ambiguous") {
                leaveMenu();
                setAllergyError("กรุณาระบุอาหารที่แพ้ให้ชัดเจน เช่น แพ้กุ้ง หรือเลือกไม่มีอาการแพ้");
                requestAnimationFrame(() => allergyInput.current?.focus());
            } else {
                if (result.code === "fridge_selection_stale") void onFridgeStale?.();
                const error = toUserFacingFridgeSelectionError(result.code, locale)
                    || t(result.code === "allergy_validation_unavailable"
                        ? "ระบบตรวจสอบสารก่อภูมิแพ้ยังไม่พร้อม จึงยังสร้างสูตรไม่ได้ กรุณาลองใหม่ภายหลัง"
                        : "ขอตัวเลือกเมนูไม่สำเร็จ กรุณาลองอีกครั้ง");
                setMenu({ input, status: "error", options: [], error, code: result.code });
            }
        } catch {
            if (serial === operation.current) setMenu({
                input, status: "error", options: [], error: t("ขอตัวเลือกเมนูไม่สำเร็จ กรุณาลองอีกครั้ง"),
            });
        } finally {
            if (serial === operation.current) busy.current = false;
        }
    };

    const handleGenerateClick = () => {
        if (selectedIngredients.length === 0 || preferences.status !== "ready" || preferenceIssue) return;
        setAllergyError(null);
        void requestOptions({
            ingredients: toPresenceIngredients(selectedIngredients),
            preferences: generationPreferences(preferences.value, taste === OTHER_OPTION ? tasteOther.trim() || OTHER_OPTION : taste, extra),
            ...(Object.keys(nutritionTargets).length > 0 && { nutrition_targets: nutritionTargets }),
            locale,
        });
    };

    const startSelected = async () => {
        const option = menu?.options.find(item => item.id === selected);
        if (!option || busy.current) return;
        const serial = ++operation.current;
        busy.current = true;
        setGenerating(true);
        setRecipeError(null);
        try {
            const result = await post("/api/custom-cooking/recipes", { ...menu.input, selection_token: option.selection_token });
            if (serial !== operation.current) return;
            if (result.status === "success") {
                onRecipeReady(result, { taste, tasteOther, extra, nutritionTargets, fridgeChoices, preferences: preferences.value });
                return;
            }
            if (result.code === "fridge_selection_stale") void onFridgeStale?.();
            const message = toUserFacingFridgeSelectionError(result.code, locale)
                || (["menu_selection_expired", "menu_selection_invalid", "menu_selection_completed"].includes(result.code)
                    ? t("ตัวเลือกชุดนี้ใช้ต่อไม่ได้ กรุณาขอตัวเลือกใหม่")
                    : toUserFacingGenerateError(result.message, locale) || t("สร้างสูตรเมนูนี้ไม่สำเร็จ ลองอีกครั้งหรือเลือกเมนูอื่น"));
            setRecipeError({ code: result.code, message });
        } catch {
            if (serial === operation.current) setRecipeError({ message: t("สร้างสูตรเมนูนี้ไม่สำเร็จ ลองอีกครั้งหรือเลือกเมนูอื่น") });
        } finally {
            if (serial === operation.current) {
                busy.current = false;
                setGenerating(false);
            }
        }
    };

    if (menu) {
        return <CustomCookingOptions options={menu.options} loading={menu.status === "loading"}
            optionError={menu.error} selected={selected} generating={generating} recipeError={recipeError}
            onSelect={id => {
                setSelected(id);
                if (!["menu_selection_invalid", "menu_selection_expired", "menu_selection_completed", "fridge_selection_stale"].includes(recipeError?.code)) setRecipeError(null);
            }}
            onStart={startSelected} onBack={leaveMenu}
            onRetry={menu.code === "fridge_selection_stale" || menu.code === "fridge_selection_conflict"
                ? undefined : () => requestOptions(menu.input)} />;
    }

    return (
        <PageShell className="custom-cooking-screen">

                <header className="pt-8 px-6 flex items-center justify-center relative z-20 mb-6">
                    <PageBackButton onClick={onBack} />
                    <img src={logo} alt="HomeMade" className="h-18 object-contain" />
                    <NotificationBell count={notificationCount} onClick={onNotifications} />
                </header>

                <main className="flex-1 min-h-0 px-6 pb-8">
                    <div className="mb-8">
                        <h1 className="text-2xl font-bold text-gray-900 leading-snug">{t("Custom Cooking")}</h1>
                        <p className="mt-2 text-sm text-gray-600 leading-relaxed">{t("เลือกวัตถุดิบ แล้วปรับสูตรให้เข้ากับคุณ")}</p>
                    </div>

                    <section aria-labelledby="cooking-ingredients" className="mb-8">
                        <h2 id="cooking-ingredients" className="text-lg font-semibold text-gray-900">{t("วัตถุดิบที่ต้องการใช้")}</h2>
                        <p className="mt-1 mb-4 text-sm text-gray-600">{t("เลือกอย่างน้อย 1 อย่าง")}</p>
                        {userIngredients && userIngredients.length > 0 ? (
                            <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-3">
                                {userIngredients.map((ing) => {
                                    const isSelected = isSelectedFridgeIngredient(selectedIngredients, ing);
                                    const expiry = expiryBadgeLabel(ing.expiry_date, locale, ing.expiry_time);
                                    return (
                                        <button key={ing.id} type="button" aria-pressed={isSelected}
                                            onClick={() => toggleIngredient(ing)}
                                            className={"min-h-20 w-full min-w-0 grid grid-cols-[2rem_minmax(0,1fr)_1.25rem] items-center gap-x-2 gap-y-1 p-3 rounded-2xl border text-left transition-colors " + (isSelected ? "bg-[#FDECE5] border-[#B93E25]" : "bg-white border-gray-300 hover:border-gray-400 hover:bg-gray-50")}>
                                            {ing.image ? <img src={ing.image} alt="" className="w-8 h-8 rounded-full object-cover shrink-0"
                                                onError={(event) => { if (event.currentTarget.getAttribute("src") !== logo) event.currentTarget.src = logo; }} />
                                                : <Refrigerator aria-hidden="true" className="w-8 h-8 text-gray-500 shrink-0" />}
                                            <span className="min-w-0 text-sm font-semibold text-gray-900 break-words">{ing.name}
                                                {ing.barcode_product && <span className="block text-xs font-normal text-gray-600">{barcodeProductDescription(ing.barcode_product)}</span>}
                                            </span>
                                            <span aria-hidden="true" className={"w-5 h-5 rounded-full border shrink-0 flex items-center justify-center " + (isSelected ? "bg-[#B93E25] border-[#B93E25] text-white" : "border-gray-400")}>
                                                {isSelected && <Check className="w-3.5 h-3.5" />}
                                            </span>
                                            {expiry && <span className="col-span-3 text-xs text-red-700 leading-relaxed">{expiry}</span>}
                                        </button>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="rounded-2xl bg-gray-50 p-5">
                                <Refrigerator aria-hidden="true" className="w-7 h-7 text-gray-500 mb-3" />
                                <p className="text-sm text-gray-600 leading-relaxed">{t("ตู้เย็นของคุณว่างเปล่า คุณสามารถไปเพิ่มวัตถุดิบได้ที่ My Fridge")}</p>
                                <button type="button" onClick={() => setActiveTab("fridge")} className="mt-3 min-h-11 text-sm font-semibold text-[#B93E25] underline underline-offset-4">{t("ไปที่ตู้เย็นของฉัน")}</button>
                            </div>
                        )}
                    </section>

                    <div className="space-y-8 border-t border-gray-200 pt-8">
                        <fieldset className="min-w-0">
                            <legend className="text-lg font-semibold text-gray-900">{t("รสชาติ")}</legend>
                            <p className="mt-1 mb-3 text-sm text-gray-600">{t("เลือกได้ 1 รสชาติ หรือไม่ระบุ")}</p>
                            <OptionChips options={TASTE_OPTIONS} iconMap={TASTE_ICONS} selected={taste} onToggle={setTaste} />
                            {taste === OTHER_OPTION && (
                                <input type="text" value={tasteOther} onChange={(event) => setTasteOther(event.target.value)}
                                    aria-label={t("ระบุรสชาติที่ต้องการ")} placeholder={t("ระบุรสชาติที่ต้องการ")}
                                    className="mt-4 w-full min-h-12 border border-gray-400 rounded-xl px-4 py-3 text-base text-gray-900 placeholder:text-gray-500" />
                            )}
                        </fieldset>

                        <CookingPreferenceFields value={preferences.value} onChange={preferences.edit} showIcons
                            allergyError={allergyError} allergyInput={allergyInput} onAllergyEdit={() => setAllergyError(null)} />

                        <MacroTargetDialog targets={nutritionTargets} onApply={setNutritionTargets} />
                        <div>
                            <label htmlFor="cooking-extra" className="block text-lg font-semibold text-gray-900">{t("ความต้องการอื่นๆ (ถ้ามี)")}</label>
                            <textarea id="cooking-extra" rows={4} value={extra} onChange={(event) => setExtra(event.target.value)}
                                placeholder={t("เช่น สิ่งที่ต้องระวัง หรือ ลักษณะของเมนูที่อยากได้")}
                                className="mt-3 w-full border border-gray-400 rounded-2xl p-4 text-base text-gray-900 placeholder:text-gray-500 resize-y" />
                        </div>
                    </div>
                </main>

                <div className="page-actions shrink-0 border-t border-gray-200 bg-white px-6 pt-3 pb-4">
                    <p role="status" className="mb-2 text-xs text-gray-600 tabular-nums">
                        {selectedIngredients.length > 0 ? t("เลือกวัตถุดิบแล้ว {count} รายการ", { count: selectedIngredients.length }) : t("เลือกวัตถุดิบอย่างน้อย {count} อย่าง", { count: 1 })}
                    </p>
          <PreferenceLoadStatus status={preferences.status} retry={preferences.retry} />
          {preferences.status === "ready" && preferenceIssue && <p role="status" className="mb-3 text-sm text-gray-700">{t(preferenceIssue)}</p>}
          {allergyError && <p id="allergy-error" role="alert" className="mb-3 text-sm text-red-700 break-words">{t(allergyError)}</p>}
                    <button type="button" onClick={handleGenerateClick} disabled={selectedIngredients.length === 0 || preferences.status !== "ready" || Boolean(preferenceIssue)}
                        aria-busy={false}
                        className="w-full min-h-12 px-4 py-3 bg-[#B93E25] text-white rounded-full text-base font-semibold flex items-center justify-center gap-2 hover:bg-[#9D341F] disabled:bg-gray-200 disabled:text-gray-500 disabled:cursor-not-allowed transition-colors">
                        <ChefHat aria-hidden="true" className="w-5 h-5 shrink-0" />
                        {t("ดูเมนูแนะนำ")}
                    </button>
                </div>
                <BottomMenu activeTab={activeTab} setActiveTab={setActiveTab} />

        </PageShell>
    );
}

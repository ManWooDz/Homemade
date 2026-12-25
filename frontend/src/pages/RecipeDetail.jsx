import PageShell from "../components/PageShell";
import { PageBackButton } from "../components/BackButton";
import RecipeNutrition from "../components/RecipeNutrition";
import RecipeFavoriteButton from "../components/RecipeFavoriteButton";
import RecipeSheet from "../components/RecipeSheet";
import RecipeInstructions from "../components/RecipeInstructions";
import RecipeReportAction from "../components/RecipeReportAction";
import FoodThumbnail from "../components/FoodThumbnail";
import { useLocale } from "../context/LocaleContext";
import { useEffect, useRef, useState } from "react";
import { Star, Clock } from "lucide-react";
import logo from "../assets/HomeMade_Logo.png";

import BottomMenu from "../components/bottomMenu";
import { getTagColor } from "../utils/tagColors";
import { menuIngredientName, reviewedIngredient } from "../utils/menuIngredientName";
import { barcodeProductDescription, matchesCatalogStock, recipeSelection } from "../utils/ingredientPayload.js";

function stockLabel(item) {
  const product = item.barcode_product;
  return [item.name !== product?.name && item.name, barcodeProductDescription(product), item.expiry_date].filter(Boolean).join(" · ");
}

export default function RecipeDetail({
  recipe,
  onBack,
  onConfirm,
  activeTab,
  setActiveTab,
  isFavorite,
  favoritePending,
  onToggleFavorite,
  userIngredients = [],
  savedSelection,
  onAddFridgeItem,
  focusIngredientId,
  addedStockId,
  notice,
  reportFetch,
}) {
    const { t, locale } = useLocale();
  const time = recipe?.estimated_total_time;
  const hasTime = Number.isSafeInteger(time?.min_minutes) && Number.isSafeInteger(time?.max_minutes)
    && time.min_minutes > 0 && time.max_minutes >= time.min_minutes;
  const ingredients = (recipe?.ingredients ?? []).map((ingredient, index) => ({
    ...(typeof ingredient === "string" ? { name: ingredient } : ingredient),
    id: index + 1,
  }));
  const hasRating = Number.isFinite(recipe?.ratings) && recipe.ratings > 0;
  const hasReviews = Number.isSafeInteger(recipe?.review) && recipe.review > 0;
  const description = typeof recipe?.short_description === "string" ? recipe.short_description.trim() : "";
  const [unchecked, setUnchecked] = useState(savedSelection?.unchecked ?? []);
  const [products, setProducts] = useState(savedSelection?.products ?? {});
  const focusIngredient = useRef(null);
  const readOnly = recipe?.availability === "read_only";

  useEffect(() => {
    if (!focusIngredientId) return;
    focusIngredient.current?.focus({ preventScroll: true });
    focusIngredient.current?.scrollIntoView({ block: "center" });
  }, [focusIngredientId]);

  const toggleIngredient = id => setUnchecked(previous =>
    previous.includes(id) ? previous.filter(row => row !== id) : [...previous, id],
  );
  const chooseProduct = (ingredient, product) => {
    setProducts(previous => ({ ...previous, [ingredient.catalog_ingredient_id]: product }));
    if (product) setUnchecked(previous => previous.filter(id => id !== ingredient.id));
  };

  return (
    <PageShell className="recipe-detail-screen" contained>

        {/* Header Actions */}
        <div className="absolute top-8 left-0 right-0 h-18 px-6 flex justify-end items-center z-20">
          <PageBackButton onClick={onBack} />
          <RecipeFavoriteButton key={recipe?.id} name={t(recipe?.name)} saved={isFavorite}
            pending={favoritePending} disabled={recipe?.id == null || (readOnly && !isFavorite)}
            onToggle={() => onToggleFavorite?.(recipe.id)} className="relative" />
        </div>

        {/* Logo & Top Image Area */}
        <div className="pt-8 pb-32 flex flex-col items-center bg-white relative z-10">
          <div className="mb-6">
            <img
              src={logo}
              alt="HomeMade"
              className="h-[72px] object-contain"
            />
          </div>
          {/* Image */}
          <div className="w-64 h-64 rounded-full overflow-hidden shadow-sm">
            <FoodThumbnail image={recipe?.image} />
          </div>
        </div>

        <RecipeSheet>
            <h2 className="recipe-title">
              {t(recipe?.name || "Dishes Name")}
            </h2>
            {notice && <p role="status" className="text-sm leading-relaxed text-gray-700 bg-orange-50 rounded-xl px-3 py-2 mb-3">{t(notice)}</p>}
            {readOnly && <p className="text-sm leading-relaxed text-gray-800 bg-gray-100 rounded-xl px-3 py-2 mb-3">
              {t("เมนูนี้ปิดใช้งานแล้ว คุณยังเปิดอ่านสูตรได้")}
            </p>}
            {reportFetch && <RecipeReportAction apiFetch={reportFetch} recipe={recipe} source="base_recipe"
              sourceId={recipe?.id} sourceRevision={recipe?.revision} />}
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 mb-2">
              <div className="flex items-center gap-2">
                <Star aria-hidden="true" className={`h-5 w-5 ${hasRating ? "fill-orange-400 text-orange-600" : "text-gray-500"}`} />
                <span className="font-bold text-black text-sm">
                  {hasRating ? recipe.ratings : t("ยังไม่มีคะแนน")}
                </span>
                {hasReviews && <span className="text-gray-600 text-sm">{t("{count} รีวิว", { count: recipe.review })}</span>}
              </div>
              <div className="flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-gray-400" />
                <span className="text-gray-500 text-sm">
                  {hasTime ? t("ประมาณ {min}–{max} นาที", { min: time.min_minutes, max: time.max_minutes }) : t("ยังไม่มีข้อมูลเวลา")}
                </span>
              </div>
            </div>

            {hasTime && (
              <p className="text-gray-500 text-xs leading-relaxed mb-4">
                {t("รวมเตรียม ปรุง และรอตามสูตร โดยวัตถุดิบสำเร็จรูปที่ระบุถือว่าเตรียมแล้ว")}
              </p>
            )}

            {recipe?.tags && recipe.tags.length > 0 && (
              <section className="recipe-tags">
                <h3>{t("Tag")}</h3>
                <div className="flex flex-wrap gap-2">
                {recipe.tags.map((tag, i) => (
                  <span
                    key={i}
                    className={`${getTagColor(tag)} text-xs font-medium px-3 py-1 rounded-full`}
                  >
                    {tag}
                  </span>
                ))}
                </div>
              </section>
            )}

            {description && <p className="my-4 text-sm leading-relaxed text-gray-800">{t(description)}</p>}

            {recipe?.servings_basis === "estimated_from_yield" && Number.isSafeInteger(recipe.servings) && recipe.servings > 0 && (
              <p className="text-sm text-gray-700 mb-2">
                {recipe.servings === 1 ? t("ประมาณ 1 เสิร์ฟ") : t("ประมาณ {count} เสิร์ฟ", { count: recipe.servings })}
              </p>
            )}
            <RecipeNutrition recipe={recipe} compact />
            {ingredients.some(ing => ing.catalog_ingredient_id == null && reviewedIngredient(recipe, ing.name)) && (
              <p className="mb-4 text-sm leading-relaxed text-gray-600">
                {t("ชนิดวัตถุดิบที่แนะนำในสูตรนี้ยังไม่ได้ใช้คำนวณโภชนาการทุกรายการ")}
              </p>
            )}

            <h3 className="text-xl font-medium text-black mb-4">{t("Ingredient")}</h3>
            {!readOnly && <p id="recipe-ingredient-help" className="text-sm text-gray-600 leading-relaxed mb-3">
              {t("เลือกวัตถุดิบที่ต้องการใช้ในสูตร")}
            </p>}
            <ul className="flex flex-col gap-3">
              {ingredients.map(ing => {
                const name = menuIngredientName(recipe, ing, locale);
                const options = readOnly ? [] : userIngredients.filter(item => matchesCatalogStock(ing, item));
                if (focusIngredientId === ing.id && addedStockId != null) {
                  options.sort((first, second) => Number(second.id === addedStockId) - Number(first.id === addedStockId));
                }
                const selected = !unchecked.includes(ing.id);
                const product = selected ? products[ing.catalog_ingredient_id] : null;
                const focused = focusIngredientId === ing.id;
                const hasNewOption = focused && options.some(item => item.id === addedStockId);
                const canAdd = !readOnly && ing.catalog_ingredient_id != null
                  && ing.catalog_status === "active" && onAddFridgeItem;
                const hasProvenance = /ข้อความต้นทาง:|\((estimated_weight|explicit_weight|household_conversion)\)|มาตรฐานโครงการ/.test(ing.note ?? "");
                const estimate = hasProvenance && /ปริมาณประมาณ|estimated_weight/.test(ing.note);
                const note = hasProvenance ? (estimate ? t("ปริมาณโดยประมาณ") : "") : ing.note && t(ing.note);
                const choice = item => {
                  const isCurrent = product?.id === item.id
                    && product?.barcode_product?.revision === item.barcode_product?.revision;
                  return <div key={item.id} className="flex flex-wrap items-center justify-between gap-x-3">
                    <span className="min-w-0 text-sm text-gray-800 wrap-anywhere">{stockLabel(item)}</span>
                    {focused && item.id === addedStockId && <span className="text-xs font-semibold text-green-800">{t("เพิ่งเพิ่ม")}</span>}
                    <button type="button" aria-pressed={isCurrent}
                      ref={focused && item.id === addedStockId ? focusIngredient : undefined}
                      onClick={() => chooseProduct(ing, item)}
                      className="min-h-11 rounded-xl px-2 text-sm font-semibold text-[#9F351F] underline underline-offset-2">
                      {t(isCurrent ? "เลือกแล้ว" : "ใช้รายการนี้")}
                    </button>
                  </div>;
                };
                return (
                  <li key={ing.id} className="rounded-2xl bg-[#eeeef0]">
                      <label className={`recipe-ingredient-choice ${readOnly ? "cursor-default!" : ""}`}>
                      <div className="flex items-center gap-4">
                        <span className="w-12 h-12 shrink-0 bg-white rounded-full overflow-hidden p-1 shadow-sm">
                          <FoodThumbnail ingredient image={ing.image} category={ing.catalog_category} className="rounded-full" />
                        </span>
                        <span className="min-w-0">
                          <span className={`block font-medium text-black text-base wrap-anywhere${locale === "en" ? " first-letter:uppercase" : ""}`}>{name}</span>
                          {(ing.amount != null || note) && <span className="block text-sm text-gray-600">
                            {[ing.amount, ing.unit && t(ing.unit), note].filter(value => value != null && value !== "").join(" ")}
                          </span>}
                        </span>
                      </div>
                      {!readOnly && <input type="checkbox" checked={selected} onChange={() => toggleIngredient(ing.id)}
                        aria-label={name} aria-describedby="recipe-ingredient-help" className="h-5 w-5 shrink-0 accent-[#B93E25]" />}
                    </label>
                    {hasProvenance && <details className="px-4 pb-1 text-sm text-gray-700">
                      <summary className="min-h-11 cursor-pointer py-2.5 text-[#9F351F]">{t("ที่มาของปริมาณ")}</summary>
                      <p className="pb-2 whitespace-pre-wrap wrap-anywhere">{ing.note}</p>
                    </details>}
                    {(options.length > 0 || product || canAdd) && <div className="px-3 pb-2">
                      {(options.length > 0 || product) && <span className="inline-block rounded-full bg-green-100 text-green-900 px-2.5 py-1 text-xs font-semibold">
                        {t(product ? "ใช้จาก My Fridge" : "มีใน My Fridge")}
                      </span>}
                      {options.length === 1 && choice(options[0])}
                      {options.length > 1 && <details open={focused || undefined} className="mt-1">
                        <summary className="cursor-pointer min-h-11 py-3 text-sm font-semibold text-gray-800">
                          {t("ตัวเลือกใน My Fridge ({count})", { count: options.length })}
                        </summary>
                        {options.map(choice)}
                      </details>}
                      {product && <div className="flex flex-wrap items-center gap-x-3">
                        {options.length !== 1 && <span className="text-sm text-gray-800 wrap-anywhere">{stockLabel(product)}</span>}
                        <button type="button" className="min-h-11 text-sm font-medium underline underline-offset-2"
                          onClick={() => chooseProduct(ing, null)}>{t("ใช้ชื่อจากเมนูต้นแบบ")}</button>
                      </div>}
                      {canAdd && <button type="button" ref={focused && !hasNewOption ? focusIngredient : undefined}
                        onClick={() => onAddFridgeItem(ing, { unchecked, products })}
                        className="block min-h-11 text-sm font-medium underline underline-offset-2 text-[#9F351F]">
                        {t("เพิ่มรายการใหม่")}
                      </button>}
                    </div>}
                  </li>
                );
              })}
            </ul>
            <RecipeInstructions instructions={recipe?.instructions} compact catalog />
            {!readOnly && <button
              onClick={() => onConfirm(recipeSelection(ingredients, unchecked, products), { unchecked, products })}
              className="recipe-primary-action"
            >{t("ดำเนินการต่อ")}</button>}
        </RecipeSheet>

        {/* === 🔘 Bottom Navigation === */}
        <BottomMenu activeTab={activeTab} setActiveTab={setActiveTab} />

    </PageShell>
  );
}

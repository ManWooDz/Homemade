import PageShell from "../components/PageShell";
import { PageBackButton } from "../components/BackButton";
import { useLocale } from "../context/LocaleContext";
import { useRef, useState } from "react";
import { Star } from "lucide-react";
import RecipeFavoriteButton from "../components/RecipeFavoriteButton";
import logo from "../assets/HomeMade_Logo.png";
import BottomMenu from "../components/bottomMenu";
import RecipeContent from "../components/RecipeContent";
import RecipeSheet from "../components/RecipeSheet";
import RecipeGenerating from "../components/RecipeGenerating";
import RecipeReportAction from "../components/RecipeReportAction";
import AppDialog from "../components/AppDialog";

export default function CookingPage({
  recipe,
  generatedRecipe,
  generateError,
  isGenerating,
  onBack,
  activeTab,
  setActiveTab,
  isCustom,
  onRateRecipe,
  historyItem,
  onToggleFavorite,
  favoritePending,
  reportFetch,
}) {
    const { t } = useLocale();
  console.log("CookingPage");

  const ratingDialog = useRef(null);
  const promptedHistoryId = useRef(null);
  const pendingDestination = useRef(null);
  const ratingPending = useRef(false);
  const [selectedRating, setSelectedRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [selectedTag, setSelectedTag] = useState(null);
  const [feedbackText, setFeedbackText] = useState("");
  const [ratingSubmitting, setRatingSubmitting] = useState(false);
  const [ratingError, setRatingError] = useState("");

  const FEEDBACK_TAGS = ["Delicious", "Great", "Tasty", "Not Bad", "Meh"];
  const FEEDBACK_MAX_LEN = 240;
  const RATING_MESSAGES = {
    1: "Not good at all",
    2: "Could be better",
    3: "It's okay",
    4: "Really good, I like it!",
    5: "Amazing, love it!",
  };

  const leaveRecipe = destination => {
    const historyId = generatedRecipe?._historyId;
    if (ratingDialog.current?.open) return;
    if (historyId == null || historyItem?.stars > 0 || promptedHistoryId.current === historyId) {
      destination();
      return;
    }
    promptedHistoryId.current = historyId;
    pendingDestination.current = destination;
    setSelectedRating(0);
    setHoverRating(0);
    setSelectedTag(null);
    setFeedbackText("");
    setRatingError("");
    ratingDialog.current?.showModal();
  };

  const finishCooking = () => leaveRecipe(() => setActiveTab("home"));

  const submitRating = async () => {
    const historyId = generatedRecipe?._historyId;
    if (historyId == null || !selectedRating || ratingPending.current) return;
    ratingPending.current = true;
    setRatingSubmitting(true);
    setRatingError("");
    try {
      const ok = await onRateRecipe?.(historyId, {
        stars: selectedRating,
        tag: selectedTag,
        feedback: feedbackText,
      });
      if (ok) completeRating();
      else setRatingError("บันทึกไม่สำเร็จ ลองอีกครั้ง");
    } catch {
      setRatingError("บันทึกไม่สำเร็จ ลองอีกครั้ง");
    } finally {
      ratingPending.current = false;
      setRatingSubmitting(false);
    }
  };

  const completeRating = () => {
    const destination = pendingDestination.current;
    pendingDestination.current = null;
    ratingDialog.current?.close();
    destination?.();
  };

  // Loading Screen
  if (isGenerating) {
    return <RecipeGenerating />;
  }

  // Fallback if no recipe generated successfully yet
  if (!generatedRecipe) {
    return (
      <PageShell contained key="error" frameClassName="items-center justify-center space-y-4">

          <p className="text-gray-500">{t("เกิดข้อผิดพลาดในการสร้างสูตรอาหาร")}</p>
          {typeof generateError === "string" && generateError && (
            <p className="text-sm text-gray-600 text-center px-8 max-w-full break-words">
              {generateError}
            </p>
          )}
          <button
            onClick={onBack}
            className="min-h-11 rounded-full bg-[#B93E25] px-6 py-2 font-medium text-white hover:bg-[#9F351F]"
          >{t("กลับไปแก้ไข")}</button>
          <BottomMenu activeTab={activeTab} setActiveTab={setActiveTab} />

      </PageShell>
    );
  }

  const renderRatingModal = () => (
      <AppDialog dialogRef={ratingDialog} busy={ratingSubmitting} title={t("How do you like it?")}
        description={t("Rate your meal with this recipe?")}>
        <fieldset disabled={ratingSubmitting} className="mt-4 min-w-0 space-y-4">

          <div className="flex flex-wrap items-center justify-center gap-1">
            {[1, 2, 3, 4, 5].map((n) => {
              const filled = n <= (hoverRating || selectedRating);
              return (
                <button
                  key={n}
                  type="button"
                  aria-label={t("{count} ดาว", { count: n })}
                  aria-pressed={selectedRating === n}
                  onClick={() => setSelectedRating(n)}
                  onMouseEnter={() => setHoverRating(n)}
                  onMouseLeave={() => setHoverRating(0)}
                  className="flex h-11 w-11 items-center justify-center rounded-lg focus-visible:outline-2 focus-visible:outline-[#B93E25]"
                >
                  <Star
                    aria-hidden="true" className={`w-7 h-7 transition-colors ${
                      filled
                        ? "text-[#B93E25] fill-[#EF5A3A]"
                        : "text-gray-500"
                    }`}
                  />
                </button>
              );
            })}
          </div>

          {selectedRating > 0 && (
            <>
              <p role="status" className="text-center text-sm font-medium text-[#9F351F]">{t(RATING_MESSAGES[selectedRating])}</p>
              <div className="flex flex-wrap justify-center gap-2">
                {FEEDBACK_TAGS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={selectedTag === tag}
                    onClick={() => setSelectedTag(tag)}
                    className={`min-h-11 px-4 rounded-full text-sm font-medium border transition ${
                      selectedTag === tag
                        ? "bg-[#B93E25] text-white border-[#B93E25]"
                        : "bg-white text-gray-700 border-gray-300"
                    }`}
                  >
                    {t(tag)}
                  </button>
                ))}
              </div>

              <label className="block space-y-2 text-sm font-medium text-gray-800">
                <span className="block">{t("Tell us more about your meals ...")}</span>
                <textarea value={feedbackText} onChange={event => setFeedbackText(event.target.value)}
                  maxLength={FEEDBACK_MAX_LEN} placeholder={t("เช่น เผ็ด")}
                  className="block w-full min-h-20 rounded-xl border border-gray-400 p-3 text-base text-gray-900 placeholder:text-gray-500 focus-visible:outline-2 focus-visible:outline-[#B93E25]" />
              </label>
            </>
          )}

          {ratingError && (
            <p role="alert" className="text-sm text-red-800">{t(ratingError)}</p>
          )}
          <button
            type="button"
            onClick={submitRating}
            disabled={!selectedRating}
            className="min-h-11 w-full rounded-full bg-[#B93E25] px-5 font-bold text-white hover:bg-[#9F351F] disabled:bg-gray-200 disabled:text-gray-600"
          >
            {ratingSubmitting ? t("กำลังส่ง...") : t("ส่งคะแนน")}
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" autoFocus onClick={() => { pendingDestination.current = null; ratingDialog.current?.close(); }}
              className="min-h-11 rounded-full border border-gray-400 px-2 text-sm font-semibold text-gray-700 hover:bg-gray-100">{t("อ่านสูตรต่อ")}</button>
            <button type="button" onClick={completeRating}
              className="min-h-11 rounded-full border border-gray-400 px-2 text-sm font-semibold text-gray-700 hover:bg-gray-100">{t("ข้าม")}</button>
          </div>
        </fieldset>
      </AppDialog>
  );

  return (
    <PageShell className="cooking-page-screen" contained key="recipe">

        {/* Header & Logo Area for Both Flows */}
        <div className="pt-8 px-6 flex items-center justify-center relative z-20 shrink-0 mb-4 bg-white">
          <PageBackButton onClick={() => leaveRecipe(onBack)} />
          <RecipeFavoriteButton key={generatedRecipe._historyId ?? generatedRecipe.recipe_name}
            name={generatedRecipe.display_name ?? generatedRecipe.recipe_name} saved={historyItem?.is_favorite} pending={favoritePending}
            disabled={!historyItem} onToggle={() => onToggleFavorite?.(historyItem.id)} className="absolute right-6" />
          <img src={logo} alt="HomeMade" className="h-18 object-contain" />
        </div>

        {!isCustom && (
            <div className="pb-32 flex flex-col items-center bg-white relative z-10 pt-2">
              {/* Image (Fallback to base recipe since LLM doesn't generate images easily) */}
              <div className="w-64 h-64 rounded-full overflow-hidden shadow-sm">
                <img
                  src={recipe?.image || "backend/images/No-image-available.png"}
                  alt={generatedRecipe.recipe_name}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

        )}
        <RecipeSheet inline={isCustom}>
          <RecipeContent key={historyItem?.id ?? generatedRecipe.recipe_name} recipe={generatedRecipe} onDone={finishCooking}
            title={generatedRecipe.display_name ?? generatedRecipe.recipe_name}
            historySaved={generatedRecipe._historyId != null} compact showStepClips
            reportAction={reportFetch && <RecipeReportAction apiFetch={reportFetch} recipe={generatedRecipe}
              source="generated_recipe" sourceId={generatedRecipe._historyId} />} />
        </RecipeSheet>

        {/* Bottom Navigation */}
        <BottomMenu activeTab={activeTab} setActiveTab={tab => leaveRecipe(() => setActiveTab(tab))} />

        {renderRatingModal()}

    </PageShell>
  );
}

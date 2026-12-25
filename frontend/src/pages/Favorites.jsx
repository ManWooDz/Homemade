import PageShell from "../components/PageShell";
import { PageBackButton } from "../components/BackButton";
import { useLocale } from "../context/LocaleContext";
import NotificationBell from "../components/NotificationBell";
import { useState } from "react";
import { BookOpen, Plus, Sparkles, Star } from "lucide-react";
import RecipeFavoriteButton from "../components/RecipeFavoriteButton";
import MenuCardImage, { MenuCardSkeletons } from "../components/MenuCardImage";
import RecipeSearchBar from "../components/RecipeSearchBar";
import { matchesRecipeFilters } from "../utils/recipeFilters";
import { BiSolidFoodMenu } from "react-icons/bi";
import logo from "../assets/HomeMade_Logo.png";
import BottomMenu from "../components/bottomMenu";
import DragScrollRow from "../components/DragScrollRow";
import { getTagColor } from "../utils/tagColors";

export default function Favorites({
    recipes,
    getRecipeThumbnail,
    baseFavoritesLoading = false,
    baseFavoritesError = false,
    categories,
    favoriteRecipeIds,
    toggleFavorite,
    isBaseFavoritePending,
    isHistoryFavoritePending,
    onBack,
    onSelectRecipe,
    activeTab,
    setActiveTab,
    tab,
    onTabChange,
    historyFavorites = [],
    onToggleHistoryFavorite,
    onOpenHistoryItem,
    notificationCount, onNotifications,
    onOpenFilters, filtersOpen = false, filtersActive = false, searchBarRef, recipeFilters,
}) {
    const { t } = useLocale();
    const [selectedCategory, setSelectedCategory] = useState("All");
    const [searchQuery, setSearchQuery] = useState("");

    const allFavoriteRecipes = recipes.filter((recipe) =>
        favoriteRecipeIds.includes(recipe.id),
    );
    const showBaseSkeleton = tab === "base" && baseFavoritesLoading && allFavoriteRecipes.length === 0;

    const categoryFilteredRecipes = (
        selectedCategory === "All"
            ? allFavoriteRecipes
            : allFavoriteRecipes.filter((recipe) =>
                  recipe.tags && recipe.tags.includes(selectedCategory),
              )).filter((recipe) => matchesRecipeFilters(recipe, recipeFilters));

    const favoriteRecipes = searchQuery.trim()
        ? categoryFilteredRecipes.filter((recipe) =>
              [recipe.name, t(recipe.name)].some(name => name.toLowerCase().includes(searchQuery.trim().toLowerCase())),
          )
        : categoryFilteredRecipes;

    const [removedName, setRemovedName] = useState("");

    const query = searchQuery.trim().toLowerCase();
    const filteredHistory = historyFavorites.filter((item) => matchesRecipeFilters(item, recipeFilters));
    const myRecipes = query
        ? filteredHistory.filter((item) =>
              (item.recipe_name || "").toLowerCase().includes(query),
          )
        : filteredHistory;

    const removeFavorite = async (toggle, id, name) => {
        setRemovedName("");
        const success = await toggle?.(id);
        if (success) setRemovedName(name);
        return success;
    };

    const HISTORY_PLACEHOLDER = "/images/No-image-available.png";

    return (
        <PageShell lockScroll={filtersOpen}>

                {/* Header Actions */}
                <div className="pt-8 px-6 flex items-center justify-center relative z-20 mb-6">
                    <PageBackButton onClick={onBack} />
                    <img
                        src={logo}
                        alt="HomeMade"
                        className="h-18 object-contain"
                    />
                    <NotificationBell count={notificationCount} onClick={onNotifications} />
                </div>

                <div className="flex-1 pb-8">
                    <div className="px-5 mb-4 flex items-center justify-between">
                        <h2 className="text-2xl font-bold text-gray-900">{t("Favorites")}</h2>
                        <span className={`text-sm font-medium text-gray-500 ${showBaseSkeleton ? "invisible" : ""}`}>
                            {tab === "base" ? favoriteRecipes.length : myRecipes.length} {t("Items")}</span>
                    </div>

                    <p role="status" className="sr-only">{removedName && t("นำ {name} ออกจากสูตรที่ชอบแล้ว", { name: removedName })}</p>
                    <div className="px-5 mb-4 flex gap-2">
                        {[
                            { key: "base", label: "เมนูพื้นฐาน" },
                            { key: "mine", label: "สูตรจาก AI" },
                        ].map((favoriteTab) => (
                            <button
                                key={favoriteTab.key}
                                onClick={() => onTabChange?.(favoriteTab.key)}
                                aria-pressed={tab === favoriteTab.key}
                                className={`flex-1 min-h-11 rounded-full border py-2 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B93E25] ${
                                    tab === favoriteTab.key
                                        ? "bg-[#B93E25] text-white border-[#B93E25]"
                                        : "bg-white text-[#9F351F] border-[#B93E25] hover:bg-orange-50"
                                }`}
                            >
                                {t(favoriteTab.label)}
                            </button>
                        ))}
                    </div>

                    {/* Search Bar */}
                    <div className="px-5">
                        <RecipeSearchBar value={searchQuery} onChange={setSearchQuery} placeholder="Search favorites..."
                            onOpenFilters={onOpenFilters} filtersOpen={filtersOpen} filtersActive={filtersActive} containerRef={searchBarRef} />
                    </div>

                    {tab === "base" && (
                    <>
                    {/* Categories Strip */}
                    <DragScrollRow id="favorites-categories" className="flex gap-3 pb-2 scrollbar-hide mb-4 px-5">
                        {categories.map((cat, index) => (
                            <button
                                key={index}
                                onClick={() => setSelectedCategory(cat)}
                                aria-pressed={selectedCategory === cat}
                                className={`min-h-11 shrink-0 px-5 py-2 rounded-full text-sm font-medium whitespace-nowrap shadow-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B93E25] ${
                                    selectedCategory === cat
                                        ? "bg-[#B93E25] text-white"
                                        : "bg-white border border-[#B93E25] text-[#9F351F] hover:bg-orange-50"
                                }`}
                            >
                                {t(cat)}
                            </button>
                        ))}
                    </DragScrollRow>

                    {baseFavoritesError && (
                        <p role="alert" className="mx-5 mb-4 text-sm text-red-800">{t("โหลดเมนูโปรดไม่สำเร็จ")}</p>
                    )}
                    {showBaseSkeleton ? (
                        <MenuCardSkeletons label={t("กำลังโหลดเมนูโปรด")} count={favoriteRecipeIds.length === 1 ? 1 : 2} className="px-5" />
                    ) : allFavoriteRecipes.length === 0 ? (
                        !baseFavoritesError && <div className="flex flex-col items-center text-center text-gray-600 mt-10">
                            <BiSolidFoodMenu className="w-12 h-12 mb-3" />
                            <p>{t("Add your favorite menus to get started")}</p>
                            <button
                                onClick={onBack}
                                className="mt-4 min-h-11 rounded-full bg-[#B93E25] px-5 py-2 text-sm font-medium text-white hover:bg-[#9F351F]"
                            >{t("Discover new menu")}</button>
                        </div>
                    ) : favoriteRecipes.length === 0 ? (
                        <div className="text-center text-gray-600 mt-10">
                            <p>{t("No recipes match your search and filters. Try changing or clearing them.")}</p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-2 gap-4 px-5">
                            {favoriteRecipes.map((recipe, index) => {
                                const readOnly = recipe.availability === "read_only";
                                return (
                                <div
                                    key={recipe.id}
                                    className="bg-white border border-gray-100 rounded-3xl p-3 shadow-sm relative group cursor-pointer"
                                    onClick={() => onSelectRecipe(recipe)}
                                >
                                    <RecipeFavoriteButton name={t(recipe.name)} saved pending={isBaseFavoritePending?.(recipe.id)}
                                        onToggle={() => removeFavorite(toggleFavorite, recipe.id, t(recipe.name))}
                                        className="absolute top-2 right-2 z-10" />
                                    <MenuCardImage image={recipe.image} thumbnail={getRecipeThumbnail?.(recipe.image)}
                                        eager={index < 2} className={readOnly ? "grayscale" : ""} />
                                    <h4 className="font-bold text-gray-800 mb-2 truncate">
                                        {t(recipe.name)}
                                    </h4>
                                    {readOnly && <span className="inline-block rounded-full bg-gray-100 text-gray-700 font-semibold text-xs px-2 py-1 mb-2">{t("ปิดใช้งานแล้ว")}</span>}
                                    <div className="flex flex-col gap-1 mb-4">
                                        {recipe.tags &&
                                            recipe.tags
                                                .slice(0, 2)
                                                .map((tag, idx) => (
                                                    <span
                                                        key={idx}
                                                        className={`text-xs font-medium px-2 py-0.5 rounded-full w-max max-w-full break-words ${getTagColor(tag)}`}
                                                    >
                                                        {tag}
                                                    </span>
                                                ))}
                                    </div>
                                    <button type="button" aria-label={t("เปิดเมนู {name}", { name: t(recipe.name) })}
                                        className="absolute bottom-3 right-3 grid size-11 place-items-center rounded-full bg-gray-900 text-white shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B93E25]"
                                        onClick={event => { event.stopPropagation(); onSelectRecipe(recipe); }}>
                                        {readOnly ? <BookOpen aria-hidden="true" className="w-5 h-5" /> : <Plus aria-hidden="true" className="w-5 h-5" />}
                                    </button>
                                </div>
                                );
                            })}
                        </div>
                    )}
                    </>
                    )}

                    {tab === "mine" &&
                        (historyFavorites.length === 0 ? (
                            <div className="flex flex-col items-center text-center text-gray-600 mt-10">
                                <Sparkles className="w-12 h-12 mb-3" />
                                <p>{t("ยังไม่มีสูตรที่กด ♥ ไว้")}</p>
                            </div>
                        ) : myRecipes.length === 0 ? (
                            <div className="text-center text-gray-600 mt-10">
                                <p>{t("No recipes match your search and filters. Try changing or clearing them.")}</p>
                            </div>
                        ) : (
                            <div className="grid grid-cols-2 gap-4 px-5">
                                {myRecipes.map((item) => (
                                    <div
                                        key={item.id}
                                        className="bg-white border border-gray-100 rounded-3xl p-3 shadow-sm relative cursor-pointer"
                                        onClick={() => onOpenHistoryItem?.(item)}
                                    >
                                        <span className="absolute top-4 left-4 z-10 bg-white/90 text-[#EF5A3A] text-xs font-bold px-2 py-0.5 rounded-full flex items-center gap-1 shadow-sm">
                                            <Sparkles className="w-3 h-3" /> AI
                                        </span>
                                        <RecipeFavoriteButton name={item.recipe_name} saved pending={isHistoryFavoritePending?.(item.id)}
                                            onToggle={() => removeFavorite(onToggleHistoryFavorite, item.id, item.recipe_name)}
                                            className="absolute top-2 right-2 z-10" />
                                        <div className="w-full aspect-square bg-gray-100 rounded-full mb-3 overflow-hidden">
                                            <img
                                                src={item.image || HISTORY_PLACEHOLDER}
                                                alt={item.recipe_name}
                                                className="w-full h-full object-cover"
                                            />
                                        </div>
                                        <h4 className="font-bold text-gray-800 mb-2 truncate">
                                            {item.recipe_name}
                                        </h4>
                                        {item.stars > 0 && (
                                            <div className="flex items-center gap-0.5">
                                                {[1, 2, 3, 4, 5].map((n) => (
                                                    <Star
                                                        key={n}
                                                        className={`w-3.5 h-3.5 ${
                                                            n <= item.stars
                                                                ? "text-orange-400 fill-orange-400"
                                                                : "text-gray-200"
                                                        }`}
                                                    />
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        ))}
                </div>

                {/* === Bottom Navigation === */}
                <BottomMenu activeTab={activeTab} setActiveTab={setActiveTab} />

        </PageShell>
    );
}

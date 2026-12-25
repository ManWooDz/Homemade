import PageShell from "./components/PageShell";
import FoodBlogBanner from "./components/FoodBlogBanner";
import RecipeSearchBar from "./components/RecipeSearchBar";
import RecipeFavoriteButton from "./components/RecipeFavoriteButton";
import FoodThumbnail from "./components/FoodThumbnail";
import MenuCardImage, { MenuCardSkeletons } from "./components/MenuCardImage";
import { hasFoodPhoto } from "./utils/foodThumbnail";
import { homeMenuThumbnail } from "./utils/homeMenuThumbnail";
import { matchesRecipeFilters, recipeIngredients } from "./utils/recipeFilters";
import { useLocale } from "./context/LocaleContext";
import { SuccessToastContext } from "./context/SuccessToastContext";
import { useState, useEffect, useRef, useLayoutEffect, useMemo, useCallback } from "react";
import {
    Home,
    Refrigerator,
    CookingPot,
    User,
    Search,
    X,
} from "lucide-react";
import logo from "./assets/HomeMade_Logo.png";
import BottomMenu from "./components/bottomMenu";
import RecipeDetail from "./pages/RecipeDetail";
import CreateRecipe from "./pages/CreateRecipe";
import CookingPage from "./pages/CookingPage";
import UserIngredients from "./pages/UserIngredients";
import CustomCookingPage from "./pages/CustomCookingPage";
import AddIngredient from "./pages/AddIngredient";
import BarcodeScanPage from "./pages/BarcodeScanPage";
import IngredientDetail from "./pages/IngredientDetail";
import Favorites from "./pages/Favorites";
import DragScrollRow from "./components/DragScrollRow";
import Profile from "./pages/Profile";
import HistoryDetail from "./pages/HistoryDetail";
import NotificationBell from "./components/NotificationBell";
import NotificationToast from "./components/NotificationToast";
import Notifications from "./pages/Notifications";
import { bangkokDate, expiryInstant } from "./utils/expiry";
import { requestNotificationPreferences } from "./utils/notificationPreferences";
import { notificationDisplayKind } from "./utils/notificationPresentation";
import { toPresenceIngredients } from "./utils/ingredientPayload";
import { toUserFacingFridgeSelectionError, toUserFacingGenerateError, validateAllergyPreferences } from "./utils/generateError";
import { getTagColor } from "./utils/tagColors";
import { useAuth } from "./context/AuthContext";

const toHistoryItem = (row) => ({
    ...row.recipe_data,
    recipe_name: row.recipe_data?.recipe_name ?? row.recipe_name,
    id: row.id,
    image: row.image,
    created_at: row.created_at,
    is_favorite: row.is_favorite,
    stars: row.rating?.stars ?? 0,
    tag: row.rating?.tag ?? null,
    feedback: row.rating?.feedback ?? null,
});

const favoritePath = (source, id) => source === "base"
    ? `/api/base-favorites/${id}`
    : `/api/history/${id}/favorite`;

function App() {
    const { t, locale } = useLocale();
    const { apiFetch, user } = useAuth();
    const reportFetch = useCallback((path, options) => apiFetch(path, {
        ...options, headers: { ...options.headers, "X-Homemade-Account": String(user?.id) },
    }), [apiFetch, user?.id]);

    const [activeTab, setActiveTab] = useState("home");
    const [currentView, setCurrentView] = useState("home"); // "home" | "recipe-detail" | "create-recipe" | "cooking-page" | "user-ingredients" | "custom-cooking"
    const [selectedIngredients, setSelectedIngredients] = useState([]);
    const [userIngredients, setUserIngredients] = useState([]);
    const [expiryTimeEnabled, setExpiryTimeEnabled] = useState(false);
    const [, setExpiryClock] = useState(0);
    const expiryDeadlines = useRef([]);
    const [selectedRecipe, setSelectedRecipe] = useState(null);
    const [baseRecipeReturnView, setBaseRecipeReturnView] = useState("home");
    const [recipeSelectionDraft, setRecipeSelectionDraft] = useState(null);
    const [customCookingDraft, setCustomCookingDraft] = useState(null);
    const [recipeFridgeContext, setRecipeFridgeContext] = useState(null);
    const [recipeFocusIngredient, setRecipeFocusIngredient] = useState(null);
    const [recipeAddedStockId, setRecipeAddedStockId] = useState(null);
    const [baseRecipeNotice, setBaseRecipeNotice] = useState(null);
    const recipeNavigationSerial = useRef(0);
    const [favoriteRecipeIds, setFavoriteRecipeIds] = useState([]);
    const [baseFavoriteIdsLoading, setBaseFavoriteIdsLoading] = useState(true);
    const [favoriteSnapshots, setFavoriteSnapshots] = useState({ ids: null, items: [], failed: false });
    const [selectedHistoryItem, setSelectedHistoryItem] = useState(null);
    const [historyReturnView, setHistoryReturnView] = useState("profile");
    const [favoritesTab, setFavoritesTab] = useState("base"); // "base" | "mine"
    const [cookingHistory, setCookingHistory] = useState([]);
    const [profileView, setProfileView] = useState("main");
    const [historyBrowse, setHistoryBrowse] = useState({ query: "", favorite: "all", rating: "all" });
    const historySessionRef = useRef(null);
    useLayoutEffect(() => {
        historySessionRef.current = { pending: new Set() };
        return () => { historySessionRef.current = null; };
    }, []);
    const [barcodePrefill, setBarcodePrefill] = useState(null);
    const [selectedIngredientDetail, setSelectedIngredientDetail] = useState(null);

    const [recipes, setRecipes] = useState([]);
    const [recipesStatus, setRecipesStatus] = useState("loading");
    const [categories, setCategories] = useState(["All"]);
    const [selectedCategory, setSelectedCategory] = useState("All");

    const [searchQuery, setSearchQuery] = useState("");
    const [showFilterPanel, setShowFilterPanel] = useState(false);
    const [filterTab, setFilterTab] = useState("ingredient");
    const [filterIngredientQuery, setFilterIngredientQuery] = useState("");
    const [pageFilters, setPageFilters] = useState({ home: {}, favorites: {} });
    const [draftFilters, setDraftFilters] = useState({});
    const filterPage = currentView === "favorites" ? "favorites" : "home";
    const activeFilters = pageFilters[filterPage];
    const filtersActive = Object.values(activeFilters).some((values) => values.length > 0);
    const {
        ingredientNames: selectedIngredientNames = [], mealType: selectedMealTypes = [],
        dietary: selectedDietary = [], cuisine: selectedCuisine = [], occasion: selectedOccasion = [],
    } = draftFilters;
    const searchBarRef = useRef(null);
    const filterPanelRef = useRef(null);
    const favoritePendingRef = useRef(new Map());
    const [pendingFavorites, setPendingFavorites] = useState(new Map());
    const [filterPanelTop, setFilterPanelTop] = useState(0);

    const [generatedRecipe, setGeneratedRecipe] = useState(null);
    const [generateError, setGenerateError] = useState(null);
    const [isGenerating, setIsGenerating] = useState(false);
    const [notificationCount, setNotificationCount] = useState(null);
    const [notificationItems, setNotificationItems] = useState([]);
    const [notificationTab, setNotificationTab] = useState("unread");
    const [notificationKind, setNotificationKind] = useState("all");
    const [notificationMatchGoal, setNotificationMatchGoal] = useState(1);
    const [notificationCursor, setNotificationCursor] = useState(null);
    const [notificationLoading, setNotificationLoading] = useState(false);
    const [notificationPending, setNotificationPending] = useState(false);
    const [notificationError, setNotificationError] = useState("");
    const [notificationReturnView, setNotificationReturnView] = useState("home");
    const [notificationDetailReturnView, setNotificationDetailReturnView] = useState(null);
    const [toastQueue, setToastQueue] = useState([]);
    const toastMessageId = useRef(0);
    const [profileNotificationPaused, setProfileNotificationPaused] = useState(false);
    const notificationTabRef = useRef("unread");
    const notificationOwnerRef = useRef(user?.id);
    const notificationPreferencesRef = useRef(null);
    const notificationPreferenceSaveRef = useRef(null);
    const notificationLoadRef = useRef(0);
    const notificationSyncRef = useRef(false);
    const notificationSyncAgainRef = useRef(false);
    const notificationReadRef = useRef(false);
    const notificationSeenRef = useRef(new Set());
    const notificationScrollRef = useRef({ unread: 0, read: 0 });
    const notificationArrivalRef = useRef(null);
    const notificationFridgeRef = useRef("");
    const getNotificationScroll = useCallback(tab => notificationScrollRef.current[tab], []);
    const rememberNotificationScroll = useCallback((tab, position) => { notificationScrollRef.current[tab] = position; }, []);

    const enqueueExpiryToast = useCallback(items => {
        if (notificationOwnerRef.current !== user?.id || notificationPreferencesRef.current?.expiry_enabled === false) return;
        const fresh = items.filter(record => !record.read_at && !notificationSeenRef.current.has(record.id));
        if (!fresh.length) return;
        fresh.forEach(record => notificationSeenRef.current.add(record.id));
        setToastQueue(queue => [...queue, { items: fresh, id: `expiry:${fresh.map(record => record.id).join(",")}` }]);
    }, [user?.id]);

    const enqueueSuccessToast = useCallback(message => {
        const id = `success:${++toastMessageId.current}`;
        setToastQueue(queue => [...queue, { id, message }]);
    }, []);

    const enqueueFavoriteError = () => {
        const id = `error:${++toastMessageId.current}`;
        const message = t("อัปเดตสูตรที่ชอบไม่สำเร็จ กดหัวใจเพื่อลองอีกครั้ง");
        setToastQueue(queue => [{ id, message, error: true }, ...queue]);
    };

    const loadNotifications = useCallback(async (tab, cursor = null) => {
        const sequence = ++notificationLoadRef.current;
        setNotificationLoading(true);
        try {
            const response = await apiFetch(`/api/notifications?state=${tab}&limit=20${cursor ? `&before_id=${cursor}` : ""}`);
            const result = await response.json();
            if (!response.ok || result.status !== "success") throw new Error("feed");
            if (sequence !== notificationLoadRef.current || notificationOwnerRef.current !== user?.id) return;
            setNotificationItems(previous => cursor ? [...previous, ...result.data.items.filter(item => !previous.some(old => old.id === item.id))] : result.data.items);
            setNotificationCount(result.data.unread_count);
            setNotificationCursor(result.data.next_before_id);
            setNotificationError("");
        } catch {
            if (sequence === notificationLoadRef.current && notificationOwnerRef.current === user?.id) setNotificationError("โหลดแจ้งเตือนไม่สำเร็จ กรุณาลองอีกครั้ง");
        } finally {
            if (sequence === notificationLoadRef.current && notificationOwnerRef.current === user?.id) setNotificationLoading(false);
        }
    }, [apiFetch, user?.id]);

    const syncNotifications = useCallback(async function sync() {
        if (notificationSyncRef.current) { notificationSyncAgainRef.current = true; return; }
        notificationSyncRef.current = true;
        try {
            const response = await apiFetch("/api/notifications/sync", { method: "POST" });
            const result = await response.json();
            if (!response.ok || result.status !== "success") throw new Error("sync");
            if (notificationOwnerRef.current !== user?.id) return;
            setNotificationCount(result.data.unread_count);
            enqueueExpiryToast(result.data.created_items);
            await loadNotifications(notificationTabRef.current);
        } catch {
            if (notificationOwnerRef.current === user?.id) setNotificationError("โหลดแจ้งเตือนไม่สำเร็จ กรุณาลองอีกครั้ง");
        } finally {
            if (notificationOwnerRef.current === user?.id) {
                notificationSyncRef.current = false;
                if (notificationSyncAgainRef.current) {
                    notificationSyncAgainRef.current = false;
                    void sync();
                }
            }
        }
    }, [apiFetch, enqueueExpiryToast, loadNotifications, user?.id]);

    const applyNotificationPreferences = useCallback(preferences => {
        notificationPreferencesRef.current = preferences;
        if (!preferences.expiry_enabled) setToastQueue(queue => queue.filter(notice => notice.message));
    }, []);

    const loadNotificationPreferences = useCallback(async signal => {
        // A reopened page should show the result of a save that was still in flight.
        await notificationPreferenceSaveRef.current?.catch(() => {});
        if (signal.aborted || notificationOwnerRef.current !== user?.id) return null;
        const preferences = await requestNotificationPreferences(apiFetch, user?.id, { signal });
        if (signal.aborted || notificationOwnerRef.current !== user?.id) return null;
        applyNotificationPreferences(preferences);
        return preferences;
    }, [apiFetch, applyNotificationPreferences, user?.id]);

    const saveNotificationPreferences = useCallback(async preferences => {
        if (notificationOwnerRef.current !== user?.id || notificationPreferenceSaveRef.current) {
            throw new Error("Notification preferences save unavailable");
        }
        const request = requestNotificationPreferences(apiFetch, user?.id, {
            method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(preferences),
        });
        notificationPreferenceSaveRef.current = request;
        try {
            const saved = await request;
            if (notificationOwnerRef.current !== user?.id) return null;
            const previous = notificationPreferencesRef.current;
            applyNotificationPreferences(saved);
            if (saved.expiry_enabled && (!previous?.expiry_enabled || saved.expiry_lead_days !== previous.expiry_lead_days)) {
                void syncNotifications();
            }
            return saved;
        } finally {
            notificationPreferenceSaveRef.current = null;
        }
    }, [apiFetch, applyNotificationPreferences, syncNotifications, user?.id]);

    useEffect(() => {
        notificationOwnerRef.current = user?.id;
        let active = true;
        let timer;
        let day = bangkokDate();
        const refreshController = new AbortController();
        Promise.resolve().then(() => {
            if (!active) return;
            notificationSeenRef.current.clear();
            notificationTabRef.current = "unread";
            notificationScrollRef.current = { unread: 0, read: 0 };
            notificationArrivalRef.current = null;
            setNotificationCount(null);
            setNotificationItems([]);
            setNotificationTab("unread");
            setNotificationKind("all");
            setNotificationMatchGoal(1);
            setNotificationCursor(null);
            setNotificationError("");
            setToastQueue([]);
        });
        const refresh = async () => {
            if (!active || document.visibilityState === "hidden") return;
            const cached = notificationPreferencesRef.current;
            if (cached && !notificationPreferenceSaveRef.current) {
                try {
                    const latest = await requestNotificationPreferences(apiFetch, user?.id, { signal: refreshController.signal });
                    // A refresh started before a local save must not overwrite its result.
                    if (active && notificationPreferencesRef.current === cached && !notificationPreferenceSaveRef.current) {
                        applyNotificationPreferences(latest);
                    }
                } catch { /* Keep the last confirmed settings until a refresh succeeds. */ }
            }
            if (!active || document.visibilityState === "hidden") return;
            void syncNotifications();
            try {
                const response = await apiFetch("/api/user-ingredients");
                const result = await response.json();
                if (active && response.ok && result.status === "success") {
                    setUserIngredients(result.data);
                    setExpiryTimeEnabled(result.supports_expiry_time === true);
                }
            } catch { /* Existing fridge data remains available on refresh failure. */ }
        };
        const watch = event => {
            clearInterval(timer);
            if (document.visibilityState === "hidden") return;
            day = bangkokDate();
            if (event) setExpiryClock(Date.now());
            void refresh();
            timer = setInterval(() => {
                const nextDay = bangkokDate();
                const now = Date.now();
                const crossedDeadline = expiryDeadlines.current[0] <= now;
                if (crossedDeadline) expiryDeadlines.current = expiryDeadlines.current.filter(time => time > now);
                if (nextDay !== day || crossedDeadline) {
                    day = nextDay;
                    // Update labels from the stored deadline even while the API is offline.
                    setExpiryClock(now);
                    void refresh();
                }
            }, 1000);
        };
        watch();
        document.addEventListener("visibilitychange", watch);
        window.addEventListener("focus", refresh);
        const invalidateReads = () => { notificationLoadRef.current++; };
        return () => {
            active = false;
            refreshController.abort();
            notificationOwnerRef.current = null;
            invalidateReads();
            notificationSyncRef.current = false;
            notificationSyncAgainRef.current = false;
            notificationFridgeRef.current = "";
            expiryDeadlines.current = [];
            clearInterval(timer);
            document.removeEventListener("visibilitychange", watch);
            window.removeEventListener("focus", refresh);
        };
    }, [apiFetch, applyNotificationPreferences, syncNotifications, user?.id]);

    useEffect(() => {
        const signature = userIngredients.map(item => `${item.id}:${item.expiry_date ?? ""}:${item.expiry_time ?? ""}`).join("|");
        if (signature === notificationFridgeRef.current) return;
        notificationFridgeRef.current = signature;
        const now = Date.now();
        expiryDeadlines.current = userIngredients.map(item => expiryInstant(item.expiry_date, item.expiry_time))
            .filter(time => time > now).sort((a, b) => a - b);
        const reconcile = async () => {
            setToastQueue(queue => queue.flatMap(notice => {
                if (!notice.items) return [notice];
                const items = notice.items.filter(item => userIngredients.some(source => source.id === item.target_id &&
                    source.expiry_date === item.payload.expiry_date && (source.expiry_time ?? null) === (item.payload.expiry_time ?? null)));
                return items.length ? [{ ...notice, items }] : [];
            }));
            await syncNotifications();
        };
        void reconcile();
    }, [userIngredients, syncNotifications]);

    const dismissToast = useCallback(id => setToastQueue(queue => queue[0]?.id === id ? queue.slice(1) : queue), []);
    const openNotifications = () => {
        notificationArrivalRef.current = null;
        setNotificationReturnView(currentView);
        setCurrentView("notifications");
        void syncNotifications();
    };
    const changeNotificationTab = tab => {
        notificationArrivalRef.current = null;
        notificationTabRef.current = tab;
        setNotificationTab(tab);
        setNotificationMatchGoal(1);
        setNotificationItems([]);
        setNotificationCursor(null);
        void loadNotifications(tab);
    };
    const changeNotificationKind = kind => {
        notificationArrivalRef.current = null;
        setNotificationKind(kind);
        setNotificationMatchGoal(1);
    };
    // The API pages by read status. Reuse those pages for every kind and only
    // request older rows while a visible result (or the next one) is missing.
    const filteringInbox = currentView === "notifications" && notificationKind !== "all";
    const inboxNow = new Date();
    const matchingCount = filteringInbox
        ? notificationItems.filter(item => notificationDisplayKind(item, inboxNow) === notificationKind).length
        : 0;
    const seekingMatch = filteringInbox && notificationCursor != null && matchingCount < notificationMatchGoal;
    useEffect(() => {
        if (seekingMatch && !notificationLoading && !notificationPending && !notificationError) {
            void loadNotifications(notificationTab, notificationCursor);
        }
    }, [seekingMatch, notificationLoading, notificationPending, notificationError,
        notificationTab, notificationCursor, loadNotifications]);

    const loadMoreNotifications = () => {
        if (filteringInbox) setNotificationMatchGoal(matchingCount + 1);
        else void loadNotifications(notificationTab, notificationCursor);
    };
    // A toast may wait while newer items fill the first page. Locate the first
    // still-unread member of its batch without changing the inbox's sort order.
    useEffect(() => {
        const batch = notificationArrivalRef.current;
        if (!batch || currentView !== "notifications" || notificationTab !== "unread" ||
            notificationLoading || notificationPending || notificationError) return;
        const match = notificationItems.find(item => batch.has(item.id));
        if (match) {
            const row = document.getElementById(`notification-${match.id}`);
            row?.focus({ preventScroll: true });
            row?.scrollIntoView({ block: "nearest", behavior: "instant" });
        } else if (notificationCursor && [...batch].some(id => id < notificationCursor)) {
            void loadNotifications("unread", notificationCursor);
            return;
        }
        notificationArrivalRef.current = null;
    }, [currentView, notificationTab, notificationItems, notificationCursor, notificationLoading,
        notificationPending, notificationError, loadNotifications]);
    const readAllNotifications = async () => {
        if (notificationReadRef.current) return;
        notificationReadRef.current = true;
        setNotificationPending(true);
        try {
            const response = await apiFetch("/api/notifications/read-all", { method: "PUT" });
            const result = await response.json();
            if (!response.ok || result.status !== "success") throw new Error("read");
            if (notificationOwnerRef.current !== user?.id) return;
            setNotificationCount(result.data.unread_count);
            setToastQueue(queue => queue.filter(notice => notice.message));
            await loadNotifications(notificationTabRef.current);
        } catch { if (notificationOwnerRef.current === user?.id) setNotificationError("บันทึกสถานะอ่านไม่สำเร็จ กรุณาลองอีกครั้ง"); }
        finally { notificationReadRef.current = false; if (notificationOwnerRef.current === user?.id) setNotificationPending(false); }
    };
    const openNotificationTarget = async (notice, returnView = "notifications") => {
        if (notificationReadRef.current) return;
        notificationReadRef.current = true;
        setNotificationPending(true);
        let readConfirmed = false;
        try {
            const read = await apiFetch(`/api/notifications/${notice.id}/read`, { method: "PUT" });
            if (!read.ok) throw new Error("read");
            const readResult = await read.json();
            if (readResult.status !== "success") throw new Error("read");
            if (notificationOwnerRef.current !== user?.id) return;
            readConfirmed = true;
            notificationLoadRef.current++;
            setNotificationLoading(false);
            setNotificationCount(readResult.unread_count);
            setNotificationItems(items => notificationTabRef.current === "unread" ? items.filter(item => item.id !== notice.id) : items.map(item => item.id === notice.id ? readResult.data : item));
            setToastQueue(queue => queue.flatMap(batch => {
                if (!batch.items) return [batch];
                const items = batch.items.filter(item => item.id !== notice.id);
                return items.length ? [{ ...batch, items }] : [];
            }));
            if (notice.target_type === "recipe_report") return;
            const url = notice.target_type === "ingredient" ? "/api/user-ingredients" : notice.target_type === "history" ? "/api/history" : "/api/recipes";
            const response = await apiFetch(url);
            const result = await response.json();
            if (notificationOwnerRef.current !== user?.id) return;
            const source = response.ok && result.status === "success" && result.data.find(item => item.id === notice.target_id);
            if (!source) { setNotificationError("รายการนี้เปลี่ยนแปลงหรือไม่พร้อมใช้งานแล้ว"); return; }
            setNotificationDetailReturnView(returnView);
            if (notice.target_type === "ingredient") {
                setUserIngredients(result.data);
                setExpiryTimeEnabled(result.supports_expiry_time === true);
                setSelectedIngredientDetail(source);
                setCurrentView("ingredient-detail");
            } else if (notice.target_type === "history") {
                setSelectedHistoryItem(toHistoryItem(source));
                setHistoryReturnView("notifications");
                setCurrentView("history-detail");
            } else {
                openBaseRecipe(source, "notifications");
            }
        } catch { if (notificationOwnerRef.current === user?.id) setNotificationError(readConfirmed ? "รายการนี้เปลี่ยนแปลงหรือไม่พร้อมใช้งานแล้ว" : "บันทึกสถานะอ่านไม่สำเร็จ กรุณาลองอีกครั้ง"); }
        finally { notificationReadRef.current = false; if (notificationOwnerRef.current === user?.id) setNotificationPending(false); }
    };

    const openToast = notice => {
        dismissToast(notice.id);
        setNotificationReturnView(currentView);
        setCurrentView("notifications");
        if (notice.items.length === 1) {
            void openNotificationTarget(notice.items[0], currentView);
            return;
        }
        notificationScrollRef.current.unread = 0;
        setNotificationKind("all");
        changeNotificationTab("unread");
        notificationArrivalRef.current = new Set(notice.items.map(item => item.id));
    };

    const rateRecipe = async (historyId, rating) => {
        const session = historySessionRef.current;
        if (!session || session.pending.has(historyId)) return false;
        session.pending.add(historyId);
        try {
            const response = await apiFetch(`/api/history/${historyId}/rating`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    stars: rating.stars,
                    tag: rating.tag,
                    feedback: rating.feedback,
                }),
            });
            if (!response.ok) return false;
            const result = await response.json();
            if (result.status !== "success" || historySessionRef.current !== session) return false;
            setCookingHistory((prev) =>
                prev.map((item) =>
                    item.id === historyId ? { ...item, ...result.data } : item
                )
            );
            setSelectedHistoryItem(item => item?.id === historyId ? { ...item, ...result.data } : item);
            return true;
        } catch (error) {
            console.error("Error saving rating:", error);
            return false;
        } finally {
            session.pending.delete(historyId);
        }
    };

    const isBaseFavoritePending = id => pendingFavorites.has(favoritePath("base", id));
    const isHistoryFavoritePending = id => pendingFavorites.has(favoritePath("history", id));
    const saveFavorite = async (source, id, next, onConfirmed) => {
        const path = favoritePath(source, id);
        if (favoritePendingRef.current.has(path)) return;
        favoritePendingRef.current.set(path, { source, id, next });
        setPendingFavorites(new Map(favoritePendingRef.current));
        try {
            const response = await apiFetch(path, { method: next ? "PUT" : "DELETE" });
            const result = await response.json();
            if (!response.ok || result.status !== "success" || result.data?.is_favorite !== next) {
                enqueueFavoriteError();
                return false;
            }
            onConfirmed();
            if (!next || result.notification) void loadNotifications(notificationTabRef.current);
            return true;
        } catch (error) {
            console.error("Error toggling favorite:", error);
            enqueueFavoriteError();
            return false;
        } finally {
            favoritePendingRef.current.delete(path);
            setPendingFavorites(new Map(favoritePendingRef.current));
        }
    };
    const toggleHistoryFavorite = (historyId) => {
        const item = cookingHistory.find(entry => entry.id === historyId);
        if (!item) return false;
        const next = !item.is_favorite;
        return saveFavorite("history", historyId, next, () => {
            setCookingHistory(previous => previous.map(entry => entry.id === historyId ? { ...entry, is_favorite: next } : entry));
        });
    };
    const [cookingSource, setCookingSource] = useState("create-recipe"); // "create-recipe" | "custom-cooking"

    useEffect(() => {
        const viewToFile = {
            home: "App.jsx",
            "recipe-detail": "RecipeDetail.jsx",
            "create-recipe": "CreateRecipe.jsx",
            "cooking-page": "CookingPage.jsx",
            "user-ingredients": "UserIngredients.jsx",
            "add-ingredient": "AddIngredient.jsx",
            "barcode-scan": "BarcodeScanPage.jsx",
            "barcode-relink": "BarcodeScanPage.jsx",
            "ingredient-detail": "IngredientDetail.jsx",
            "custom-cooking": "CustomCookingPage.jsx",
            favorites: "Favorites.jsx",
            profile: "Profile.jsx",
        };
        console.log("[PAGE]", viewToFile[currentView] ?? currentView);
    }, [currentView]);

    useEffect(() => {
        const fetchRecipes = async () => {
            try {
                const response = await fetch(
                    "/api/recipes",
                );
                const result = await response.json();
                if (!response.ok || result.status !== "success" || !Array.isArray(result.data)) {
                    throw new Error("Could not load recipes");
                }
                const allTags = new Set(["All"]);
                result.data.forEach((recipe) => {
                    if (recipe.tags && Array.isArray(recipe.tags)) {
                        recipe.tags.forEach((tag) => allTags.add(tag));
                    }
                });
                setRecipes(result.data);
                setCategories(Array.from(allTags));
                setRecipesStatus("ready");
            } catch (error) {
                console.error("Error fetching recipes:", error);
                setRecipesStatus("error");
            }
        };

        const fetchUserIngredients = async () => {
            try {
                const response = await apiFetch("/api/user-ingredients");
                const result = await response.json();
                if (result.status === "success") {
                    setUserIngredients(result.data);
                    setExpiryTimeEnabled(result.supports_expiry_time === true);
                }
            } catch (error) {
                console.error("Error fetching user ingredients:", error);
            }
        };

        const fetchHistory = async () => {
            const session = historySessionRef.current;
            try {
                const response = await apiFetch("/api/history");
                if (!response.ok) return;
                const result = await response.json();
                if (result.status === "success" && session === historySessionRef.current) {
                    setCookingHistory(result.data.map(toHistoryItem));
                }
            } catch (error) {
                console.error("Error fetching cooking history:", error);
            }
        };

        const fetchBaseFavorites = async () => {
            try {
                const response = await apiFetch("/api/base-favorites");
                if (!response.ok) return;
                const result = await response.json();
                if (result.status === "success") {
                    setFavoriteRecipeIds(result.data);
                }
            } catch (error) {
                console.error("Error fetching base favorites:", error);
            } finally {
                setBaseFavoriteIdsLoading(false);
            }
        };

        fetchRecipes();
        fetchUserIngredients();
        fetchHistory();
        fetchBaseFavorites();
    }, [apiFetch]);

    const loadFavoriteRecipe = useCallback(async (id) => {
        try {
            const response = await apiFetch(`/api/base-favorites/${id}/recipe`);
            const result = await response.json();
            return response.ok && result.status === "success" ? result.data : null;
        } catch {
            return null;
        }
    }, [apiFetch]);

    useEffect(() => {
        if (currentView !== "favorites" || favoritesTab !== "base" || !favoriteRecipeIds.length) return;
        const controller = new AbortController();
        const loadRecipes = async () => {
            try {
                const response = await apiFetch("/api/base-favorites/recipes", { signal: controller.signal });
                const result = await response.json();
                if (!response.ok || result.status !== "success" || !Array.isArray(result.data)) {
                    throw new Error("Could not load favorite recipes");
                }
                if (!controller.signal.aborted) {
                    setFavoriteSnapshots({ ids: favoriteRecipeIds, items: result.data, failed: false });
                }
            } catch {
                if (!controller.signal.aborted) {
                    setFavoriteSnapshots(previous => ({ ...previous, ids: favoriteRecipeIds, failed: true }));
                }
            }
        };
        void loadRecipes();
        return () => controller.abort();
    }, [currentView, favoritesTab, favoriteRecipeIds, apiFetch]);

    const baseFavorites = useMemo(() => {
        const confirmed = favoriteSnapshots.ids === favoriteRecipeIds && !favoriteSnapshots.failed;
        const items = confirmed ? favoriteSnapshots.items : [...recipes, ...favoriteSnapshots.items];
        const byId = new Map(items.map(recipe => [recipe.id, recipe]));
        return favoriteRecipeIds.map(id => byId.get(id)).filter(Boolean);
    }, [favoriteRecipeIds, recipes, favoriteSnapshots]);

    // Fetch snapshots from confirmed membership, so a rollback only removes the pending display change.
    const displayedFavoriteIds = useMemo(() => {
        const ids = new Set(favoriteRecipeIds);
        for (const { source, id, next } of pendingFavorites.values()) {
            if (source !== "base") continue;
            if (next) ids.add(id);
            else ids.delete(id);
        }
        return ids;
    }, [favoriteRecipeIds, pendingFavorites]);

    const displayedBaseFavorites = useMemo(() => {
        const byId = new Map(baseFavorites.map(recipe => [recipe.id, recipe]));
        for (const recipe of recipes) {
            if (pendingFavorites.get(favoritePath("base", recipe.id))?.next && !byId.has(recipe.id)) {
                byId.set(recipe.id, recipe);
            }
        }
        return [...displayedFavoriteIds].map(id => byId.get(id)).filter(Boolean);
    }, [baseFavorites, displayedFavoriteIds, pendingFavorites, recipes]);

    const displayedCookingHistory = useMemo(() => cookingHistory.map(item => {
        const pending = pendingFavorites.get(favoritePath("history", item.id));
        return pending ? { ...item, is_favorite: pending.next } : item;
    }), [cookingHistory, pendingFavorites]);

    const FILTER_TABS = [
        { key: "ingredient", label: "Ingredient" },
        { key: "mealType", label: "Meal Type" },
        { key: "dietary", label: "Dietary" },
        { key: "cuisine", label: "Cuisine" },
        { key: "occasion", label: "Occasion" },
    ];
    const MEAL_TYPE_OPTIONS = ["Breakfast", "Brunch", "Lunch", "Dinner"];
    const DIETARY_OPTIONS = ["Vegetarian", "Vegan", "Glutan Free", "Low Carb"];
    const CUISINE_OPTIONS = ["British", "Thai", "Japan", "American"];
    const OCCASION_OPTIONS = ["Date Night", "Kid-Friendly", "Picnic"];
    const OPTION_EMOJI = {
        Breakfast: "🍳",
        Brunch: "🥐",
        Lunch: "🍱",
        Dinner: "🍽️",
        Vegetarian: "🥦",
        Vegan: "🌱",
        "Glutan Free": "🌾",
        "Low Carb": "🥑",
        British: "🇬🇧",
        Thai: "🇹🇭",
        Japan: "🇯🇵",
        American: "🇺🇸",
        "Date Night": "🌹",
        "Kid-Friendly": "🧒",
        Picnic: "🧺",
    };

    const filterCounts = {
        ingredient: selectedIngredientNames.length,
        mealType: selectedMealTypes.length,
        dietary: selectedDietary.length,
        cuisine: selectedCuisine.length,
        occasion: selectedOccasion.length,
    };

    const filterRecipes = useMemo(() => currentView === "favorites"
        ? favoritesTab === "mine" ? displayedCookingHistory.filter((item) => item.is_favorite)
            : displayedBaseFavorites
        : recipes, [currentView, favoritesTab, displayedCookingHistory, recipes, displayedBaseFavorites]);

    const allIngredients = useMemo(() => {
        const map = new Map();
        filterRecipes.forEach((recipe) => {
            recipeIngredients(recipe).forEach((ing) => {
                const key = (ing.name || "").toLowerCase().trim();
                if (!key) return;
                const existing = map.get(key);
                if (!existing || (!hasFoodPhoto(existing.image, true) && hasFoodPhoto(ing.image, true))) {
                    map.set(key, { name: key, image: ing.image, category: ing.catalog_category });
                }
            });
        });
        return Array.from(map.values());
    }, [filterRecipes]);

    const visibleIngredients = allIngredients.filter((ing) =>
        ing.name.includes(filterIngredientQuery.trim().toLowerCase()),
    );
    const selectedIngredientObjs = selectedIngredientNames.map((name) =>
        allIngredients.find((ingredient) => ingredient.name === name) || { name },
    );

    useLayoutEffect(() => {
        if (showFilterPanel && searchBarRef.current) {
            setFilterPanelTop(
                searchBarRef.current.getBoundingClientRect().bottom,
            );
            const trigger = document.activeElement;
            filterPanelRef.current?.querySelector("button, input")?.focus();
            return () => trigger?.focus();
        }
    }, [showFilterPanel]);

    const handleFilterKeyDown = (event) => {
        if (event.key === "Escape") {
            event.preventDefault();
            setShowFilterPanel(false);
        } else if (event.key === "Tab") {
            const controls = event.currentTarget.querySelectorAll("button:not(:disabled), input:not(:disabled)");
            const first = controls[0], last = controls[controls.length - 1];
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last?.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first?.focus();
            }
        }
    };

    const toggleFilter = (key, value) => {
        setDraftFilters((previous) => {
            const list = previous[key] || [];
            return { ...previous, [key]: list.includes(value) ? list.filter((item) => item !== value) : [...list, value] };
        });
    };

    const openFilterPanel = () => {
        setDraftFilters(activeFilters);
        setFilterIngredientQuery("");
        window.scrollTo({ top: 0, behavior: "instant" });
        setShowFilterPanel(true);
    };

    const clearFilters = () => {
        setDraftFilters({});
        setFilterIngredientQuery("");
    };

    const applyFilters = () => {
        setPageFilters((previous) => ({ ...previous, [filterPage]: draftFilters }));
        setShowFilterPanel(false);
    };

    const toggleFavorite = (recipeId) => {
        const next = !favoriteRecipeIds.includes(recipeId);
        return saveFavorite("base", recipeId, next, () => {
            setFavoriteRecipeIds(previous => {
                const without = previous.filter(id => id !== recipeId);
                return next ? [...without, recipeId] : without;
            });
        });
    };

    const filteredRecipes = recipes.filter((recipe) => {
        if (
            selectedCategory !== "All" &&
            !(recipe.tags && recipe.tags.includes(selectedCategory))
        )
            return false;

        const searchLower = searchQuery.trim().toLowerCase();
        if (searchLower && ![recipe.name, t(recipe.name)].some(name => name.toLowerCase().includes(searchLower)))
            return false;

        return matchesRecipeFilters(recipe, pageFilters.home);
    });

    const handleTabChange = (tab) => {
        recipeNavigationSerial.current += 1;
        setRecipeFridgeContext(null);
        setNotificationDetailReturnView(null);
        setActiveTab(tab);
        if (tab === "home") {
            setCurrentView("home");
            setSelectedRecipe(null);
        } else if (tab === "fridge") {
            setCurrentView("user-ingredients");
        } else if (tab === "favorites") {
            setCurrentView("favorites");
        } else if (tab === "me") {
            setProfileView("main");
            setCurrentView("profile");
        } else if (tab === "cooking" && [
            "home", "user-ingredients", "add-ingredient", "barcode-scan", "barcode-relink",
            "ingredient-detail", "favorites", "profile", "history-detail",
        ].includes(currentView)) {
            setSelectedRecipe(null);
            setCustomCookingDraft(null);
            setCurrentView("custom-cooking");
        }
    };

    const openBaseRecipe = (recipe, returnView) => {
        recipeNavigationSerial.current += 1;
        setSelectedRecipe(recipe);
        setBaseRecipeReturnView(returnView);
        setRecipeSelectionDraft(null);
        setRecipeFocusIngredient(null);
        setRecipeAddedStockId(null);
        setRecipeFridgeContext(null);
        setBaseRecipeNotice(null);
        setActiveTab("cooking");
        setCurrentView("recipe-detail");
    };

    const selectFavoriteRecipe = async recipe => {
        const serial = ++recipeNavigationSerial.current;
        const latest = await loadFavoriteRecipe(recipe.id);
        if (serial === recipeNavigationSerial.current) openBaseRecipe(latest ?? recipe, "favorites");
    };

    const returnToRecipeAfterAdd = item => {
        if (recipeFridgeContext.serial !== recipeNavigationSerial.current) return;
        setRecipeFocusIngredient(recipeFridgeContext.rowId);
        setRecipeAddedStockId(item?.id ?? null);
        setRecipeFridgeContext(null);
        setCurrentView("recipe-detail");
    };

    const refreshBaseRecipe = async (id, serial, code) => {
        let latest = null;
        try {
            const response = await apiFetch("/api/recipes");
            const result = await response.json();
            if (response.ok && result.status === "success" && Array.isArray(result.data)) {
                setRecipes(result.data);
                setCategories([...new Set(["All", ...result.data.flatMap(recipe => recipe.tags ?? [])])]);
                setRecipesStatus("ready");
                latest = result.data.find(recipe => recipe.id === id);
            }
        } catch { /* Keep the recipe unavailable until discovery can be refreshed. */ }
        if (!latest && favoriteRecipeIds.includes(id)) latest = await loadFavoriteRecipe(id);
        if (serial !== recipeNavigationSerial.current) return;
        const changed = code === "base_recipe_changed" && latest?.availability !== "read_only";
        const message = changed
            ? "เมนูต้นแบบมีการเปลี่ยนแปลง โปรดตรวจสอบและเลือกวัตถุดิบอีกครั้ง"
            : "เมนูต้นแบบนี้ไม่พร้อมใช้งานแล้ว";
        if (latest) {
            openBaseRecipe(latest, baseRecipeReturnView);
            setBaseRecipeNotice(message);
        } else {
            setCookingSource(baseRecipeReturnView);
            setGenerateError(t(message));
        }
    };

    const refreshFridgeAfterStaleSelection = async () => {
        const session = historySessionRef.current;
        try {
            const response = await apiFetch("/api/user-ingredients");
            const result = await response.json();
            if (session === historySessionRef.current && response.ok && result.status === "success") {
                setUserIngredients(result.data);
                setExpiryTimeEnabled(result.supports_expiry_time === true);
            }
        } catch { /* Keep the existing fridge on a transient refresh failure. */ }
    };

    const recipeFilterPanel = (<>
                {/* === Filter Panel === */}
                {showFilterPanel && (
                    <>
                        <div
                            className="fixed inset-0 bg-black/30 z-60"
                            onClick={() => setShowFilterPanel(false)}
                        ></div>
                        <div
                            id="recipe-filter-panel" ref={filterPanelRef} role="dialog" aria-modal="true"
                            aria-label={t("Explore recipe by")} onKeyDown={handleFilterKeyDown}
                            className="page-overlay bottom-0 bg-white rounded-t-3xl shadow-[0_-10px_40px_rgba(0,0,0,0.1)] z-70 flex flex-col"
                            style={{ top: filterPanelTop }}
                        >
                            <p className="text-xs text-gray-400 font-medium px-5 pt-4">{t("Explore recipe by")}</p>

                            {/* Tab badges */}
                            <DragScrollRow
                                className="flex gap-2 overflow-x-auto scrollbar-hide px-5 py-3 cursor-grab active:cursor-grabbing select-none"
                            >
                                {FILTER_TABS.map((tab) => (
                                    <button
                                        key={tab.key}
                                        aria-pressed={filterTab === tab.key}
                                        onClick={() => setFilterTab(tab.key)}
                                        className={`px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap transition ${
                                            filterTab === tab.key
                                                ? "bg-[#B93E25] text-white"
                                                : "bg-white border border-gray-300 text-gray-600"
                                        }`}
                                    >
                                        {t(tab.label)}
                                        {filterCounts[tab.key] > 0 &&
                                            ` (${filterCounts[tab.key]})`}
                                    </button>
                                ))}
                            </DragScrollRow>

                            {/* Tab content */}
                            <div className="flex-1 overflow-y-auto px-5 pb-4 scrollbar-hide">
                                <p id="recipe-filter-availability" className="text-xs text-gray-600 mb-4">
                                    {t("Filters use recorded recipe details. Some recipes have incomplete details; options with no matching recipes are unavailable.")}
                                </p>
                                {filterTab === "ingredient" && (
                                    <>
                                        <div className="flex items-center bg-gray-100 rounded-full px-4 py-2.5 mb-4">
                                            <Search className="w-4 h-4 text-gray-400 mr-2" />
                                            <input
                                                type="text"
                                                placeholder={t("Search ingredient")}
                                                value={filterIngredientQuery}
                                                onChange={(e) =>
                                                    setFilterIngredientQuery(
                                                        e.target.value,
                                                    )
                                                }
                                                className="w-full outline-none bg-transparent text-sm text-gray-600"
                                            />
                                        </div>

                                        {selectedIngredientObjs.length > 0 && (
                                            <div className="mb-4">
                                                <h4 className="text-sm font-bold text-gray-700 mb-2">{t("Selected")}</h4>
                                                <div className="grid grid-cols-4 gap-3">
                                                    {selectedIngredientObjs.map(
                                                        (ing) => (
                                                            <button
                                                                key={ing.name}
                                                                aria-label={t("เอาออก") + " " + ing.name}
                                                                onClick={() =>
                                                                    toggleFilter("ingredientNames", ing.name)
                                                                }
                                                                className="flex flex-col items-center gap-1"
                                                            >
                                                                <div className="relative w-14 h-14">
                                                                    <div className="w-14 h-14 rounded-full overflow-hidden bg-gray-100">
                                                                        <FoodThumbnail ingredient image={ing.image} category={ing.category} />
                                                                    </div>
                                                                    <span className="absolute -top-1 -right-1 w-5 h-5 bg-gray-900 text-white rounded-full flex items-center justify-center border-2 border-white">
                                                                        <X className="w-3 h-3" />
                                                                    </span>
                                                                </div>
                                                                <span className="text-xs text-gray-700 capitalize text-center break-words w-full">
                                                                    {ing.name}
                                                                </span>
                                                            </button>
                                                        ),
                                                    )}
                                                </div>
                                            </div>
                                        )}

                                        <h4 className="text-sm font-bold text-gray-700 mb-2">{t("All Ingredient")}</h4>
                                        <div className="grid grid-cols-4 gap-3">
                                            {visibleIngredients.map((ing) => {
                                                const isSelected =
                                                    selectedIngredientNames.includes(
                                                        ing.name,
                                                    );
                                                return (
                                                    <button
                                                        key={ing.name}
                                                        aria-pressed={isSelected}
                                                        onClick={() =>
                                                            toggleFilter("ingredientNames", ing.name)
                                                        }
                                                        className="flex flex-col items-center gap-1"
                                                    >
                                                        <div
                                                            className={`w-14 h-14 rounded-full overflow-hidden bg-gray-100 ${
                                                                isSelected
                                                                    ? "opacity-40"
                                                                    : ""
                                                            }`}
                                                        >
                                                            <FoodThumbnail ingredient image={ing.image} category={ing.category} />
                                                        </div>
                                                        <span
                                                            className={`text-xs capitalize text-center break-words w-full ${
                                                                isSelected
                                                                    ? "text-gray-400"
                                                                    : "text-gray-700"
                                                            }`}
                                                        >
                                                            {ing.name}
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </>
                                )}

                                {filterTab === "mealType" && (
                                    <FilterCheckboxList
                                        emojiMap={OPTION_EMOJI}
                                        options={MEAL_TYPE_OPTIONS}
                                        selected={selectedMealTypes}
                                        available={MEAL_TYPE_OPTIONS.filter((value) => filterRecipes.some((recipe) => matchesRecipeFilters(recipe, { mealType: [value] })))}
                                        onToggle={(value) => toggleFilter("mealType", value)}
                                    />
                                )}

                                {filterTab === "dietary" && (
                                    <FilterCheckboxList
                                        emojiMap={OPTION_EMOJI}
                                        options={DIETARY_OPTIONS}
                                        selected={selectedDietary}
                                        available={DIETARY_OPTIONS.filter((value) => filterRecipes.some((recipe) => matchesRecipeFilters(recipe, { dietary: [value] })))}
                                        onToggle={(value) => toggleFilter("dietary", value)}
                                    />
                                )}

                                {filterTab === "cuisine" && (
                                    <FilterCheckboxList
                                        emojiMap={OPTION_EMOJI}
                                        options={CUISINE_OPTIONS}
                                        selected={selectedCuisine}
                                        available={CUISINE_OPTIONS.filter((value) => filterRecipes.some((recipe) => matchesRecipeFilters(recipe, { cuisine: [value] })))}
                                        onToggle={(value) => toggleFilter("cuisine", value)}
                                    />
                                )}

                                {filterTab === "occasion" && (
                                    <FilterCheckboxList
                                        emojiMap={OPTION_EMOJI}
                                        options={OCCASION_OPTIONS}
                                        selected={selectedOccasion}
                                        available={OCCASION_OPTIONS.filter((value) => filterRecipes.some((recipe) => matchesRecipeFilters(recipe, { occasion: [value] })))}
                                        onToggle={(value) => toggleFilter("occasion", value)}
                                    />
                                )}
                            </div>

                            {/* Clear / Apply */}
                            <div className="flex shrink-0 items-center gap-3 px-5 py-4 border-t border-gray-100" style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}>
                                <button
                                    onClick={clearFilters}
                                    className="flex-1 py-3 rounded-full text-sm font-bold text-gray-600 border border-gray-300"
                                >{t("Clear")}</button>
                                <button
                                    onClick={applyFilters}
                                    className="flex-1 min-h-11 rounded-full bg-[#B93E25] py-3 text-sm font-bold text-white hover:bg-[#9F351F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B93E25]"
                                >{t("Apply")}</button>
                            </div>
                        </div>
                    </>
                )}

    </>);

    const renderPage = () => {
    if (currentView === "notifications") {
        return <Notifications items={notificationItems} ingredients={userIngredients} count={notificationCount} tab={notificationTab}
            kindFilter={notificationKind} onKindFilterChange={changeNotificationKind}
            onTabChange={changeNotificationTab}
            loading={notificationLoading || (!notificationError && (seekingMatch || notificationCount == null))}
            pending={notificationPending}
            error={notificationError} nextCursor={notificationCursor}
            onLoadMore={loadMoreNotifications}
            onRetry={syncNotifications} onReadAll={readAllNotifications} onOpen={openNotificationTarget}
            onBack={() => setCurrentView(notificationReturnView)} activeTab={activeTab} setActiveTab={handleTabChange}
            getScroll={getNotificationScroll} rememberScroll={rememberNotificationScroll} />;
    }
    if (currentView === "recipe-detail") {
        return (
            <RecipeDetail
                key={`${selectedRecipe?.id}:${selectedRecipe?.revision}:${selectedRecipe?.availability}`}
                recipe={selectedRecipe}
                reportFetch={reportFetch}
                userIngredients={userIngredients}
                savedSelection={recipeSelectionDraft}
                focusIngredientId={recipeFocusIngredient}
                addedStockId={recipeAddedStockId}
                notice={baseRecipeNotice}
                onAddFridgeItem={(ingredient, selection) => {
                    setRecipeSelectionDraft(selection);
                    setRecipeFridgeContext({
                        id: ingredient.catalog_ingredient_id,
                        name: ingredient.catalog_name ?? ingredient.name,
                        image: ingredient.image,
                        category: ingredient.catalog_category,
                        rowId: ingredient.id,
                        serial: recipeNavigationSerial.current,
                    });
                    setBarcodePrefill(null);
                    setCurrentView("add-ingredient");
                }}
                isFavorite={displayedFavoriteIds.has(selectedRecipe?.id)}
                favoritePending={isBaseFavoritePending(selectedRecipe?.id)}
                onToggleFavorite={toggleFavorite}
                activeTab={activeTab}
                setActiveTab={handleTabChange}
                onBack={() => {
                    const target = notificationDetailReturnView ?? baseRecipeReturnView;
                    setCurrentView(target);
                    if (!notificationDetailReturnView) setActiveTab(target);
                    setNotificationDetailReturnView(null);
                }}
                onConfirm={(ingredients, selection) => {
                    setRecipeSelectionDraft(selection);
                    setRecipeFocusIngredient(null);
                    setRecipeAddedStockId(null);
                    setSelectedIngredients(ingredients);
                    setCurrentView("create-recipe");
                    setActiveTab("cooking");
                }}
            />
        );
    }

    if (currentView === "create-recipe") {
        return (
            <CreateRecipe
                recipe={selectedRecipe}
                selectedIngredients={selectedIngredients}
                userIngredients={userIngredients}
                activeTab={activeTab}
                setActiveTab={handleTabChange}
                onBack={() => setCurrentView("recipe-detail")}
                onGenerate={async (preferences, updatedIngredients, nutritionTargets) => {
                    const serial = recipeNavigationSerial.current;
                    const preferenceError = await validateAllergyPreferences(apiFetch, preferences);
                    if (preferenceError) return preferenceError;
                    if (serial !== recipeNavigationSerial.current) return;
                    setCurrentView("cooking-page");
                    setCookingSource("create-recipe");
                    setGeneratedRecipe(null);
                    setGenerateError(null);
                    setIsGenerating(true);
                    try {
                        const requestedTargets = Object.entries(nutritionTargets ?? {});
                        const response = await apiFetch("/api/generate-recipe-text", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                                recipe: selectedRecipe,
                                ...(Number.isSafeInteger(selectedRecipe?.revision) && { base_recipe_revision: selectedRecipe.revision }),
                                ingredients: toPresenceIngredients(
                                    updatedIngredients || selectedIngredients,
                                ),
                                preferences,
                                ...(requestedTargets.length > 0 && { nutrition_targets: nutritionTargets }),
                            })
                        });
                        const result = await response.json();
                        if (response.ok && result.status === "success") {
                            const historyId = result.data.history_id ?? null;
                            const unconfirmedTargets = Object.fromEntries(requestedTargets
                                .filter(([key]) => !result.data.nutrition_target_results?.targets?.[key]));
                            setGeneratedRecipe({ ...result.data, _historyId: historyId,
                                ...(Object.keys(unconfirmedTargets).length > 0 && { _unconfirmedNutritionTargets: unconfirmedTargets }),
                            });
                            if (historyId !== null) {
                                if (result.notification) void loadNotifications(notificationTabRef.current);
                                setCookingHistory((prev) => [
                                    {
                                        ...result.data,
                                        id: historyId,
                                        image: selectedRecipe?.image || null,
                                        is_favorite: false,
                                        stars: 0,
                                        tag: null,
                                        feedback: null,
                                    },
                                    ...prev,
                                ]);
                            }
                        } else {
                            const baseError = result.detail?.code;
                            if (response.status === 409 && ["base_recipe_changed", "base_recipe_unavailable"].includes(baseError)) {
                                await refreshBaseRecipe(selectedRecipe.id, serial, baseError);
                                return;
                            }
                            console.error("Failed to generate:", result.message);
                            const selectionError = toUserFacingFridgeSelectionError(result.code, locale);
                            if (selectionError) setGenerateError(selectionError);
                            else setGenerateError(toUserFacingGenerateError(result.message, locale));
                            if (result.code === "fridge_selection_stale") void refreshFridgeAfterStaleSelection();
                        }
                    } catch (err) {
                        console.error("Error generating recipe text:", err);
                    } finally {
                        setIsGenerating(false);
                    }
                }}
            />
        );
    }

    if (currentView === "cooking-page") {
        return (
            <CookingPage
                recipe={selectedRecipe}
                generatedRecipe={generatedRecipe}
                reportFetch={reportFetch}
                generateError={generateError}
                isGenerating={isGenerating}
                activeTab={activeTab}
                setActiveTab={handleTabChange}
                onBack={() => {
                    recipeNavigationSerial.current += 1;
                    setCurrentView(cookingSource);
                    if (["home", "favorites"].includes(cookingSource)) setActiveTab(cookingSource);
                }}
                isCustom={cookingSource === "custom-cooking"}
                onRateRecipe={rateRecipe}
                historyItem={
                    displayedCookingHistory.find(
                        (item) => item.id === generatedRecipe?._historyId
                    ) || null
                }
                onToggleFavorite={toggleHistoryFavorite}
                favoritePending={isHistoryFavoritePending(generatedRecipe?._historyId)}
            />
        );
    }

    if (currentView === "user-ingredients") {
        return (
            <UserIngredients
                notificationCount={notificationCount} onNotifications={openNotifications}
                activeTab={activeTab}
                setActiveTab={handleTabChange}
                userIngredients={userIngredients}
                onAddManually={() => {
                    setBarcodePrefill(null);
                    setCurrentView("add-ingredient");
                }}
                onScanBarcode={() => setCurrentView("barcode-scan")}
                onOpenIngredient={(ing) => {
                    setSelectedIngredientDetail(ing);
                    setCurrentView("ingredient-detail");
                }}
                onBack={() => {
                    setCurrentView("home");
                    setActiveTab("home");
                }}
            />
        );
    }

    if (currentView === "ingredient-detail") {
        return (
            <IngredientDetail
                expiryTimeEnabled={expiryTimeEnabled}
                key={selectedIngredientDetail?.id}
                ingredient={userIngredients.find(item => item.id === selectedIngredientDetail?.id) ?? selectedIngredientDetail}
                setUserIngredients={setUserIngredients}
                onUpdated={(item) => {
                    setSelectedIngredientDetail(item);
                    setBarcodePrefill(null);
                }}
                barcodeCandidate={barcodePrefill?.ingredientId === selectedIngredientDetail?.id ? barcodePrefill : null}
                onScanBarcode={() => {
                    setBarcodePrefill(null);
                    setCurrentView("barcode-relink");
                }}
                onCancelBarcode={() => setBarcodePrefill(null)}
                activeTab={activeTab}
                setActiveTab={handleTabChange}
                onBack={() => {
                    setBarcodePrefill(null);
                    setSelectedIngredientDetail(null);
                    setCurrentView(notificationDetailReturnView ?? "user-ingredients");
                    setNotificationDetailReturnView(null);
                }}
                onDeleted={() => {
                    setSelectedIngredientDetail(null);
                    setCurrentView("user-ingredients");
                }}
            />
        );
    }

    if (currentView === "barcode-scan" || currentView === "barcode-relink") {
        const relink = currentView === "barcode-relink";
        return (
            <BarcodeScanPage
                activeTab={activeTab}
                setActiveTab={handleTabChange}
                onBack={() => setCurrentView(relink ? "ingredient-detail" : "user-ingredients")}
                onScanned={(data) => {
                    setBarcodePrefill(relink ? { ...data, ingredientId: selectedIngredientDetail?.id } : data);
                    setCurrentView(relink ? "ingredient-detail" : "add-ingredient");
                }}
                onAddManually={relink ? undefined : () => {
                    setBarcodePrefill(null);
                    setCurrentView("add-ingredient");
                }}
            />
        );
    }

    if (currentView === "favorites") {
        const missingBaseFavorites = baseFavorites.length < favoriteRecipeIds.length;
        return (
            <Favorites
                notificationCount={notificationCount} onNotifications={openNotifications}
                recipes={displayedBaseFavorites}
                getRecipeThumbnail={homeMenuThumbnail}
                baseFavoritesLoading={baseFavoriteIdsLoading ||
                    (favoriteSnapshots.ids !== favoriteRecipeIds && missingBaseFavorites)}
                baseFavoritesError={favoriteSnapshots.ids === favoriteRecipeIds && favoriteSnapshots.failed && missingBaseFavorites}
                onOpenFilters={openFilterPanel} filtersOpen={showFilterPanel} searchBarRef={searchBarRef}
                filtersActive={filtersActive}
                recipeFilters={activeFilters}
                categories={[...new Set([...categories, ...displayedBaseFavorites.flatMap(recipe => recipe.tags ?? [])])]}
                favoriteRecipeIds={[...displayedFavoriteIds]}
                toggleFavorite={toggleFavorite}
                isBaseFavoritePending={isBaseFavoritePending} isHistoryFavoritePending={isHistoryFavoritePending}
                activeTab={activeTab}
                setActiveTab={handleTabChange}
                onBack={() => {
                    recipeNavigationSerial.current += 1;
                    setCurrentView("home");
                    setActiveTab("home");
                }}
                onSelectRecipe={selectFavoriteRecipe}
                tab={favoritesTab}
                onTabChange={setFavoritesTab}
                historyFavorites={displayedCookingHistory.filter((item) => item.is_favorite)}
                onToggleHistoryFavorite={toggleHistoryFavorite}
                onOpenHistoryItem={(item) => {
                    setSelectedHistoryItem(item);
                    setHistoryReturnView("favorites");
                    setCurrentView("history-detail");
                }}
            />
        );
    }

    if (currentView === "add-ingredient") {
        return (
            <AddIngredient
                expiryTimeEnabled={expiryTimeEnabled}
                setUserIngredients={setUserIngredients}
                activeTab={activeTab}
                setActiveTab={handleTabChange}
                prefill={barcodePrefill}
                recipeIngredient={recipeFridgeContext}
                onSaved={recipeFridgeContext ? returnToRecipeAfterAdd : undefined}
                onBack={() => recipeFridgeContext ? returnToRecipeAfterAdd() : setCurrentView("user-ingredients")}
            />
        );
    }

    if (currentView === "custom-cooking") {
        return (
            <CustomCookingPage
                notificationCount={notificationCount} onNotifications={openNotifications}
                userIngredients={userIngredients}
                activeTab={activeTab}
                setActiveTab={handleTabChange}
                apiFetch={apiFetch}
                savedDraft={customCookingDraft}
                onFridgeStale={refreshFridgeAfterStaleSelection}
                onBack={() => {
                    setCustomCookingDraft(null);
                    setCurrentView("home");
                    setActiveTab("home");
                }}
                onRecipeReady={(result, draft) => {
                    setCustomCookingDraft(draft);
                    const historyId = result.data.history_id ?? null;
                    setGeneratedRecipe({ ...result.data, _historyId: historyId });
                    if (historyId !== null) {
                        if (result.notification) void loadNotifications(notificationTabRef.current);
                        setCookingHistory(prev => prev.some(item => item.id === historyId) ? prev : [{
                            ...result.data,
                            id: historyId,
                            image: result.data.image_url ?? null,
                            is_favorite: false,
                            stars: 0,
                            tag: null,
                            feedback: null,
                        }, ...prev]);
                    }
                    setSelectedRecipe(null);
                    setCookingSource("custom-cooking");
                    setGenerateError(null);
                    setIsGenerating(false);
                    setCurrentView("cooking-page");
                }}
            />
        );
    }

    if (currentView === "profile") {
        return (
            <Profile
                view={profileView} setView={setProfileView}
                historyBrowse={historyBrowse} setHistoryBrowse={setHistoryBrowse}
                notificationCount={notificationCount} onNotifications={openNotifications}
                onNotificationPause={setProfileNotificationPaused}
                loadNotificationPreferences={loadNotificationPreferences}
                saveNotificationPreferences={saveNotificationPreferences}
                cookingHistory={displayedCookingHistory}
                activeTab={activeTab}
                setActiveTab={handleTabChange}
                onBack={() => {
                    setCurrentView("home");
                    setActiveTab("home");
                }}
                onOpenHistoryItem={(item) => {
                    setSelectedHistoryItem(item);
                    setHistoryReturnView("profile");
                    setCurrentView("history-detail");
                }}
            />
        );
    }

    if (currentView === "history-detail") {
        return (
            <HistoryDetail
                key={selectedHistoryItem?.id}
                item={selectedHistoryItem}
                reportFetch={reportFetch}
                onRateRecipe={rateRecipe}
                activeTab={activeTab}
                setActiveTab={handleTabChange}
                onBack={() => setCurrentView(historyReturnView)}
            />
        );
    }

    return (
        // พื้นหลังสีเทา เพื่อให้ตัวแอปสีขาวโดดเด่นขึ้นมา (เวลาเปิดบนคอม)
        <PageShell className="home-screen" lockScroll={showFilterPanel}>
            {/* 📱 กล่องแอปพลิเคชัน (จำกัดความกว้างเป็นทรงมือถือ) */}

                {/* === เนื้อหาหลักของแอป (Content) === */}
                <div
                    className="flex-1 pb-8 px-5 pt-8 scrollbar-hide"
                >
                    {/* Logo */}
                    <div className="flex justify-center mb-6 relative">
                        <NotificationBell count={notificationCount} onClick={openNotifications} />
                        <img
                            src={logo}
                            alt="HomeMade"
                            className="h-18 object-contain"
                        />
                    </div>

                    <RecipeSearchBar value={searchQuery} onChange={setSearchQuery} onOpenFilters={openFilterPanel}
                        containerRef={searchBarRef} filtersOpen={showFilterPanel}
                        filtersActive={filtersActive} />

                    <FoodBlogBanner />

                    {/* Categories */}
                    <h3 className="text-lg font-bold text-gray-900 mb-4">{t("Categories")}</h3>
                    <DragScrollRow id="home-categories" className="flex gap-3 pb-2 mb-6 -mx-5 px-5 scrollbar-hide">
                        {categories.map((category, index) => (
                            <button
                                key={index}
                                onClick={() => setSelectedCategory(category)}
                                aria-pressed={selectedCategory === category}
                                className={`min-h-11 shrink-0 max-w-full px-5 py-2 rounded-full text-sm font-medium whitespace-nowrap shadow-sm transition cursor-grab active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B93E25] ${
                                    selectedCategory === category
                                        ? "bg-[#B93E25] text-white"
                                        : "bg-white border border-[#B93E25] text-[#9F351F] hover:bg-orange-50"
                                }`}
                            >
                                {t(category)}
                            </button>
                        ))}
                    </DragScrollRow>

                    {/* Recipe Cards */}
                    {recipesStatus === "loading" && <MenuCardSkeletons label={t("กำลังโหลดเมนู…")} />}
                    {recipesStatus !== "loading" && filteredRecipes.length === 0 && (
                        recipesStatus === "error" ? (
                            <p role="alert" className="px-5 py-8 text-center text-sm text-gray-600">{t("โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่")}</p>
                        ) : (
                            <p className="px-5 py-8 text-center text-sm text-gray-600">{t("No recipes match your search and filters. Try changing or clearing them.")}</p>
                        )
                    )}
                    <div className="grid grid-cols-2 gap-4">
                        {filteredRecipes.map((recipe, index) => (
                            <div
                                key={recipe.id}
                                className="relative group rounded-3xl border border-gray-200 bg-white p-3"
                            >
                                <RecipeFavoriteButton name={t(recipe.name)} saved={displayedFavoriteIds.has(recipe.id)}
                                    pending={isBaseFavoritePending(recipe.id)}
                                    onToggle={() => toggleFavorite(recipe.id)} className="absolute top-2 right-2 z-10" />
                                <button type="button" onClick={() => openBaseRecipe(recipe, "home")}
                                    className="block w-full rounded-2xl text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B93E25]">
                                    <MenuCardImage image={recipe.image} thumbnail={homeMenuThumbnail(recipe.image)} eager={index < 2} />
                                    <span className="mb-2 block font-bold text-gray-800 wrap-anywhere">{t(recipe.name)}</span>
                                </button>
                                <div className="flex flex-col gap-1">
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
                            </div>
                        ))}
                    </div>
                </div>

                {/* === 🔘 Bottom Navigation (แถบเมนูด้านล่าง) === */}
                <BottomMenu
                    activeTab={activeTab}
                    setActiveTab={handleTabChange}
                />

        </PageShell>
    );
    };
    const notice = toastQueue[0];
    const expiryToastAllowed = ["home", "user-ingredients", "favorites", "profile"].includes(currentView) &&
        !(currentView === "profile" && profileNotificationPaused);
    // An earlier reminder can display ahead of a confirmation on a save screen.
    const showToast = notice && !isGenerating && !showFilterPanel &&
        (expiryToastAllowed || toastQueue.some(entry => entry.message));
    return <SuccessToastContext.Provider value={enqueueSuccessToast}>
        {renderPage()}{recipeFilterPanel}
        {showToast && <NotificationToast key={notice.id} notice={notice} ingredients={userIngredients} onDismiss={dismissToast}
            onOpen={notice.items ? () => openToast(notice) : undefined} />}
    </SuccessToastContext.Provider>;
}

function FilterCheckboxList({ options, selected, onToggle, emojiMap, available }) {
    const { t } = useLocale();
    return (
        <div className="flex flex-col gap-3">
            {options.map((option) => {
                const isChecked = selected.includes(option);
                const unavailable = !available.includes(option);
                return (
                    <button
                        key={option}
                        type="button"
                        aria-pressed={isChecked}
                        disabled={unavailable && !isChecked}
                        aria-describedby={unavailable ? "recipe-filter-availability" : undefined}
                        onClick={() => onToggle(option)}
                        className="flex items-center justify-between gap-3 bg-gray-100 p-3 rounded-2xl cursor-pointer text-left disabled:cursor-not-allowed disabled:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B93E25]"
                    >
                        <span className={`font-medium text-base ${unavailable ? "text-gray-600" : "text-black"}`}>
                            {emojiMap?.[option] && (
                                <span aria-hidden="true" className="mr-2">{emojiMap[option]}</span>
                            )}
                            {t(option)}
                            {unavailable && <span className="block text-xs font-normal mt-1">{t("No recipes support this option yet")}</span>}
                        </span>
                        <div
                            className={`w-6 h-6 rounded flex items-center justify-center transition-colors ${
                                isChecked
                                    ? "bg-gray-800"
                                    : "bg-white border-2 border-gray-300"
                            }`}
                        >
                            {isChecked && (
                                <svg
                                    className="w-4 h-4 text-white"
                                    fill="none"
                                    stroke="currentColor"
                                    viewBox="0 0 24 24"
                                >
                                    <path
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        strokeWidth="3"
                                        d="M5 13l4 4L19 7"
                                    />
                                </svg>
                            )}
                        </div>
                    </button>
                );
            })}
        </div>
    );
}

export default function AccountApp() {
    const { user } = useAuth();
    return <App key={user?.id ?? "anonymous"} />;
}

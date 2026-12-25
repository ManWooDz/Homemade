import PageShell from "../components/PageShell";
import { PageBackButton } from "../components/BackButton";
import { useContext, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ChevronDown,
  ChevronRight,
  History,
  Globe,
  SlidersHorizontal,
  HelpCircle,
  LogOut,
  Mail,
  ChefHat,
  Star,
  Heart,
  UserRound,
  Search,
  X,
  BookOpen,
  Lightbulb,
  Info,
  Bell,
  ShieldCheck,
} from "lucide-react";
import logo from "../assets/HomeMade_Logo.png";
import NotificationBell from "../components/NotificationBell";
import NotificationPreferenceForm from "../components/NotificationPreferenceForm";
import BottomMenu from "../components/bottomMenu";
import { OptionChips, OptionList } from "../components/OptionPicker";
import { getTagColor } from "../utils/tagColors";
import { useAuth } from "../context/AuthContext";
import { useLocale } from "../context/LocaleContext";
import { SuccessToastContext } from "../context/SuccessToastContext";
import CookingPreferenceFields from "../components/CookingPreferenceFields";
import { emptyCookingPreferences, readCookingPreferences, serializeCookingPreferences, loadCookingPreferences, orderedPreferenceSaver } from "../utils/cookingPreferences.js";
import ProfileEditor from "../components/ProfileEditor";
import { filterHistory } from "../utils/history";
import {
  OTHER_OPTION,
  CUISINE_OPTIONS,
  FREQUENCY_OPTIONS,
  GOAL_OPTIONS,
  toggleInList,
} from "../constants/preferenceOptions";
import { CUISINE_ICONS, EQUIPMENT_ICONS, FREQUENCY_ICONS, GOAL_ICONS } from "../constants/preferenceIcons";

const LANGUAGE_OPTIONS = [
  { code: "th", label: "ไทย", description: "Thai", descriptionLang: "en" },
  { code: "en", label: "English", description: "ภาษาอังกฤษ", descriptionLang: "th" },
];

function Header({ title, onBack, notificationCount, onNotifications }) {
  return (
    <div className="shrink-0 pt-8 px-6 flex items-center justify-center relative z-20 mb-6">
      <PageBackButton onClick={onBack} />
      {title ? (
        <h2 className="w-full min-w-0 min-h-18 px-12 flex items-center justify-center text-center text-lg font-bold text-black">{title}</h2>
      ) : (
        <img src={logo} alt="HomeMade" className="h-18 object-contain" />
      )}
      {onNotifications && <NotificationBell count={notificationCount} onClick={onNotifications} />}
    </div>
  );
}

function FlagIcon({ code }) {
  if (code === "th") {
    return (
      <svg aria-hidden="true" viewBox="0 0 30 20" className="w-5 h-3.5 rounded-sm overflow-hidden shrink-0">
        <rect width="30" height="20" fill="#A51931" />
        <rect y="3.33" width="30" height="13.33" fill="#F4F5F8" />
        <rect y="6.67" width="30" height="6.67" fill="#2D2A4A" />
      </svg>
    );
  }
  if (code === "en") {
    const stripeHeight = 20 / 13;
    return (
      <svg aria-hidden="true" viewBox="0 0 30 20" className="w-5 h-3.5 rounded-sm overflow-hidden shrink-0">
        <rect width="30" height="20" fill="#B22234" />
        {Array.from({ length: 6 }).map((_, i) => (
          <rect
            key={i}
            y={(i * 2 + 1) * stripeHeight}
            width="30"
            height={stripeHeight}
            fill="#fff"
          />
        ))}
        <rect width="12" height={(7 * 20) / 13} fill="#3C3B6E" />
      </svg>
    );
  }
  return null;
}

function MenuRow({ icon, label, onClick }) {
    const { t } = useLocale();
  return (
    <button
      onClick={onClick}
      className="w-full min-h-16 hover:bg-gray-50 px-1 py-4 flex items-center gap-3 transition-colors"
    >
      <div aria-hidden="true" className="w-8 h-8 flex items-center justify-center text-[#B93E25] shrink-0">
        {icon}
      </div>
      <span className="flex-1 min-w-0 text-left text-base font-medium text-gray-900">
        {t(label)}
      </span>
      <ChevronRight aria-hidden="true" className="w-5 h-5 text-gray-500 shrink-0" />
    </button>
  );
}

export default function Profile({
  view, setView,
  historyBrowse, setHistoryBrowse,
  cookingHistory,
  activeTab,
  setActiveTab,
  onBack,
  onOpenHistoryItem,
  notificationCount, onNotifications, onNotificationPause,
  loadNotificationPreferences, saveNotificationPreferences,
}) {
  useEffect(() => { onNotificationPause?.(view !== "main"); return () => onNotificationPause?.(false); }, [view, onNotificationPause]);

  const { locale: language, t } = useLocale();
  const showSuccessToast = useContext(SuccessToastContext);
  const [languageSaving, setLanguageSaving] = useState(false);
  const [languageError, setLanguageError] = useState("");
  const languageRequest = useRef(false);
  const [photo, setPhoto] = useState(null);
  const [photoError, setPhotoError] = useState(false);
  const [photoReload, setPhotoReload] = useState(0);

  const goMain = () => setView("main");

  const navigate = useNavigate();
  const { user, logout, updateLanguage } = useAuth();
  const { apiFetch } = useAuth();
  const avatarUrl = user?.has_avatar && photo?.owner === user.id ? photo.url : "";

  useEffect(() => {
    if (!user?.has_avatar) return;
    const controller = new AbortController();
    let createdUrl;
    (async () => {
      try {
        const response = await apiFetch("/api/user-profile/avatar", { signal: controller.signal });
        if (!response.ok) throw new Error("Avatar unavailable");
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        createdUrl = URL.createObjectURL(blob);
        setPhoto({ owner: user.id, url: createdUrl });
        setPhotoError(false);
      } catch {
        if (!controller.signal.aborted) setPhotoError(true);
      }
    })();
    return () => { controller.abort(); if (createdUrl) URL.revokeObjectURL(createdUrl); };
  }, [apiFetch, user?.id, user?.has_avatar, photoReload]);

  const changeLanguage = async code => {
    if (languageRequest.current || code === language) return;
    languageRequest.current = true;
    setLanguageSaving(true);
    setLanguageError("");
    const result = await updateLanguage(code);
    setLanguageSaving(false);
    languageRequest.current = false;
    if (!result.success) setLanguageError("บันทึกภาษาไม่สำเร็จ กรุณาลองอีกครั้ง");
  };

  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const [cuisinePreferences, setCuisinePreferences] = useState([]);
  const [preferences, setPreferences] = useState(emptyCookingPreferences);
  const savedBody = useRef({});
  const saveSequence = useRef(0);
  const [saveInOrder] = useState(() => orderedPreferenceSaver(apiFetch));
  const [prefsAttempt, setPrefsAttempt] = useState(0);
  const [prefsSaving, setPrefsSaving] = useState(false);
  const [cookingFrequency, setCookingFrequency] = useState("");
  const [cookingGoals, setCookingGoals] = useState([]);
  const [prefsError, setPrefsError] = useState("");

  useEffect(() => {
    if (view !== "preferences" || prefsLoaded) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await loadCookingPreferences(apiFetch);
        if (cancelled) return;
        setCuisinePreferences(data.cuisine_preferences || []);
        setPreferences(readCookingPreferences(data));
        setCookingFrequency(data.cooking_frequency || "");
        setCookingGoals(data.cooking_goals || []);
        savedBody.current = { cuisine_preferences: data.cuisine_preferences || [], dietary_restrictions: data.dietary_restrictions || [], equipment: data.equipment || [], cooking_frequency: data.cooking_frequency || null, cooking_goals: data.cooking_goals || [] };
        setPrefsError("");
        setPrefsLoaded(true);
      } catch {
        if (!cancelled) setPrefsError("โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [view, prefsLoaded, apiFetch, prefsAttempt]);

  const savePreferences = async (overrides) => {
    if (!prefsLoaded) return;
    const sequence = ++saveSequence.current;
    setPrefsSaving(true);
    savedBody.current = { ...savedBody.current, ...overrides };
    try {
      await saveInOrder(savedBody.current);
      if (sequence === saveSequence.current) setPrefsError("");
    } catch {
      if (sequence === saveSequence.current) setPrefsError("บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง");
    } finally {
      if (sequence === saveSequence.current) setPrefsSaving(false);
    }
  };

  const changeCookingPreferences = (next, { draft = false } = {}) => {
    setPreferences(next);
    const incomplete = [["allergies", "allergyOther"], ["dietary", "dietaryOther"], ["equipment", "equipmentOther"]]
      .some(([key, other]) => next[key].includes(OTHER_OPTION) && next[other].some(value => !value.trim()));
    if (!draft && !incomplete) savePreferences(serializeCookingPreferences(next));
  };

  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const logoutDialog = useRef(null);
  const logoutRequest = useRef(false);

  const handleLogout = async () => {
    if (logoutRequest.current) return;
    logoutRequest.current = true;
    setIsLoggingOut(true);
    setLogoutError("");
    const result = await logout();
    logoutRequest.current = false;
    setIsLoggingOut(false);
    if (result.success) {
      logoutDialog.current?.close();
      navigate("/login", { replace: true });
    } else {
      setLogoutError(result.error);
    }
  };

  const visibleHistory = filterHistory(cookingHistory || [], historyBrowse);
  const updateHistoryBrowse = patch => setHistoryBrowse(previous => ({ ...previous, ...patch }));
  const favoritesOnly = historyBrowse.favorite === "favorites";

  if (view === "edit") {
    return (
      <PageShell scrollKey={view}>

          <Header onBack={goMain} />
          <main className="flex-1 pb-8">
            <ProfileEditor key={user?.id} avatarUrl={avatarUrl} onCancel={goMain} onSaved={() => {
              setPhotoReload(value => value + 1);
              showSuccessToast(t("บันทึกโปรไฟล์แล้ว"));
              goMain();
            }} />
          </main>
          <BottomMenu activeTab={activeTab} setActiveTab={setActiveTab} />

      </PageShell>
    );
  }

  if (view === "history") {
    return (
      <PageShell scrollKey={view}>

          <Header title={t("Cooking History")} onBack={goMain} />
          <div className="flex-1 px-5 pb-8">
            <label htmlFor="history-search" className="block text-sm font-medium text-gray-700 mb-2">{t("ค้นหาประวัติ")}</label>
            <div className="relative mb-4">
              <Search aria-hidden="true" className="absolute left-3 top-3.5 w-5 h-5 text-gray-500" />
              <input id="history-search" type="search" value={historyBrowse.query}
                onChange={event => updateHistoryBrowse({ query: event.target.value })}
                placeholder={t("ชื่อเมนูหรือวัตถุดิบ")}
                className="w-full min-h-12 rounded-xl border border-gray-300 pl-10 pr-12 text-gray-900 placeholder:text-gray-500 focus-visible:outline-2 focus-visible:outline-[#B93E25]" />
              {historyBrowse.query && <button type="button" aria-label={t("ล้างคำค้น")}
                onClick={() => updateHistoryBrowse({ query: "" })}
                className="absolute right-0 top-0 min-w-12 min-h-12 flex items-center justify-center text-gray-600 rounded-xl focus-visible:outline-2 focus-visible:outline-[#B93E25]"><X className="w-5 h-5" /></button>}
            </div>
            <div className="flex items-center gap-2">
              <button type="button" aria-pressed={favoritesOnly}
                onClick={() => updateHistoryBrowse({ favorite: favoritesOnly ? "all" : "favorites" })}
                className={`min-h-11 shrink-0 px-3 py-2 rounded-full text-sm font-medium border border-[#B93E25] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B93E25] ${favoritesOnly ? "bg-[#B93E25] text-white" : "bg-white text-[#B93E25]"}`}>
                {t("♥ รายการโปรด")}
              </button>
              <div className="relative min-w-0 text-[#B93E25]">
                <select id="history-rating-filter" aria-label={t("กรองตามคะแนน")} value={historyBrowse.rating}
                  onChange={event => updateHistoryBrowse({ rating: event.target.value })}
                  className={`min-h-11 w-full appearance-none truncate rounded-full border border-[#B93E25] pl-3 pr-7 text-sm font-medium cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B93E25] ${historyBrowse.rating === "all" ? "bg-white" : "bg-[#FDECE5]"}`}>
                  <option value="all">{t("ทุกคะแนน")}</option>
                  <option value="unrated">{t("ยังไม่ให้คะแนน")}</option>
                  {[1, 2, 3, 4, 5].map(stars => <option key={stars} value={stars}>{t("{stars} ดาว", { stars })}</option>)}
                </select>
                <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-2 top-1/2 size-4 -translate-y-1/2" />
              </div>
            </div>
            <div className="flex items-center justify-between gap-3 my-3">
              <p role="status" className="text-sm text-gray-600">{t("พบ {count} รายการ", { count: visibleHistory.length })}</p>
              <button type="button" onClick={() => setHistoryBrowse({ query: "", favorite: "all", rating: "all" })}
                disabled={!historyBrowse.query && historyBrowse.favorite === "all" && historyBrowse.rating === "all"}
                className="min-h-11 px-2 text-sm font-medium text-[#B93E25] disabled:text-gray-500 disabled:opacity-60 rounded-lg focus-visible:outline-2 focus-visible:outline-[#B93E25]">{t("ล้างตัวกรอง")}</button>
            </div>
            {!cookingHistory || cookingHistory.length === 0 ? (
              <div className="text-center text-gray-400 mt-10">
                <ChefHat className="w-10 h-10 mx-auto mb-2 text-gray-300" />
                <p>{t("ยังไม่มีเมนูที่เคยสร้าง")}</p>
              </div>
            ) : visibleHistory.length === 0 ? (
              <div className="text-center text-gray-400 mt-10">
                <Heart className="w-10 h-10 mx-auto mb-2 text-gray-300" />
                <p>{t("ไม่พบประวัติที่ตรงกับการค้นหาหรือตัวกรอง")}</p>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {visibleHistory.map((item) => (
                  <button type="button"
                    key={item.id}
                    onClick={() => onOpenHistoryItem?.(item)}
                    className="w-full text-left bg-gray-50 rounded-2xl p-3 flex items-center gap-3 shadow-sm cursor-pointer active:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B93E25]"
                  >
                    <div className="w-16 h-16 rounded-full overflow-hidden bg-white shrink-0">
                      <img
                        src={
                          item.image ||
                          "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?ixlib=rb-4.0.3&auto=format&fit=crop&w=200&q=80"
                        }
                        alt={item.recipe_name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="font-bold text-gray-800 truncate">
                        {item.recipe_name}
                      </h4>
                      {item.diet_tags && item.diet_tags.length > 0 && (
                        <div className="flex gap-2 mt-1">
                          {item.diet_tags.slice(0, 2).map((tag, idx) => (
                            <span
                              key={idx}
                              className={`text-xs font-medium px-2 py-0.5 rounded-full max-w-full break-words ${getTagColor(tag)}`}
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                      {item.stars > 0 && (
                        <div className="flex items-center gap-1 mt-1">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <Star
                              key={n}
                              className={`w-3.5 h-3.5 ${
                                n <= item.stars
                                  ? "text-[#B93E25] fill-[#B93E25]"
                                  : "text-gray-500"
                              }`}
                            />
                          ))}
                          {item.tag && (
                            <span className="text-xs text-gray-600 ml-1">
                              {t(item.tag)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    {item.is_favorite && (
                      <Heart className="w-4 h-4 text-red-500 fill-current shrink-0" />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
          <BottomMenu activeTab={activeTab} setActiveTab={setActiveTab} />

      </PageShell>
    );
  }

  if (view === "language") {
    return (
      <PageShell scrollKey={view}>

          <Header title={t("Language")} onBack={goMain} />
          <main className="flex-1 px-6 pb-8">
            <fieldset aria-busy={languageSaving} aria-describedby="language-help" className="min-w-0">
              <legend className="text-xl font-semibold text-gray-900">{t("เลือกภาษาของแอป")}</legend>
              <p id="language-help" className="mt-2 mb-6 text-sm text-gray-600 leading-relaxed">{t("เลือกแล้วบันทึกให้อัตโนมัติ")}</p>
              <div className="flex flex-col gap-3">
              {LANGUAGE_OPTIONS.map((opt) => (
                <label
                  key={opt.code}
                  className={`w-full min-h-20 flex items-center justify-between gap-3 px-4 py-4 rounded-2xl border transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#B93E25] ${languageSaving ? "opacity-60 cursor-wait" : "cursor-pointer"} ${
                    language === opt.code
                      ? "bg-[#FDECE5] border-[#B93E25]"
                      : "bg-white border-gray-300 hover:bg-gray-50 hover:border-gray-400"
                  }`}
                >
                  <input type="radio" name="profile-language" value={opt.code} checked={language === opt.code}
                    onChange={() => changeLanguage(opt.code)} aria-label={opt.label} lang={opt.code} aria-disabled={languageSaving} className="sr-only" />
                  <span className="flex min-w-0 items-center gap-3">
                    <FlagIcon code={opt.code} />
                    <span className="flex flex-col gap-0.5">
                      <span lang={opt.code} className="text-base font-semibold text-gray-900">{opt.label}</span>
                      <span lang={opt.descriptionLang} className={language === opt.code ? "text-sm text-[#93402D]" : "text-sm text-gray-600"}>{opt.description}</span>
                    </span>
                  </span>
                  <span aria-hidden="true" className="flex shrink-0 items-center gap-3">
                    {language === opt.code && <span className="text-xs font-semibold text-[#B93E25]">{t("ใช้งานอยู่")}</span>}
                  <span
                    className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition ${
                      language === opt.code
                        ? "border-[#B93E25]"
                        : "border-gray-400"
                    }`}
                  >
                    {language === opt.code && (
                      <span className="w-2.5 h-2.5 rounded-full bg-[#B93E25]" />
                    )}
                  </span>
                  </span>
                </label>
              ))}
              </div>
            </fieldset>
            <p role="status" className="mt-5 min-h-6 text-sm text-gray-600">{languageSaving ? t("กำลังบันทึกภาษา...") : ""}</p>
            {languageError && <p role="alert" className="mt-3 text-sm text-red-700">{t(languageError)}</p>}
          </main>
          <BottomMenu activeTab={activeTab} setActiveTab={setActiveTab} />

      </PageShell>
    );
  }

  if (view === "notification-preferences") {
    return (
      <PageShell scrollKey={view}>
        <Header title={t("การตั้งค่าการแจ้งเตือน")} onBack={goMain} />
        <main className="flex-1 px-6 pb-8">
          <NotificationPreferenceForm loadPreferences={loadNotificationPreferences} savePreferences={saveNotificationPreferences} />
        </main>
        <BottomMenu activeTab={activeTab} setActiveTab={setActiveTab} />
      </PageShell>
    );
  }

  if (view === "preferences") {
    return (
      <PageShell className="profile-preferences-screen" scrollKey={view}>

          <Header title={t("Preferences")} onBack={goMain} />
          <div className="profile-preferences-feedback shrink-0 px-6 pb-4">
            {(prefsLoaded || !prefsError) && <p role="status" className="text-sm text-gray-600">{t(!prefsLoaded ? "กำลังโหลดค่าจากโปรไฟล์…" : prefsSaving ? "กำลังบันทึกค่าการทำอาหาร…" : "เลือกแล้วบันทึกให้อัตโนมัติ")}</p>}
            {[["allergies", "allergyOther"], ["dietary", "dietaryOther"], ["equipment", "equipmentOther"]].some(([key, other]) => preferences[key].includes(OTHER_OPTION) && preferences[other].some(value => !value.trim())) && <p role="status" className="mt-3 text-sm text-gray-700">{t("กรุณาระบุข้อความในตัวเลือกอื่น ๆ ให้ครบ")}</p>}
            {prefsError && <div role="alert" className="mt-3 text-sm text-red-700">
              <p>{t(prefsError)}</p>
              <button type="button" className="mt-2 min-h-11 rounded-full border border-[#B93E25] px-4 font-semibold text-[#9F351F]" onClick={() => {
                if (prefsLoaded) savePreferences({});
                else { setPrefsError(""); setPrefsAttempt(value => value + 1); }
              }}>{t(prefsLoaded ? "ลองบันทึกใหม่" : "ลองโหลดใหม่")}</button>
            </div>}
          </div>
          <main className="profile-preferences-content flex-1 min-h-0 scrollbar-hide px-6 pb-8">
            <fieldset disabled={!prefsLoaded} className="profile-preference-form min-w-0 disabled:opacity-60">
            <section className="profile-preference-section" aria-labelledby="preference-cuisine">
            <h3 id="preference-cuisine" className="text-base font-semibold text-gray-900 mb-3">{t("คุณชอบอาหารแบบไหน?")}</h3>
            <div>
              <OptionChips
                options={CUISINE_OPTIONS}
                iconMap={CUISINE_ICONS}
                selected={cuisinePreferences}
                multiple
                onToggle={(option) => {
                  const next = toggleInList(cuisinePreferences, option);
                  setCuisinePreferences(next);
                  savePreferences({ cuisine_preferences: next });
                }}
              />
            </div>

            </section>

            <div className="profile-preference-groups">
              <CookingPreferenceFields value={preferences} onChange={changeCookingPreferences} onBlur={changeCookingPreferences} equipmentIcons={EQUIPMENT_ICONS} />
            </div>

            <section className="profile-preference-section" aria-labelledby="preference-frequency">
            <h3 id="preference-frequency" className="text-base font-semibold text-gray-900 mb-3">{t("คุณทำอาหารบ่อยแค่ไหน?")}</h3>
            <div>
              <OptionList
                options={FREQUENCY_OPTIONS}
                iconMap={FREQUENCY_ICONS}
                selected={cookingFrequency}
                multiple={false}
                onToggle={(option) => {
                  setCookingFrequency(option);
                  savePreferences({ cooking_frequency: option });
                }}
              />
            </div>

            </section>

            <section className="profile-preference-section" aria-labelledby="preference-goals">
            <h3 id="preference-goals" className="text-base font-semibold text-gray-900 mb-3">{t("คุณทำอาหารเพื่ออะไร?")}</h3>
            <div>
              <OptionList
                options={GOAL_OPTIONS}
                iconMap={GOAL_ICONS}
                selected={cookingGoals}
                multiple
                onToggle={(option) => {
                  const next = toggleInList(cookingGoals, option);
                  setCookingGoals(next);
                  savePreferences({ cooking_goals: next });
                }}
              />
            </div>

            </section>
            </fieldset>
          </main>
          <BottomMenu activeTab={activeTab} setActiveTab={setActiveTab} />

      </PageShell>
    );
  }

  if (view === "helps") {
    return (
      <PageShell scrollKey={view}>

          <Header title={t("ช่วยเหลือ")} onBack={goMain} />
          <main className="flex-1 min-h-0 px-6 pt-2 pb-8">
            <section aria-labelledby="help-how-to" className="mb-8">
              <BookOpen aria-hidden="true" className="w-8 h-8 text-[#B93E25] mb-4" />
              <h1 id="help-how-to" className="text-2xl font-bold text-gray-900 leading-snug mb-3">{t("วิธีใช้งาน")}</h1>
              <p className="text-base text-gray-700 leading-7">{t("เพิ่มวัตถุดิบใน My Fridge หรือเลือกเมนูจากหน้าแรก แล้วกด \"สร้างเมนูอาหารกันเลย\" เพื่อให้ AI คิดสูตรอาหารจากวัตถุดิบที่มี")}</p>
            </section>
            <section aria-labelledby="help-tips" className="border-t border-gray-200 pt-6 mb-8">
              <h2 id="help-tips" className="flex items-center gap-3 text-lg font-semibold text-gray-900 mb-3">
                <Lightbulb aria-hidden="true" className="w-5 h-5 text-[#B93E25] shrink-0" />
                {t("Tips")}
              </h2>
              <p className="text-base text-gray-700 leading-7">{t("ระบุอาการแพ้อาหารและอุปกรณ์ที่มีให้ครบ เพื่อให้สูตรอาหารที่ได้ปลอดภัยและทำได้จริง")}</p>
            </section>
            <section aria-labelledby="help-terms" className="rounded-2xl bg-gray-50 p-5">
              <h2 id="help-terms" className="flex items-start gap-2 text-base font-semibold text-gray-900 mb-3">
                <Info aria-hidden="true" className="w-5 h-5 mt-0.5 text-gray-600 shrink-0" />
                {t("ข้อกำหนดการใช้งาน (TOS)")}
              </h2>
              <p className="text-sm text-gray-600 leading-6">{t("สูตรอาหารและข้อมูลโภชนาการที่สร้างโดย AI เป็นการคาดการณ์เพื่อการอ้างอิงเท่านั้น โปรดตรวจสอบวัตถุดิบและปริมาณจริงก่อนรับประทาน โดยเฉพาะผู้ที่มีอาการแพ้อาหาร")}</p>
            </section>
          </main>
          <BottomMenu activeTab={activeTab} setActiveTab={setActiveTab} />

      </PageShell>
    );
  }

  return (
    <PageShell className="profile-main-screen" scrollKey={view}>

        <Header onBack={onBack} notificationCount={notificationCount} onNotifications={onNotifications} />

        <main className="profile-main-content flex-1 min-h-0 scrollbar-hide px-5 pb-6">
          <section aria-labelledby="profile-display-name" className="pb-6 border-b border-gray-200">
            <div className="flex items-start gap-4">
              <div className="w-20 h-20 rounded-full overflow-hidden shrink-0 bg-gray-100 flex items-center justify-center">
                {avatarUrl ? <img src={avatarUrl} alt={t("รูปโปรไฟล์")} className="w-full h-full object-cover" /> : <UserRound aria-hidden="true" className="w-10 h-10 text-gray-500" />}
              </div>
              <div className="flex-1 min-w-0">
                <h2 id="profile-display-name" className="text-xl leading-snug font-bold text-gray-900 wrap-anywhere">
                  {user?.display_name || t("ผู้ใช้ Homemade")}
                </h2>
                <div className="flex items-start gap-1.5 mt-2 text-gray-600 text-sm leading-relaxed">
                  <Mail aria-hidden="true" className="w-4 h-4 mt-1 shrink-0" />
                  <span className="min-w-0 wrap-anywhere">{user?.email}</span>
                </div>
                <button type="button" onClick={() => setView("edit")} className="min-h-11 mt-4 px-4 rounded-full border border-[#B93E25] text-[#B93E25] text-sm font-semibold hover:bg-[#FDECE5] transition-colors">{t("แก้ไขโปรไฟล์")}</button>
              </div>
            </div>
            {photoError && user?.has_avatar && <button type="button" onClick={() => setPhotoReload(value => value + 1)} className="min-h-11 mt-3 text-left text-sm text-red-700 underline underline-offset-4">{t("โหลดรูปไม่สำเร็จ ลองอีกครั้ง")}</button>}
          </section>

          <div className="border-b border-gray-200">
            <MenuRow icon={<History className="w-5 h-5" />} label={t("Cooking History")} onClick={() => setView("history")} />
            {user?.is_admin && (
              <Link to="/admin" className="mb-3 flex min-h-12 items-center gap-3 rounded-xl border border-border-stroke-brands bg-white px-3 py-2.5 text-sm font-semibold leading-snug text-[#9F351F] transition-colors hover:bg-button-secondary active:bg-button-secondary">
                <ShieldCheck aria-hidden="true" className="size-5 shrink-0" />
                <span className="min-w-0 flex-1">{t("หน้าจัดการข้อมูลสำหรับผู้ดูแลระบบ")}</span>
                <ChevronRight aria-hidden="true" className="size-5 shrink-0" />
              </Link>
            )}
          </div>

          <section aria-labelledby="profile-settings-heading" className="mt-6">
            <h3 id="profile-settings-heading" className="text-sm font-semibold text-gray-600 mb-2">{t("การตั้งค่า")}</h3>
            <div className="divide-y divide-gray-200 border-b border-gray-200">
              <MenuRow icon={<Globe className="w-5 h-5" />} label={t("Language")} onClick={() => setView("language")} />
              <MenuRow icon={<SlidersHorizontal className="w-5 h-5" />} label={t("Preferences")} onClick={() => setView("preferences")} />
              <MenuRow icon={<Bell className="w-5 h-5" />} label={t("การตั้งค่าการแจ้งเตือน")} onClick={() => setView("notification-preferences")} />
              <MenuRow icon={<HelpCircle className="w-5 h-5" />} label={t("ช่วยเหลือ")} onClick={() => setView("helps")} />
            </div>
          </section>

          <button type="button" onClick={() => { setLogoutError(""); logoutDialog.current?.showModal(); }}
            className="w-full min-h-12 mt-6 py-3.5 rounded-full bg-red-600 text-white text-base font-bold shadow-md flex items-center justify-center gap-2 hover:bg-red-700 transition-colors disabled:opacity-60">
            <LogOut aria-hidden="true" className="w-5 h-5" />
            {t("ออกจากระบบ")}
          </button>
        </main>

        <BottomMenu activeTab={activeTab} setActiveTab={setActiveTab} />

        <dialog ref={logoutDialog} aria-labelledby="profile-logout-title"
          onCancel={event => { if (logoutRequest.current) event.preventDefault(); }}
          className="m-auto w-[calc(100%_-_2rem)] max-w-sm rounded-2xl bg-white p-5 text-gray-900 shadow-lg backdrop:bg-black/40">
          <h2 id="profile-logout-title" className="text-lg font-semibold">{t("ออกจากระบบหรือไม่?")}</h2>
          {logoutError && <p role="alert" className="mt-3 text-sm leading-relaxed text-red-700">{t(logoutError)}</p>}
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="button" autoFocus disabled={isLoggingOut} onClick={() => logoutDialog.current?.close()}
              className="min-h-12 flex-1 rounded-full border border-gray-400 px-4 font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-50">{t("ยกเลิก")}</button>
            <button type="button" disabled={isLoggingOut} onClick={handleLogout}
              className="min-h-12 flex-1 rounded-full bg-red-600 px-4 font-semibold text-white hover:bg-red-700 disabled:opacity-60">{t(isLoggingOut ? "กำลังออกจากระบบ..." : "ออกจากระบบ")}</button>
          </div>
        </dialog>

    </PageShell>
  );
}

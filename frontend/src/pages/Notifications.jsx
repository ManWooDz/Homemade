import PageShell from "../components/PageShell";
import { useEffect, useRef, useState } from "react";
import { Bell, ChevronDown, ChevronLeft, ChevronRight, ListFilter, RefreshCw } from "lucide-react";
import logo from "../assets/HomeMade_Logo.png";
import BottomMenu from "../components/bottomMenu";
import NotificationImage, { NotificationKindIcon } from "../components/NotificationImage";
import { useLocale } from "../context/LocaleContext";
import { expiryEventText, notificationDisplayKind, notificationTimestamp, reportOutcomeText } from "../utils/notificationPresentation";

const filterLabels = {
    all: "ทุกประเภท",
    expiry_near: "ใกล้หมดอายุ",
    expiry_today: "ถึงวันหมดอายุ",
    expiry_passed: "หมดอายุแล้ว",
    recipe_history_saved: "ประวัติการทำอาหาร",
    recipe_favorite_added: "Favorites",
    recipe_report_result: "ผลรายงานปัญหาสูตร",
};

export default function Notifications({ items, ingredients = [], count, tab, onTabChange, kindFilter = "all", onKindFilterChange, loading, pending, error,
    nextCursor, onLoadMore, onRetry, onReadAll, onOpen, onBack, activeTab, setActiveTab, getScroll, rememberScroll }) {
    const { t, locale } = useLocale();
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [reportResult, setReportResult] = useState(null);
    const reportDialog = useRef(null);
    const filterTrigger = useRef(null);
    const filtered = kindFilter !== "all";
    const scrollKey = filtered ? `${tab}:${kindFilter}` : tab;
    const closeFilters = () => {
        setFiltersOpen(false);
        filterTrigger.current?.focus({ preventScroll: true });
    };
    const selectFilter = kind => {
        onKindFilterChange?.(kind);
        closeFilters();
    };
    useEffect(() => {
        const remember = () => rememberScroll?.(scrollKey, window.scrollY);
        window.addEventListener("scroll", remember, { passive: true });
        return () => window.removeEventListener("scroll", remember);
    }, [scrollKey, rememberScroll]);
    useEffect(() => {
        if (reportResult && reportDialog.current && !reportDialog.current.open) reportDialog.current.showModal();
    }, [reportResult]);
    const titles = { recipe_history_saved: "สร้างสูตรและบันทึกในประวัติแล้ว", recipe_favorite_added: "บันทึกเป็นสูตรที่ชอบแล้ว" };
    const now = new Date();
    const visibleItems = filtered ? items.filter(item => notificationDisplayKind(item, now) === kindFilter) : items;
    const seekingMatches = filtered && visibleItems.length === 0 && Boolean(nextCursor);
    const showEmpty = !loading && !error && !seekingMatches && visibleItems.length === 0;
    return <PageShell className="notifications-screen" scrollKey={scrollKey} initialScroll={getScroll?.(scrollKey) ?? 0}>

            <header className="pt-8 px-5 pb-6 relative flex justify-center items-center">
                <button type="button" aria-label={t("กลับ")} onClick={onBack} className="page-header-back w-11 h-11 flex items-center justify-center rounded-full bg-[#B93E25] text-white shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B93E25]"><ChevronLeft /></button>
                <img src={logo} alt="HomeMade" className="h-18 object-contain" />
            </header>
            <div className="px-5">
                <div className="flex items-center justify-between gap-2 mb-5">
                    <h1 className="text-2xl font-bold text-gray-900">{t("แจ้งเตือน")}</h1>
                    <button type="button" onClick={onRetry} disabled={loading || pending} aria-label={t("รีเฟรชแจ้งเตือน")} className="w-11 h-11 rounded-full flex items-center justify-center text-gray-600 hover:bg-gray-100 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#B93E25]"><RefreshCw className="w-5 h-5" /></button>
                </div>
                <div className="flex rounded-full bg-gray-100 p-1 gap-1" role="group" aria-label={t("สถานะแจ้งเตือน")}>
                    {["unread", "read"].map(state => <button type="button" key={state} aria-pressed={tab === state} onClick={() => { setFiltersOpen(false); onTabChange(state); }} disabled={pending}
                        className={`min-h-11 flex-1 px-3 rounded-full text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B93E25] ${tab === state ? "bg-[#B93E25] text-white" : "text-gray-600 hover:bg-white"}`}>
                        {t(state === "unread" ? "ยังไม่อ่าน" : "อ่านแล้ว")}{state === "unread" && count != null && <span className="ml-2 tabular-nums">{count}</span>}
                    </button>)}
                </div>
                <div onKeyDown={event => { if (filtersOpen && event.key === "Escape") closeFilters(); }}>
                    <div className="min-h-14 flex items-center justify-between gap-2">
                        <button ref={filterTrigger} type="button" aria-expanded={filtersOpen} aria-controls="notification-kind-options"
                            aria-label={`${t("ประเภทการแจ้งเตือน")}: ${t(filterLabels[kindFilter])}`} disabled={pending} onClick={() => setFiltersOpen(open => !open)}
                            className={`min-h-11 flex items-center gap-2 rounded-lg px-1 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[#B93E25] ${filtered ? "text-[#9F351F]" : "text-gray-700"}`}>
                            {filtered ? <NotificationKindIcon kind={kindFilter} className="size-4 shrink-0" /> : <ListFilter aria-hidden="true" className="size-4" />}
                            {t(filterLabels[kindFilter])}<ChevronDown aria-hidden="true" className={`size-4 shrink-0 ${filtersOpen ? "rotate-180" : ""}`} />
                        </button>
                        {!filtered && tab === "unread" && count > 0 && <button type="button" onClick={onReadAll} disabled={pending || loading} className="min-h-11 text-sm font-semibold text-[#B93E25] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#B93E25]">{t(pending ? "กำลังบันทึก..." : "อ่านทั้งหมด")}</button>}
                    </div>
                    {filtersOpen && <div id="notification-kind-options" role="group" aria-label={t("ประเภทการแจ้งเตือน")} className="mb-2 grid grid-cols-2 gap-1 border-y border-gray-200 py-2">
                        {Object.entries(filterLabels).map(([kind, label]) => <button key={kind} type="button" aria-pressed={kindFilter === kind}
                            onClick={() => selectFilter(kind)} disabled={pending}
                            className={`min-h-11 flex items-center gap-2 rounded-lg px-2 py-1.5 text-start text-sm leading-snug focus-visible:outline-2 focus-visible:outline-[#B93E25] ${kindFilter === kind ? "bg-orange-50 font-semibold text-[#9F351F]" : "text-gray-700 hover:bg-gray-50"}`}>
                            {kind === "all" ? <ListFilter aria-hidden="true" className="size-4 shrink-0" /> : <NotificationKindIcon kind={kind} className="size-4 shrink-0" />}
                            {t(label)}
                        </button>)}
                    </div>}
                </div>
            </div>
            <div className="flex-1 px-5 pb-8" aria-busy={loading || pending}>
                {error && <div role="alert" className="mb-4 rounded-xl bg-red-50 p-4 text-sm text-red-800">{t(error)} <button type="button" onClick={onRetry} disabled={loading || pending} className="block min-h-11 font-semibold underline underline-offset-4">{t("ลองอีกครั้ง")}</button></div>}
                {!error && (loading || seekingMatches) && visibleItems.length === 0 && <p role="status" className="py-10 text-center text-gray-600">{t("กำลังโหลดแจ้งเตือน...")}</p>}
                {showEmpty && <div className="py-12 text-center">
                    <Bell className="w-9 h-9 mx-auto text-gray-400 mb-4" aria-hidden="true" />
                    <h2 className="font-semibold text-gray-900">{t(filtered ? "ไม่มีแจ้งเตือนประเภทนี้ในแท็บนี้" : tab === "unread" ? "ไม่มีแจ้งเตือนที่ยังไม่อ่าน" : "ยังไม่มีแจ้งเตือนที่อ่านแล้ว")}</h2>
                    {filtered ? <button type="button" onClick={() => selectFilter("all")} className="mt-1 min-h-11 text-sm font-semibold text-[#B93E25] underline underline-offset-4 focus-visible:outline-2">{t("ดูทุกประเภท")}</button>
                        : <p className="mt-2 text-sm text-gray-600 leading-relaxed">{t("เมื่อมีรายการใหม่ เราจะแสดงให้คุณที่นี่")}</p>}
                </div>}
                <ul className="divide-y divide-gray-200">
                    {visibleItems.map(item => {
                        const expiry = item.kind.startsWith("expiry_");
                        const isReport = item.kind === "recipe_report_result";
                        const expiryText = expiry && expiryEventText(item, t, locale, now);
                        const notified = notificationTimestamp(item.created_at, t, locale, now);
                        return <li key={item.id}><button type="button" id={`notification-${item.id}`} onClick={() => {
                            if (isReport) setReportResult(item);
                            if (!isReport || !item.read_at) onOpen(item);
                        }} disabled={pending || loading}
                            className="w-full scroll-mt-28 scroll-mb-28 text-left py-4 flex gap-3 rounded-xl hover:bg-orange-50 focus-visible:outline-2 focus-visible:outline-[#B93E25] disabled:opacity-60">
                            <NotificationImage kind={notificationDisplayKind(item, now)} image={expiry && ingredients.find(ingredient => ingredient.id === item.target_id)?.image} />
                            <span className="min-w-0 flex-1">
                                <span className="flex items-baseline gap-2"><strong className="min-w-0 break-words text-base font-semibold leading-snug text-gray-900">{item.payload.name}</strong>
                                    {!item.read_at && <span aria-label={t("ยังไม่อ่าน")} className="w-2 h-2 shrink-0 rounded-full bg-[#B93E25]" />}</span>
                                <span className={`block mt-0.5 text-sm leading-relaxed ${expiry ? "font-semibold text-gray-900" : "text-gray-800"}`}>
                                    {expiry ? expiryText.headline : isReport ? reportOutcomeText(item.payload.outcome, t) : t(titles[item.kind])}
                                </span>
                                {expiry && <span className="block text-xs leading-relaxed text-gray-700">{expiryText.detail}</span>}
                                {isReport && item.payload.message && <span className="mt-1 line-clamp-2 wrap-anywhere text-sm text-gray-700">{item.payload.message}</span>}
                                <time dateTime={item.created_at} title={notified.full} className="mt-2 flex items-start gap-1.5 text-xs leading-relaxed text-gray-600 tabular-nums">
                                    <Bell aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                                    <span>{notified.text}</span>
                                </time>
                            </span><ChevronRight className="w-4 h-4 text-gray-400 shrink-0 mt-2" aria-hidden="true" />
                        </button></li>;
                    })}
                </ul>
                {nextCursor && !seekingMatches && <button type="button" onClick={onLoadMore} disabled={loading || pending} className="w-full min-h-11 rounded-full border border-gray-300 text-sm font-semibold text-gray-700 my-4 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#B93E25]">{t(loading ? "กำลังโหลดแจ้งเตือน..." : "โหลดเพิ่มเติม")}</button>}
            </div>
            <dialog ref={reportDialog} aria-labelledby="report-result-heading" onClose={() => setReportResult(null)}
                className="m-auto max-h-[80dvh] w-[calc(100%-2rem)] max-w-sm rounded-2xl bg-white p-5 text-gray-900 shadow-xl backdrop:bg-gray-900/50">
                {reportResult && <>
                    <h2 id="report-result-heading" className="text-lg font-bold">{t("ผลรายงานปัญหาสูตร")}</h2>
                    <p className="mt-2 font-semibold wrap-anywhere">{reportResult.payload.name}</p>
                    <p className="mt-1">{reportOutcomeText(reportResult.payload.outcome, t)}</p>
                    {reportResult.payload.message && <p className="mt-2 whitespace-pre-wrap wrap-anywhere text-sm text-gray-700">{reportResult.payload.message}</p>}
                    <form method="dialog" className="mt-4 flex justify-end">
                        <button className="min-h-11 rounded-xl bg-[#B93E25] px-4 font-semibold text-white">{t("ปิด")}</button>
                    </form>
                </>}
            </dialog>
            <BottomMenu activeTab={activeTab} setActiveTab={setActiveTab} />

    </PageShell>;
}

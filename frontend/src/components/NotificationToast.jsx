import { Fragment, useEffect, useState } from "react";
import { Check, TriangleAlert, X } from "lucide-react";
import { useLocale } from "../context/LocaleContext";
import { expiryEventText, expirySummaryParts, notificationDisplayKind } from "../utils/notificationPresentation";
import NotificationImage from "./NotificationImage";

export default function NotificationToast({ notice, ingredients = [], onDismiss, onOpen }) {
    const { t, locale } = useLocale();
    const [hovered, setHovered] = useState(false);
    const [focused, setFocused] = useState(false);
    useEffect(() => {
        if (hovered || focused) return;
        const timeout = setTimeout(() => onDismiss(notice.id), 8000);
        return () => clearTimeout(timeout);
    }, [hovered, focused, notice.id, onDismiss]);
    const { message, items, error } = notice;
    const MessageIcon = error ? TriangleAlert : Check;
    const single = items?.length === 1 ? items[0] : null;
    const title = message || (single ? single.payload.name : t("ตรวจวันหมดอายุวัตถุดิบ"));
    const action = items && (single ? t("ดูวัตถุดิบ") : t("ดู {count} รายการ", { count: items.length }));
    const image = single && ingredients.find(ingredient => ingredient.id === single.target_id)?.image;
    const now = new Date();
    return <aside className="notification-toast fixed top-[max(100px,calc(env(safe-area-inset-top)+96px))] left-1/2 z-50 w-[calc(100%-1.5rem)] max-w-[398px] -translate-x-1/2 rounded-2xl bg-white px-3 py-2.5 shadow-[0_8px_28px_rgba(17,24,39,0.2)]"
        onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
        onFocus={() => setFocused(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
        <div className={`grid grid-cols-[auto_1fr_auto] gap-x-2 ${message ? "items-center" : "items-start"}`}>
            {message ? <span className={`inline-flex h-9 w-9 items-center justify-center rounded-full ${error ? "bg-red-100 text-red-800" : "bg-green-100 text-green-800"}`}>
                <MessageIcon size={20} aria-hidden="true" />
            </span> : <span className="mt-1 inline-flex"><NotificationImage compact image={image} kind={single && notificationDisplayKind(single, now)} /></span>}
            <div className={`min-w-0 ${message ? "" : "pt-1"}`} role={error ? "alert" : "status"} aria-live={error ? "assertive" : "polite"} aria-atomic="true">
                <p className={`text-base font-semibold leading-snug text-gray-900 ${message ? "wrap-anywhere" : "line-clamp-2 break-words"}`}>{title}</p>
                {items && <p className="mt-1 wrap-anywhere text-sm leading-snug text-gray-700">{single ? expiryEventText(single, t, locale, now).headline :
                    expirySummaryParts(items, t, now).map((part, index) => <Fragment key={part}>
                        {index > 0 && " · "}<span className="inline-block">{part}</span>
                    </Fragment>)}</p>}
            </div>
            <button type="button" aria-label={t("ปิดแจ้งเตือน")} onClick={() => onDismiss(notice.id)} className="-mr-1 flex h-11 w-11 items-center justify-center rounded-full text-gray-600 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-[#B93E25]"><X className="w-5 h-5" /></button>
            {action && <button type="button" onClick={onOpen} className="col-start-2 col-span-2 mt-2 min-h-11 justify-self-start rounded-full bg-[#FDECE5] px-3 text-sm font-semibold text-[#9F351F] hover:bg-orange-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B93E25]">{action}</button>}
        </div>
    </aside>;
}

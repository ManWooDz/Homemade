import { Fragment, useEffect, useState } from "react";
import { X } from "lucide-react";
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
    const single = notice.items.length === 1 ? notice.items[0] : null;
    const title = single ? single.payload.name : t("ตรวจวันหมดอายุวัตถุดิบ");
    const action = single ? t("ดูวัตถุดิบ") : t("ดู {count} รายการ", { count: notice.items.length });
    const image = single && ingredients.find(ingredient => ingredient.id === single.target_id)?.image;
    const now = new Date();
    return <aside className="notification-toast fixed top-[max(100px,calc(env(safe-area-inset-top)+96px))] left-1/2 -translate-x-1/2 w-[calc(100%-1.5rem)] max-w-[398px] z-50 rounded-2xl bg-white px-3 pt-2 pb-1 shadow-[0_8px_32px_rgba(17,24,39,0.18)]"
        onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
        onFocus={() => setFocused(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
        <div className="grid grid-cols-[auto_1fr_auto] items-start gap-x-2">
            <span className="mt-1 inline-flex"><NotificationImage compact image={image} kind={single && notificationDisplayKind(single, now)} /></span>
            <div className="min-w-0 pt-1" role="status" aria-live="polite" aria-atomic="true">
                <p className="line-clamp-2 break-words text-base font-semibold leading-snug text-gray-900">{title}</p>
                <p className="mt-0.5 break-words text-xs leading-snug text-gray-700">{single ? expiryEventText(single, t, locale, now).headline :
                    expirySummaryParts(notice.items, t, now).map((part, index) => <Fragment key={part}>
                        {index > 0 && " · "}<span className="inline-block">{part}</span>
                    </Fragment>)}</p>
            </div>
            <button type="button" aria-label={t("ปิดแจ้งเตือน")} onClick={() => onDismiss(notice.id)} className="-mr-1 flex h-11 w-11 items-center justify-center rounded-full text-gray-600 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-[#B93E25]"><X className="w-5 h-5" /></button>
            <button type="button" onClick={onOpen} className="col-start-2 col-span-2 min-h-11 justify-self-start rounded-sm text-sm font-semibold text-[#B93E25] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B93E25]">{action}</button>
        </div>
    </aside>;
}

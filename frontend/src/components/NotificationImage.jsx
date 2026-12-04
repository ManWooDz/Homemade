import { useState } from "react";
import { Bell, BookOpen, CalendarDays, ClipboardCheck, Heart, Hourglass, TriangleAlert } from "lucide-react";

const kinds = {
    expiry_near: { icon: Hourglass, tone: "bg-amber-50 text-amber-800" },
    expiry_today: { icon: CalendarDays, tone: "bg-orange-100 text-orange-800" },
    expiry_passed: { icon: TriangleAlert, tone: "bg-red-100 text-red-800" },
    recipe_history_saved: { icon: BookOpen, tone: "bg-slate-100 text-slate-700" },
    recipe_favorite_added: { icon: Heart, tone: "bg-rose-50 text-rose-800" },
    recipe_report_result: { icon: ClipboardCheck, tone: "bg-teal-50 text-teal-800" },
};
const generic = { icon: Bell, tone: "bg-gray-100 text-gray-700" };

export function NotificationKindIcon({ kind, className }) {
    const Icon = (kinds[kind] ?? generic).icon;
    return <Icon aria-hidden="true" className={className} />;
}

export default function NotificationImage({ image, kind, compact = false }) {
    const [failedImage, setFailedImage] = useState(null);
    const src = typeof image === "string" ? image.trim() : "";
    const hasPhoto = src && !/no-image-available/i.test(src) && src !== failedImage;
    const { tone } = kinds[kind] ?? generic;
    const size = compact ? "size-9" : "size-11";

    return <span aria-hidden="true" className={`relative inline-flex shrink-0 items-center justify-center rounded-xl ${size} ${tone}`}>
        {hasPhoto ? <>
            <img src={src} alt="" className="size-full rounded-xl bg-white object-cover"
                onError={() => setFailedImage(src)} />
            <span className={`absolute -bottom-0.5 -right-0.5 grid size-5 place-items-center rounded-full border-2 border-white ${tone}`}>
                <NotificationKindIcon kind={kind} className="size-3.5" />
            </span>
        </> : <NotificationKindIcon kind={kind} className={compact ? "size-5" : "size-6"} />}
    </span>;
}

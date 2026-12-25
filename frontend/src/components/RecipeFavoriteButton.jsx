import { Heart } from "lucide-react";
import { useLocale } from "../context/LocaleContext";

export default function RecipeFavoriteButton({ name, saved, pending, disabled = false, onToggle, className = "" }) {
    const { t } = useLocale();
    const toggle = event => {
        event.stopPropagation();
        if (pending || disabled) return;
        void onToggle();
    };
    return (
        <div className={className}>
            <button type="button" onClick={toggle} disabled={disabled}
                aria-disabled={pending || disabled} aria-busy={Boolean(pending)} aria-pressed={Boolean(saved)}
                aria-label={t("สูตรที่ชอบ · {name}", { name })}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-gray-200 bg-white text-[#99371F] shadow-sm hover:bg-orange-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B93E25] disabled:opacity-40">
                <Heart aria-hidden="true" className={`h-6 w-6 ${saved ? "fill-current" : ""}`} />
            </button>
            <span role="status" className="sr-only">{pending ? t("กำลังอัปเดตสูตรที่ชอบ…") : ""}</span>
        </div>
    );
}

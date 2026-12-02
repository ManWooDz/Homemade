import { useState } from "react";
import { Heart, LoaderCircle } from "lucide-react";
import { useLocale } from "../context/LocaleContext";

export default function RecipeFavoriteButton({ name, saved, pending, disabled = false, onToggle, className = "" }) {
    const { t } = useLocale();
    const [failed, setFailed] = useState(false);
    const toggle = async event => {
        event.stopPropagation();
        if (pending || disabled) return;
        setFailed(false);
        const success = await onToggle();
        if (success === false) setFailed(true);
    };
    return (
        <div className={className}>
            <button type="button" onClick={toggle} disabled={disabled}
                aria-disabled={pending || disabled} aria-busy={Boolean(pending)} aria-pressed={Boolean(saved)}
                aria-label={t("สูตรที่ชอบ · {name}", { name })}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-gray-200 bg-white text-[#99371F] shadow-sm hover:bg-orange-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B93E25] disabled:opacity-40">
                {pending
                    ? <LoaderCircle aria-hidden="true" className="h-5 w-5 animate-spin motion-reduce:animate-none" />
                    : <Heart aria-hidden="true" className={`h-6 w-6 ${saved ? "fill-current" : ""}`} />}
            </button>
            <span role="status" className="sr-only">{pending ? t("กำลังอัปเดตสูตรที่ชอบ…") : ""}</span>
            {failed && <p role="alert" className="absolute top-full right-0 z-10 mt-1 w-32 rounded-xl border border-red-200 bg-white p-2 text-sm leading-snug text-red-800 shadow-sm">
                {t("อัปเดตสูตรที่ชอบไม่สำเร็จ กดหัวใจเพื่อลองอีกครั้ง")}
            </p>}
        </div>
    );
}

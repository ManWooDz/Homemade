import { useId, useLayoutEffect, useRef, useState } from "react";
import { Check, CookingPot, Flame, LoaderCircle, Utensils } from "lucide-react";
import logo from "../assets/HomeMade_Logo.png";
import { PageBackButton } from "../components/BackButton";
import PageShell from "../components/PageShell";
import { useLocale } from "../context/LocaleContext";

const METHODS = {
    stir_fry: { label: "ผัด", icon: CookingPot },
    fry: { label: "ทอด", icon: CookingPot },
    boil: { label: "ต้ม", icon: CookingPot },
    steam: { label: "นึ่ง", icon: CookingPot },
    bake: { label: "อบ", icon: Flame },
    grill: { label: "ย่าง", icon: Flame },
    air_fry: { label: "ทอดไร้น้ำมัน", icon: Flame },
    mix: { label: "คลุก", icon: Utensils },
};

function MenuThumbnail({ image, icon }) {
    const [failed, setFailed] = useState(false);
    const FallbackIcon = icon;
    return <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#F6F0EA] text-[#814936] min-[380px]:size-19 min-[380px]:rounded-2xl">
        {image && !failed
            ? <img src={image} alt="" className="size-full object-cover" onError={() => setFailed(true)} />
            : <FallbackIcon className="size-6 min-[380px]:size-7" strokeWidth={1.75} />}
    </span>;
}

function MenuOptionCard({ option, checked, onSelect }) {
    const { t } = useLocale();
    const id = useId();
    const method = METHODS[option.method];
    const ingredients = option.main_ingredients.map(name => t(name)).join(" · ");
    const selectionStyle = checked ? "border-[#A7331D] bg-[#A7331D] text-white" : "border-[#8B8078] bg-white";

    return (
        <label className="relative block cursor-pointer has-disabled:cursor-default">
            <input type="radio" name="custom-dish" value={option.id} checked={checked}
                aria-labelledby={`${id}-title`} aria-describedby={`${id}-details`}
                onChange={() => onSelect(option.id)} className="peer sr-only" />
            <span className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 rounded-2xl border border-[#E5DED8] bg-white p-3
                peer-enabled:hover:border-[#C98D79] peer-enabled:hover:bg-[#FFFAF7]
                peer-checked:border-[#B93E25] peer-checked:bg-[#FDECE5]
                peer-checked:peer-enabled:hover:border-[#B93E25] peer-checked:peer-enabled:hover:bg-[#FDECE5]
                peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#87321E]
                motion-safe:transition-colors motion-safe:duration-150 min-[380px]:gap-3.5 min-[380px]:rounded-3xl min-[380px]:p-3.5">
                <MenuThumbnail key={option.image_url} image={option.image_url} icon={method?.icon ?? Utensils} />
                <span className="min-w-0 [overflow-wrap:anywhere]">
                    <span className="flex items-start gap-2">
                        <span id={`${id}-title`} className="min-w-0 flex-1 text-base font-bold leading-snug text-gray-900 min-[380px]:text-lg">
                            {option.name}
                        </span>
                        <span aria-hidden="true" className={`grid size-[22px] shrink-0 place-items-center rounded-full border ${selectionStyle}`}>
                            {checked && <Check className="size-3.5" strokeWidth={2.75} />}
                        </span>
                    </span>
                    <span id={`${id}-details`} className="mt-1 block text-xs leading-[1.45] text-[#5F4238]">
                        <span className="block">{option.description}</span>
                        <span className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                            {method && <span className="rounded-full bg-[#F5E7DC] px-2 py-0.5 font-semibold text-[#713928]">
                                {t(method.label)}
                            </span>}
                            <span className="min-w-0 flex-[1_1_8rem]">
                                {t("วัตถุดิบหลัก {names}", { names: ingredients })}
                            </span>
                        </span>
                    </span>
                </span>
            </span>
        </label>
    );
}

export default function CustomCookingOptions({
    options, loading, optionError, selected, generating, recipeError, onSelect, onStart, onBack, onRetry,
}) {
    const { t } = useLocale();
    const heading = useRef(null);
    const chosen = options.find(option => option.id === selected);
    const needsNewOptions = ["menu_selection_invalid", "menu_selection_expired", "menu_selection_completed"].includes(recipeError?.code);
    const needsFreshFridge = recipeError?.code === "fridge_selection_stale";
    const groupLabel = options.length === 1 ? t("พบ 1 เมนูที่เข้ากับชุดนี้")
        : options.length === 2 ? t("พบ 2 เมนูที่เข้ากับชุดนี้ เลือกได้ 1 เมนู")
            : t("แนะนำ 3 เมนูจากวัตถุดิบของคุณ เลือกได้ 1 เมนู");
    useLayoutEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);

    return (
        <PageShell className="custom-cooking-options" scrollKey="custom-cooking-options">
            <header className="px-6 pt-8 pb-4 min-[380px]:pb-5">
                <PageBackButton onClick={onBack} disabled={generating} label={t("กลับไปแก้วัตถุดิบ")} />
                <img src={logo} alt="HomeMade" className="mx-auto h-14 object-contain min-[380px]:h-18" />
                <h1 ref={heading} tabIndex={-1} className="mt-3 text-center text-xl font-bold text-gray-900 outline-none min-[380px]:mt-4">
                    {t("เลือกเมนูที่จะทำ")}
                </h1>
            </header>

            <main className="flex-1 px-4 pb-6 min-[380px]:px-6" aria-busy={loading}>
                {loading && <div role="status" className="flex items-center gap-3 rounded-2xl bg-[#FBF5F0] p-4 text-sm text-[#652A1E]">
                    <LoaderCircle aria-hidden="true" className="size-5 shrink-0 motion-safe:animate-spin" />
                    {t("กำลังหาเมนูจากวัตถุดิบของคุณ…")}
                </div>}
                {!loading && (optionError || options.length === 0) && (
                    <div className="rounded-2xl border border-[#E8DDD5] bg-[#FBF8F5] p-4">
                        <p role={optionError ? "alert" : "status"} className="text-sm leading-relaxed text-gray-800">
                            {optionError || t("ยังหาเมนูที่เหมาะกับชุดนี้ไม่ได้ ลองเปลี่ยนวัตถุดิบหรือความต้องการ")}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-x-4">
                            {optionError && onRetry && <button type="button" className="min-h-11 text-sm font-semibold text-[#A7331D] underline underline-offset-4" onClick={onRetry}>
                                {t("ลองขอตัวเลือกอีกครั้ง")}
                            </button>}
                            <button type="button" className="min-h-11 text-sm font-semibold text-[#A7331D] underline underline-offset-4" onClick={onBack}>
                                {t("กลับไปแก้วัตถุดิบ")}
                            </button>
                        </div>
                    </div>
                )}
                {options.length > 0 && <fieldset disabled={generating} className="min-w-0">
                    <legend className="mb-3 px-0 text-xs leading-relaxed text-gray-700">
                        {groupLabel}
                    </legend>
                    <div className="space-y-3">
                        {options.map(option => (
                            <MenuOptionCard key={option.id} option={option} checked={option.id === selected} onSelect={onSelect} />
                        ))}
                    </div>
                </fieldset>}
            </main>

            {options.length > 0 && <footer className="sticky bottom-0 z-30 border-t border-[#E8DDD5] bg-white px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] min-[380px]:px-6">
                {recipeError ? <p role="alert" className="mb-2 text-center text-xs leading-relaxed text-[#982E1F]">{recipeError.message}</p>
                    : !chosen && <p className="mb-2 text-center text-xs text-gray-700">{t("เลือกเมนูก่อนเริ่มทำอาหาร")}</p>}
                <button type="button" onClick={needsNewOptions ? onRetry : needsFreshFridge ? onBack : onStart}
                    disabled={generating || (!chosen && !needsNewOptions && !needsFreshFridge)} aria-busy={generating}
                    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#B93E25] px-4 py-2.5 text-base font-semibold text-white transition-colors hover:bg-[#9D341F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B93E25] disabled:cursor-default disabled:bg-stone-200 disabled:text-stone-600">
                    {generating && <LoaderCircle aria-hidden="true" className="size-5 motion-safe:animate-spin" />}
                    {t(generating ? "กำลังสร้างสูตรที่เลือก…" : needsNewOptions ? "ขอตัวเลือกใหม่" : needsFreshFridge ? "กลับไปแก้วัตถุดิบ" : recipeError ? "ลองสร้างสูตรอีกครั้ง" : "เริ่มทำอาหาร")}
                </button>
                {generating && <span className="sr-only" role="status">{t("กำลังสร้างสูตรที่เลือก…")}</span>}
            </footer>}
        </PageShell>
    );
}

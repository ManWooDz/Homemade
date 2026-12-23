import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useLocale } from "../context/LocaleContext";
import { manualNutrients, manualNutritionCopy } from "../utils/manualNutrition";

const fieldClass = "mt-1 w-full min-w-0 min-h-11 rounded-xl border border-gray-300 bg-white px-3 py-2 text-base text-gray-900 focus:outline-2 focus:outline-[#B93E25]";
const textButtonClass = "min-h-11 text-sm font-semibold text-[#9F351F] underline underline-offset-4";

export default function ManualNutritionFields({
    draft,
    onChange,
    savedLabel,
    removing,
    onRemoveChange,
    productChanged,
    confirmed,
    onConfirmChange,
    error,
    disabled,
    alwaysOpen = false,
}) {
    const { locale } = useLocale();
    const copy = manualNutritionCopy[locale];
    const id = useId();
    const [open, setOpen] = useState(false);
    const expanded = alwaysOpen || open;
    const pending = savedLabel?.active === false;

    return (
        <section className="rounded-2xl border border-gray-200 p-4">
            {alwaysOpen ? <p className="text-sm text-gray-600">{copy.optional}</p> :
            <button type="button" aria-expanded={open} aria-controls={id} disabled={disabled}
                onClick={() => setOpen(!open)}
                className="flex min-h-11 w-full items-center justify-between gap-3 text-start font-semibold text-gray-900 focus-visible:outline-2 focus-visible:outline-[#B93E25] disabled:opacity-60">
                <span>{savedLabel ? copy.editTitle : copy.title}
                    {!savedLabel && <span className="block text-xs font-normal text-gray-600">{copy.optional}</span>}
                </span>
                <ChevronDown aria-hidden="true" className={`h-5 w-5 shrink-0 ${open ? "rotate-180" : ""}`} />
            </button>}
            {(pending || productChanged) && !removing && !confirmed && <p className="mt-1 text-sm text-amber-900">
                {productChanged ? copy.productChange : copy.pending}
            </p>}
            {removing && <p role="status" className="mt-1 text-sm text-gray-700">{copy.removing}</p>}
            <div id={id} hidden={!expanded}>
                {expanded && <fieldset disabled={disabled} className="mt-3 space-y-3 disabled:opacity-60">
                    {removing ? (
                        <button type="button" className={textButtonClass} onClick={() => onRemoveChange(false)}>{copy.undo}</button>
                    ) : <>
                        <p className="text-sm leading-relaxed text-gray-700">{copy.instructions}</p>
                        <div>
                            <label htmlFor={`${id}-basis`} className="block text-sm font-semibold text-gray-700">{copy.basis}</label>
                            <select id={`${id}-basis`} className={fieldClass} value={draft.kind} onChange={event => onChange("kind", event.target.value)}>
                                {["100g", "100ml", "serving"].map(kind => <option key={kind} value={kind}>{copy[kind]}</option>)}
                            </select>
                        </div>
                        {draft.kind === "serving" && <div className="grid grid-cols-[3fr_2fr] items-end gap-2">
                            <label className="min-w-0 text-sm font-semibold text-gray-700">{copy.servingSize}
                                <input className={fieldClass} type="text" inputMode="decimal" value={draft.servingQuantity}
                                    aria-invalid={error === "servingRange"} onChange={event => onChange("servingQuantity", event.target.value)} />
                            </label>
                            <div className="min-w-0">
                                <label htmlFor={`${id}-unit`} className="block text-sm font-semibold text-gray-700">{copy.servingUnit}</label>
                                <select id={`${id}-unit`} className={fieldClass} value={draft.servingUnit} onChange={event => onChange("servingUnit", event.target.value)}>
                                    <option value="g">{copy.g}</option>
                                    <option value="ml">{copy.ml}</option>
                                </select>
                            </div>
                        </div>}
                        <div className="grid grid-cols-2 items-end gap-3">
                            {manualNutrients.map(key => <label key={key} className="min-w-0 text-sm font-semibold text-gray-700">
                                {copy[key]}
                                <input className={fieldClass} type="text" inputMode="decimal" value={draft[key]}
                                    onChange={event => onChange(key, event.target.value)} />
                            </label>)}
                        </div>
                        <p className="text-pretty text-sm leading-relaxed text-gray-700">{copy.partial}</p>
                        {(pending || productChanged) && <label className="flex min-h-11 items-center gap-2 text-sm text-gray-800">
                            <input type="checkbox" className="size-4 shrink-0 accent-[#B93E25]"
                                checked={confirmed} onChange={event => onConfirmChange(event.target.checked)} />
                            {productChanged ? copy.confirmProductChange : copy.confirm}
                        </label>}
                        {savedLabel && <button type="button" className={textButtonClass} onClick={() => onRemoveChange(true)}>{copy.remove}</button>}
                    </>}
                </fieldset>}
            </div>
            {error && <p role="alert" className="mt-3 text-sm text-red-700">{copy[error]}</p>}
        </section>
    );
}

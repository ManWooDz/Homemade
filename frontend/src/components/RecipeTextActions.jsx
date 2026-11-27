import { useEffect, useId, useRef, useState } from "react";
import { Copy, Share2 } from "lucide-react";
import { useLocale } from "../context/LocaleContext";
import { formatRecipeText, performRecipeTextAction, recipeTextLabels } from "../utils/recipeText";

const buttonClass = "inline-flex min-h-11 items-center gap-2 rounded-full border border-orange-200 px-4 py-2 text-sm font-medium text-orange-900 transition hover:bg-orange-50 focus-visible:outline-2 focus-visible:outline-orange-600";

export default function RecipeTextActions({ recipe }) {
    const { locale } = useLocale();
    const labels = recipeTextLabels(locale);
    const [copied, setCopied] = useState(false);
    const [fallback, setFallback] = useState(null);
    const fieldRef = useRef(null);
    const pendingRef = useRef(false);
    const fieldId = useId();

    useEffect(() => {
        fieldRef.current?.focus();
        fieldRef.current?.select();
    }, [fallback]);

    async function run(action, button) {
        if (pendingRef.current) return;
        pendingRef.current = true;
        setCopied(false);
        const text = formatRecipeText(recipe, locale);
        const result = await performRecipeTextAction(action, text);
        pendingRef.current = false;
        if (result === "manual") setFallback({ text, button });
        if (result === "copied") {
            setFallback(null);
            setCopied(true);
        }
    }

    function closeFallback() {
        fallback.button.focus();
        setFallback(null);
    }

    return (
        <div className="mb-3">
            <div className="flex flex-wrap gap-2">
                <button type="button" onClick={event => run("copy", event.currentTarget)} className={buttonClass}>
                    <Copy aria-hidden="true" className="h-4 w-4" />{labels.copy}
                </button>
                <button type="button" onClick={event => run("share", event.currentTarget)} className={buttonClass}>
                    <Share2 aria-hidden="true" className="h-4 w-4" />{labels.share}
                </button>
            </div>
            <p role="status" className="text-sm text-green-800">{copied ? labels.copied : ""}</p>
            {fallback && (
                <div className="mt-3 space-y-2 rounded-2xl border border-gray-200 bg-gray-50 p-3">
                    <label htmlFor={fieldId} className="block text-sm font-medium text-gray-800">{labels.manual}</label>
                    <textarea id={fieldId} ref={fieldRef} readOnly rows={7} value={fallback.text}
                        className="block w-full rounded-xl border border-gray-300 bg-white p-3 text-sm text-gray-900 focus:outline-2 focus:outline-orange-600" />
                    <button type="button" onClick={closeFallback} className={buttonClass}>{labels.close}</button>
                </div>
            )}
        </div>
    );
}

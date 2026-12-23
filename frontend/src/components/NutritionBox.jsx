import { useLocale } from "../context/LocaleContext";
import { manualNutrients, manualNutritionCopy } from "../utils/manualNutrition";

export default function NutritionBox({ nutrition, manual = false, catalog = false }) {
    const { t, locale } = useLocale();
    if (!nutrition) return null;

    const copy = manualNutritionCopy[locale];
    const rows = manual ? manualNutrients.map(key => [copy[key], nutrition[key], ""]) : [
        [t("แคลอรี่"), nutrition.calories, "kcal"],
        [t("โปรตีน"), nutrition.protein_g, "g"],
        [t("คาร์โบไฮเดรต"), nutrition.carbs_g, "g"],
        [t("ไขมัน"), nutrition.fat_g, "g"],
    ];
    const basis = nutrition.basis;
    const basisLabel = catalog ? copy[basis] : manual && (basis.kind === "serving"
        ? copy.servingBasis(basis.quantity, copy[basis.unit])
        : copy[basis.kind]);

    return (
        <div className={catalog ? undefined : "rounded-2xl border border-gray-200 bg-gray-50 p-4"}>
            {!catalog && <h3 className="mb-2 text-sm font-bold text-gray-700">{manual ? copy.source : t("โภชนาการต่อ 100 ก./มล. (จาก Open Food Facts)")}</h3>}
            {basisLabel && <p className="mb-2 text-sm font-medium text-gray-700">{basisLabel}</p>}
            {catalog && nutrition.source && <p className="mb-2 wrap-anywhere text-sm text-gray-700">{[nutrition.source, nutrition.source_ref].filter(Boolean).join(" · ")}</p>}
            <dl className="flex flex-col gap-1">
                {rows.map(([label, value, unit]) => (
                    <div
                        key={label}
                        className="flex justify-between gap-3 text-sm text-gray-600"
                    >
                        <dt>{label}</dt>
                        <dd className="shrink-0 text-right font-medium text-gray-800">
                            {value == null ? (manual || catalog ? copy.missing : "—") : (unit ? `${value} ${unit}` : value)}
                        </dd>
                    </div>
                ))}
            </dl>
            {manual && nutrition.active === false && <p className="mt-2 text-sm text-amber-900">{copy.pending}</p>}
            {manual && rows.some(([, value]) => value == null) && <p className="mt-2 text-sm text-gray-700">{copy.partial}</p>}
        </div>
    );
}

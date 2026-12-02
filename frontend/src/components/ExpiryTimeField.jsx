import { useLocale } from "../context/LocaleContext";

const minutes = Array.from({ length: 60 }, (_, index) => String(index).padStart(2, "0"));
const hours = minutes.slice(0, 24);

export default function ExpiryTimeField({ value, onChange, inputClass }) {
    const { t } = useLocale();
    const [hour = "", minute = ""] = value.split(":");
    return <fieldset className="min-w-0">
        <legend className="text-sm font-semibold text-gray-700">{t("เวลาหมดอายุ (ไม่บังคับ)")}</legend>
        <p className="text-xs text-gray-600">{t("เวลาไทย · 24 ชั่วโมง")}</p>
        <div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-x-2 gap-y-1">
            <label htmlFor="ingredient-expiry-hour" className="text-sm text-gray-700">{t("ชั่วโมง")}</label>
            <label htmlFor="ingredient-expiry-minute" className="col-start-3 text-sm text-gray-700">{t("นาที")}</label>
            <select id="ingredient-expiry-hour" value={hour} className={`tabular-nums ${inputClass}`}
                onChange={event => onChange(`${event.target.value}:${minute}`)}>
                <option value="" disabled>—</option>
                {hours.map(h => <option key={h} value={h}>{h}</option>)}
            </select>
            <span aria-hidden="true" className="self-center text-gray-600">:</span>
            <select id="ingredient-expiry-minute" value={minute} className={`tabular-nums ${inputClass}`}
                onChange={event => onChange(`${hour}:${event.target.value}`)}>
                <option value="" disabled>—</option>
                {minutes.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
        </div>
        {value && <button type="button" onClick={() => onChange("")}
            className="min-h-11 text-sm text-gray-700 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-[#B93E25]">
            {t("ล้างเวลาหมดอายุ")}
        </button>}
    </fieldset>;
}

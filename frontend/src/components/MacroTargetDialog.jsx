import { useId, useRef, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { useLocale } from "../context/LocaleContext";
import { NUTRITION_TARGET_FIELDS, nutritionTargetBoundsLabel, parseNutritionTargetBounds } from "../utils/cookingPreferences";

const modes = [["", "ไม่ตั้งเป้า"], ["max", "ไม่เกิน"], ["min", "อย่างน้อย"], ["range", "ระหว่าง"]];
const bounds = [["min", "ค่าต่ำสุด ({unit})"], ["max", "ค่าสูงสุด ({unit})"]];
const emptyDraft = { mode: "", min: "", max: "" };

export default function MacroTargetDialog({ targets, onApply }) {
  const { t, locale } = useLocale();
  const id = useId();
  const dialog = useRef(null);
  const trigger = useRef(null);
  const [draft, setDraft] = useState({});
  const [invalid, setInvalid] = useState(null);
  const format = new Intl.NumberFormat(locale);
  const configured = NUTRITION_TARGET_FIELDS.filter(([key]) => targets[key]);

  function open() {
    setDraft(Object.fromEntries(configured.map(([key]) => {
      const { min, max } = targets[key];
      return [key, { mode: min == null ? "max" : max == null ? "min" : "range",
        min: String(min ?? ""), max: String(max ?? "") }];
    })));
    setInvalid(null);
    dialog.current.showModal();
  }

  function change(key, field, value) {
    setDraft(current => ({ ...current, [key]: { ...(current[key] ?? emptyDraft), [field]: value } }));
    setInvalid(null);
  }

  function apply(event) {
    event.preventDefault();
    const values = {};
    for (const [key] of NUTRITION_TARGET_FIELDS) {
      const { mode, min, max } = draft[key] ?? emptyDraft;
      const value = parseNutritionTargetBounds(mode, min, max);
      if (value === undefined) {
        const bound = mode !== "max" && parseNutritionTargetBounds("min", min, "") === undefined ? "min" : "max";
        const invalidName = `${key}-${bound}`;
        setInvalid(invalidName);
        event.currentTarget.elements.namedItem(invalidName)?.focus();
        return;
      }
      if (value != null) values[key] = value;
    }
    onApply(values);
    dialog.current.close();
  }

  return <div>
    <button ref={trigger} type="button" onClick={open} aria-haspopup="dialog"
      className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#ccafa2] px-3.5 text-sm font-semibold text-[#8a3724] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B93E25]">
      <SlidersHorizontal className="size-4" aria-hidden="true" />
      {t("ตั้งเป้าสารอาหาร")}
    </button>
    {configured.length > 0 && <div className="mt-2 text-sm text-gray-700">
      <p className="font-medium">{t("เป้าต่อเสิร์ฟ")}</p>
      <ul className="wrap-anywhere">{configured.map(([key, label, unit]) => (
        <li key={key}>{`${t(label)} · ${nutritionTargetBoundsLabel(targets[key], value => `${format.format(value)} ${t(unit)}`, t)}`}</li>
      ))}</ul>
    </div>}
    <dialog ref={dialog} onClose={() => trigger.current?.focus()} aria-labelledby={`${id}-title`}
      className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-sm max-h-[85dvh] rounded-2xl border border-gray-200 bg-white px-5 py-5 text-gray-900 shadow-lg backdrop:bg-black/40">
      <form onSubmit={apply} noValidate>
        <h2 id={`${id}-title`} className="text-xl font-semibold">{t("ตั้งเป้าสารอาหาร")}</h2>
        <p className="mt-1 text-sm text-gray-600">{t("เลือกเป้าพลังงานหรือโปรตีนต่อเสิร์ฟ")}</p>
        <div className="mt-4 space-y-4">
          {NUTRITION_TARGET_FIELDS.map(([key, label, unit]) => {
            const row = draft[key] ?? emptyDraft;
            return <fieldset key={key} className="min-w-0">
              <legend className="mb-1.5 text-sm font-semibold">{t(label)} <span className="font-normal text-gray-600">({t(unit)})</span></legend>
              <select id={`${id}-${key}`} aria-label={t("เงื่อนไขสำหรับ{nutrient}", { nutrient: t(label) })}
                value={row.mode} onChange={event => change(key, "mode", event.target.value)}
                className="h-11 w-full rounded-lg border border-gray-400 bg-white px-2.5 text-base focus-visible:outline-2 focus-visible:outline-[#B93E25]">
                {modes.map(([value, text]) => <option key={value} value={value}>{t(text)}</option>)}
              </select>
              {row.mode && <div className={`mt-2 grid gap-2 ${row.mode === "range" ? "grid-cols-2" : ""}`}>
                {bounds.filter(([bound]) => row.mode === "range" || row.mode === bound).map(([bound, text]) => {
                  const name = `${key}-${bound}`;
                  const isInvalid = invalid === name;
                  return <label key={bound} htmlFor={`${id}-${name}`} className="block min-w-0 text-sm text-gray-700">
                    {t(text, { unit: t(unit) })}
                    <input id={`${id}-${name}`} name={name} type="text" inputMode="numeric" value={row[bound]}
                      aria-invalid={isInvalid} aria-describedby={isInvalid ? `${id}-error` : undefined}
                      onChange={event => change(key, bound, event.target.value)}
                      className="mt-1 h-11 w-full rounded-lg border border-gray-400 px-2.5 text-base tabular-nums focus-visible:outline-2 focus-visible:outline-[#B93E25] aria-invalid:border-red-700" />
                  </label>;
                })}
              </div>}
              {invalid?.startsWith(`${key}-`) && <p id={`${id}-error`} role="alert" className="mt-1.5 text-sm text-red-700">
                {t("กรอกจำนวนเต็มตั้งแต่ 0 ขึ้นไป และให้ค่าต่ำสุดไม่เกินค่าสูงสุด")}
              </p>}
            </fieldset>;
          })}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={() => dialog.current.close()} className="min-h-11 rounded-lg px-3 text-sm font-semibold text-gray-700">{t("ยกเลิก")}</button>
          <button type="submit" className="min-h-11 rounded-lg bg-[#B93E25] px-4 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B93E25]">{t("ใช้เป้าหมาย")}</button>
        </div>
      </form>
    </dialog>
  </div>;
}

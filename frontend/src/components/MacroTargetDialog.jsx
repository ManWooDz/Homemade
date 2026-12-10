import { useId, useRef, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { useLocale } from "../context/LocaleContext";
import { NUTRITION_TARGET_FIELDS, nutritionTargetBoundsLabel, parseNutritionTargetBounds } from "../utils/cookingPreferences";

const modes = [["max", "ไม่เกิน"], ["min", "อย่างน้อย"], ["range", "ระหว่าง"]];
const bounds = [["min", "ค่าต่ำสุด ({unit})"], ["max", "ค่าสูงสุด ({unit})"]];
const initialRow = key => ({ mode: key === "calories" ? "max" : "min", min: "", max: "" });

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

  function changeMode(key, mode) {
    setDraft(current => {
      const row = current[key] ?? initialRow(key);
      const next = { ...row, mode };
      if (mode !== "range") {
        next[mode] = row.mode === "range" ? row[mode] : row[row.mode];
        next[mode === "min" ? "max" : "min"] = "";
      }
      return { ...current, [key]: next };
    });
    setInvalid(current => current?.name.startsWith(`${key}-`) ? null : current);
  }

  function changeBound(key, bound, value) {
    const name = `${key}-${bound}`;
    const digits = value.replace(/[๐-๙]/g, digit => String(digit.charCodeAt(0) - 0x0E50));
    if (!/^\d*$/.test(digits)) {
      setInvalid({ name, message: "กรอกได้เฉพาะตัวเลขจำนวนเต็ม" });
      return;
    }
    setDraft(current => ({ ...current, [key]: { ...(current[key] ?? initialRow(key)), [bound]: digits } }));
    setInvalid(current => current?.name.startsWith(`${key}-`) ? null : current);
  }

  function apply(event) {
    event.preventDefault();
    const values = {};
    for (const [key] of NUTRITION_TARGET_FIELDS) {
      const { mode, min, max } = draft[key] ?? initialRow(key);
      const value = parseNutritionTargetBounds(mode, min, max);
      if (value === undefined) {
        const bound = mode !== "max" && (!min || parseNutritionTargetBounds("min", min, "") === undefined) ? "min" : "max";
        const invalidName = `${key}-${bound}`;
        setInvalid({ name: invalidName, message: "กรอกจำนวนเต็มตั้งแต่ 0 ขึ้นไป และให้ค่าต่ำสุดไม่เกินค่าสูงสุด" });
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
    <dialog ref={dialog} onClose={() => trigger.current?.focus()} aria-labelledby={`${id}-title`} aria-describedby={`${id}-hint`}
      className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-sm max-h-[90dvh] rounded-2xl border border-gray-200 bg-white p-4 min-[360px]:p-5 text-gray-900 shadow-lg backdrop:bg-black/40">
      <form onSubmit={apply} noValidate>
        <h2 id={`${id}-title`} className="text-xl font-semibold">{t("ตั้งเป้าสารอาหาร")}</h2>
        <p id={`${id}-hint`} className="mt-1 text-sm text-gray-600">{t("เป้าต่อเสิร์ฟ เว้นช่องที่ไม่ตั้งเป้า")}</p>
        <div className="mt-4 space-y-3">
          {NUTRITION_TARGET_FIELDS.map(([key, label, unit]) => {
            const row = draft[key] ?? initialRow(key);
            const isRange = row.mode === "range";
            return <fieldset key={key} className="min-w-0">
              <legend className="mb-1.5 font-semibold">{t(label)}</legend>
              <div className="grid grid-cols-2 items-start gap-2">
                <select id={`${id}-${key}`} aria-label={t("เงื่อนไขสำหรับ{nutrient}", { nutrient: t(label) })}
                  value={row.mode} onChange={event => changeMode(key, event.target.value)}
                  className={`h-11 min-w-0 w-full rounded-lg border border-gray-400 bg-white px-2.5 text-base focus-visible:outline-2 focus-visible:outline-[#B93E25] ${isRange ? "col-span-2" : ""}`}>
                  {modes.map(([value, text]) => <option key={value} value={value}>{t(text)}</option>)}
                </select>
                {bounds.filter(([bound]) => isRange || row.mode === bound).map(([bound, text]) => {
                  const name = `${key}-${bound}`;
                  const isInvalid = invalid?.name === name;
                  return <label key={bound} htmlFor={`${id}-${name}`} className="block min-w-0 text-sm text-gray-700">
                    <span className={isRange ? "mb-1 block" : "sr-only"}>{t(text, { unit: t(unit) })}</span>
                    <span className="relative block">
                      <input id={`${id}-${name}`} name={name} type="text" inputMode="numeric" value={row[bound]}
                        autoComplete="off" aria-invalid={isInvalid} aria-describedby={isInvalid ? `${id}-${key}-error` : undefined}
                        onChange={event => changeBound(key, bound, event.target.value)}
                        className={`h-11 w-full rounded-lg border border-gray-400 pl-2.5 text-base tabular-nums focus-visible:outline-2 focus-visible:outline-[#B93E25] aria-invalid:border-red-700 ${isRange ? "pr-2.5" : "pr-12"}`} />
                      {!isRange && <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-sm text-gray-600">{t(unit)}</span>}
                    </span>
                  </label>;
                })}
              </div>
              {invalid?.name.startsWith(`${key}-`) && <p id={`${id}-${key}-error`} role="alert" className="mt-1.5 text-sm text-red-700">
                {t(invalid.message)}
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

import { useLocale } from "../context/LocaleContext";
import { Flame } from "lucide-react";
import { stripRecipeStepNumber } from "../utils/recipeText";
import { getCookingTechniqueClip } from "../utils/cookingTechniqueClip";
import CookingClipPilot from "./CookingClipPilot";

const catalogStepHeadings = new Set(["วิธีผสมแป้ง", "วิธีปั้น", "การจัดลงลังถึงนึ่ง", "วิธีนึ่ง", "วิธีรับประทาน"]);

export default function RecipeInstructions({ instructions, compact = false, showStepClips = false, catalog = false }) {
  const { t } = useLocale();
  if (!Array.isArray(instructions) || instructions.length === 0) return null;
  const steps = [];
  for (const raw of instructions) {
    const headingOnly = catalog && catalogStepHeadings.has(stripRecipeStepNumber(raw).trim());
    const text = stripRecipeStepNumber(catalog ? t(raw) : raw);
    if (!headingOnly && steps.at(-1)?.headingOnly) {
      const previous = steps.at(-1);
      previous.text = `${previous.text}\n${text}`;
      previous.headingOnly = false;
    } else {
      steps.push({ raw, text, headingOnly });
    }
  }
  return (
    <section className="recipe-instructions mb-6" aria-label={t("วิธีทำ")}>
      <h3 className="text-xl font-medium mb-4 flex items-center gap-2">{!compact && <Flame className="w-5 h-5 text-[#EF5A3A]" />}{t("วิธีทำ")}</h3>
      <ol className="recipe-steps flex flex-col gap-4">
        {steps.map(({ raw, text: cleaned }, index) => {
          const [title, ...lines] = cleaned.split("\n");
          const clip = showStepClips ? getCookingTechniqueClip(raw) : null;
          return (
            <li key={index} className="flex gap-4">
              <span className="recipe-step-number w-8 h-8 rounded-full bg-orange-100 text-[#EF5A3A] font-bold flex items-center justify-center shrink-0" aria-hidden="true">{index + 1}</span>
              <div className="min-w-0 flex-1 text-gray-700 leading-relaxed">
                {compact && lines.length > 0 ? <><h4 className="font-semibold">{title}</h4><p>{lines.join("\n")}</p></> : <p>{cleaned}</p>}
                {clip && <CookingClipPilot key={cleaned} clip={clip} />}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

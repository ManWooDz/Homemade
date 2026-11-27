import { useId, useState } from "react";
import { Play } from "lucide-react";
import { useLocale } from "../context/LocaleContext";

const clipDirectory = `${import.meta.env?.BASE_URL ?? "/"}cooking-clip/`;
const clipLabels = {
  "beat-egg": { th: "ตีไข่", en: "Beat eggs" },
  "toss-vegetables": { th: "คลุกผักในชาม", en: "Toss vegetables" },
  "cut-vegetables": { th: "หั่นผักเป็นชิ้น", en: "Cut vegetables" },
  "stir-turn-vegetables": { th: "ใช้ตะหลิวกลับผักในกระทะ", en: "Turn vegetables in the pan" },
  "pork-tofu-pilot": { th: "วิธีตักหมูสับที่สุกแล้วขึ้นพัก", en: "How to scoop out cooked minced pork" },
};

export default function CookingClipPilot({ clip }) {
  const { locale } = useLocale();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const english = locale === "en";
  const title = clipLabels[clip][english ? "en" : "th"];
  const clipUrl = `${clipDirectory}${clip}`;
  const buttonLabel = open
    ? (english ? "Hide demonstration" : "ซ่อนคลิปสาธิต")
    : (english ? "Watch demonstration" : "ดูคลิปสาธิต");

  if (clip === "pork-tofu-pilot" && import.meta.env?.VITE_COOKING_CLIP_PILOT === "false") return null;

  return (
    <div className="mt-1">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`${buttonLabel} — ${title}`}
        onClick={() => { setOpen(!open); setFailed(false); }}
        className="inline-flex min-h-11 items-center gap-2 rounded-lg px-1.5 text-start text-sm font-semibold text-[#8a3724] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B93E25]"
      >
        <Play aria-hidden="true" className="size-4 shrink-0" />
        {buttonLabel}
      </button>
      <div id={panelId} hidden={!open}>
        {open && (
          <>
            {failed ? (
              <p role="status" className="py-2 text-sm text-[#7e3725]">
                {english ? "The clip couldn't load. Close it and try again." : "เปิดคลิปไม่สำเร็จ ลองปิดแล้วเปิดใหม่"}
              </p>
            ) : (
              <video key={locale} src={`${clipUrl}.mp4`} controls loop playsInline preload="metadata" aria-label={title}
                onError={() => setFailed(true)} className="aspect-video w-full rounded-xl bg-[#e6ddcb]">
                <track kind="captions" src={`${clipUrl}.th.vtt`} srcLang="th" label="ไทย" default={!english} />
                <track kind="captions" src={`${clipUrl}.en.vtt`} srcLang="en" label="English" default={english} />
                {english ? "Your browser cannot play this video." : "เบราว์เซอร์นี้เล่นคลิปไม่ได้"}
              </video>
            )}
          </>
        )}
      </div>
    </div>
  );
}

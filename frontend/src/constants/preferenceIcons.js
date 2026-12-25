import {
  Bean, CakeSlice, Calendar1, CalendarCheck, CalendarDays, CalendarRange, CalendarX,
  Candy, Carrot, ChefHat, CircleCheck, CircleMinus, CircleOff, Citrus, Container,
  CookingPot, Egg, Fan, Fish, Flame, FlameKindling, Hamburger, HeartPulse, Heater,
  Microwave, Milk, MoonStar, Nut, Pencil, Pizza, Plug, Recycle, Salad, Scale,
  Shell, Shrimp, Soup, Sparkles, Sprout, Thermometer, Timer, Utensils,
  UtensilsCrossed, Vegan, Wallet, Wheat, Zap,
} from "lucide-react";
import { ALLERGY_NONE, DIETARY_NONE, EQUIPMENT_NONE, OTHER_OPTION } from "./preferenceOptions.js";

export const CUISINE_ICONS = {
  "อาหารไทย": Utensils,
  "อาหารเอเชีย": Soup,
  "อาหารตะวันตก": Pizza,
  "อาหารรสจัด": Flame,
  "อาหารเพื่อสุขภาพ": Salad,
  "อาหาร Fast Food": Hamburger,
  "ของหวาน": CakeSlice,
  "อาหารทำง่าย ๆ": CookingPot,
};

export const TASTE_ICONS = {
  "ไม่ระบุ": CircleMinus,
  "ไม่เผ็ด": CircleOff,
  "เผ็ดน้อย": Thermometer,
  "เผ็ดปานกลาง": Flame,
  "เผ็ดมาก": FlameKindling,
  "รสจัดจ้าน": Zap,
  "รสหวานนำ": Candy,
  "รสเปรี้ยวนำ": Citrus,
  "รสกลมกล่อม ไม่จัดจ้าน": Scale,
  [OTHER_OPTION]: Pencil,
};

export const ALLERGY_ICONS = {
  [ALLERGY_NONE]: CircleCheck,
  "แพ้ถั่วลิสง": Bean,
  "แพ้ถั่วเปลือกแข็ง": Nut,
  "แพ้นม / ผลิตภัณฑ์จากนม": Milk,
  "แพ้ไข่": Egg,
  "แพ้กุ้ง": Shrimp,
  "แพ้ปู/หอย": Shell,
  "แพ้แป้งสาลี / Gluten": Wheat,
  "แพ้ปลา": Fish,
  "แพ้ถั่วเหลือง": Bean,
  "แพ้งา": Sprout,
  [OTHER_OPTION]: Pencil,
};

export const DIETARY_ICONS = {
  [DIETARY_NONE]: CircleCheck,
  "ทาน Vegan": Vegan,
  "ทานมังสวิรัติ": Carrot,
  "ฮาลาล": MoonStar,
  [OTHER_OPTION]: Pencil,
};

export const EQUIPMENT_ICONS = {
  [EQUIPMENT_NONE]: CircleOff,
  "กระทะ": UtensilsCrossed,
  "หม้อ": CookingPot,
  "หม้อหุงข้าว": Soup,
  "เตาไฟฟ้า": Plug,
  "เตาแก๊ส": Flame,
  "เตาอบ": Heater,
  "หม้อทอดไร้น้ำมัน": Fan,
  "ไมโครเวฟ": Microwave,
  "เครื่องปั่น": Container,
  "หม้อตุ๋น/สโลว์คุก": Timer,
  [OTHER_OPTION]: Pencil,
};

export const FREQUENCY_ICONS = {
  "แทบไม่เคย — 0 ครั้ง/สัปดาห์": CalendarX,
  "เมนู + ทำ — 1–2 ครั้ง/สัปดาห์": Calendar1,
  "ทำเป็นบางครั้ง — 3–4 ครั้ง/สัปดาห์": CalendarRange,
  "ทำเป็นประจำ — 5–6 ครั้ง/สัปดาห์": CalendarDays,
  "ทำอาหารทุกวัน — 7 ครั้งขึ้นไป/สัปดาห์": CalendarCheck,
};

export const GOAL_ICONS = {
  "ประหยัดค่าอาหาร": Wallet,
  "ใช้วัตถุดิบที่มีได้คุ้มค่า": Recycle,
  "อยากฝึกทำอาหาร": ChefHat,
  "ทำอาหารเพื่อสุขภาพ": HeartPulse,
  "อยากลองเมนูใหม่ ๆ": Sparkles,
  "ประหยัดเวลา": Timer,
};

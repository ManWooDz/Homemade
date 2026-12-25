import {
  CakeSlice, Calendar1, CalendarCheck, CalendarDays, CalendarRange, CalendarX,
  ChefHat, CircleOff, Container, CookingPot, Fan, Flame, Hamburger, HeartPulse,
  Heater, Microwave, Pencil, Pizza, Plug, Recycle, Salad, Soup, Sparkles, Timer,
  Utensils, UtensilsCrossed, Wallet,
} from "lucide-react";
import { EQUIPMENT_NONE, OTHER_OPTION } from "./preferenceOptions.js";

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

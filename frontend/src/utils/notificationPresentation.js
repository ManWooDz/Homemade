import { bangkokDate, daysUntilExpiry, expiryInstant, relativeExpiryText } from "./expiry.js";

export const notificationCopy = [
    ["ดูวัตถุดิบ", "View ingredient"],
    ["ดู {count} รายการ", "View {count} items"],
    ["ตรวจวันหมดอายุวัตถุดิบ", "Check ingredient expiry"],
    ["วันหมดอายุ {date}", "Expiry date: {date}"],
    ["วันหมดอายุ {date} เวลา {time}", "Expiry date: {date} at {time}"],
    ["แอปแจ้งเตือนวันนี้ {time} น.", "Notified today at {time}"],
    ["แอปแจ้งเตือน {date} เวลา {time} น.", "Notified on {date} at {time}"],
    ["แจ้งเตือนก่อนวันหมดอายุ", "Reminder before the expiry date"],
    ["แจ้งเตือนในวันหมดอายุ", "Reminder on the expiry date"],
    ["แจ้งเตือนหลังหมดอายุ", "Reminder after expiry"],
    ["หมดอายุแล้ว {count}", "Expired: {count}"],
    ["หมดอายุวันนี้ {count}", "Expiring today: {count}"],
    ["ใกล้หมดอายุ {count}", "Expiring soon: {count}"],
    ["เตือนหลังหมดอายุ {count}", "After expiry: {count}"],
    ["เตือนในวันหมดอายุ {count}", "On the expiry date: {count}"],
    ["เตือนก่อนวันหมดอายุ {count}", "Before the expiry date: {count}"],
    ["ประเภทการแจ้งเตือน", "Notification type"],
    ["ทุกประเภท", "All types"],
    ["ใกล้หมดอายุ", "Expiring soon"],
    ["ถึงวันหมดอายุ", "On expiry day"],
    ["หมดอายุแล้ว", "Expired"],
    ["ไม่มีแจ้งเตือนประเภทนี้ในแท็บนี้", "No notifications of this type in this tab"],
    ["ดูทุกประเภท", "Show all types"],
    ["ผลรายงานปัญหาสูตร", "Recipe report results"],
    ["แก้ไขสูตรแล้ว", "The recipe was corrected"],
    ["ส่งให้ทีมตรวจต่อแล้ว", "Sent to the team for further review"],
    ["ตรวจแล้วไม่พบข้อผิดพลาด", "No issue was found on review"],
];

const reportOutcomeLabels = {
    fixed: "แก้ไขสูตรแล้ว",
    escalated: "ส่งให้ทีมตรวจต่อแล้ว",
    no_issue: "ตรวจแล้วไม่พบข้อผิดพลาด",
};

export function reportOutcomeText(outcome, t) {
    return t(Object.hasOwn(reportOutcomeLabels, outcome) ? reportOutcomeLabels[outcome] : "ผลรายงานปัญหาสูตร");
}

const pastEventLabels = {
    expiry_near: "แจ้งเตือนก่อนวันหมดอายุ",
    expiry_today: "แจ้งเตือนในวันหมดอายุ",
    expiry_passed: "แจ้งเตือนหลังหมดอายุ",
};

const dateFormats = Object.fromEntries(["th-TH", "en-GB"].map(locale => [
    locale, new Intl.DateTimeFormat(locale, { timeZone: "Asia/Bangkok", dateStyle: "medium" }),
]));
const bangkokClock = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function notificationTimestamp(createdAt, t, locale, now = new Date()) {
    const created = new Date(createdAt);
    const time = bangkokClock.format(created);
    const date = dateFormats[locale === "en" ? "en-GB" : "th-TH"].format(created);
    const full = t("แอปแจ้งเตือน {date} เวลา {time} น.", { date, time });
    const text = bangkokDate(created) === bangkokDate(now) ? t("แอปแจ้งเตือนวันนี้ {time} น.", { time }) : full;
    return { text, full };
}

export function notificationDisplayKind(item, now = new Date()) {
    if (item.kind === "expiry_today" && item.payload.expiry_time &&
        expiryInstant(item.payload.expiry_date, item.payload.expiry_time) <= now.getTime() &&
        bangkokDate(new Date(item.created_at)) === bangkokDate(now)) return "expiry_passed";
    return item.kind;
}

export function expiryEventText(item, t, locale, now = new Date()) {
    const { expiry_date: date, expiry_time: time } = item.payload;
    const historical = bangkokDate(new Date(item.created_at)) !== bangkokDate(now);
    const days = daysUntilExpiry(date, now);
    const includeClockInDate = time && (historical || days !== 0);
    const recordedDate = t(includeClockInDate ? "วันหมดอายุ {date} เวลา {time}" : "วันหมดอายุ {date}", {
        date: dateFormats[locale === "en" ? "en-GB" : "th-TH"].format(new Date(`${date}T00:00:00+07:00`)), time,
    });
    if (historical) {
        return { headline: recordedDate, detail: t(pastEventLabels[item.kind]) };
    }
    return { headline: relativeExpiryText(date, time, days, locale, now), detail: recordedDate };
}

export function expirySummaryParts(items, t, now = new Date()) {
    const today = bangkokDate(now);
    const totals = { expiry_near: 0, expiry_today: 0, expiry_passed: 0 };
    const hasPastEvents = items.some(item => bangkokDate(new Date(item.created_at)) !== today);
    for (const item of items) {
        totals[hasPastEvents ? item.kind : notificationDisplayKind(item, now)]++;
    }
    return [
        ["expiry_passed", hasPastEvents ? "เตือนหลังหมดอายุ {count}" : "หมดอายุแล้ว {count}"],
        ["expiry_today", hasPastEvents ? "เตือนในวันหมดอายุ {count}" : "หมดอายุวันนี้ {count}"],
        ["expiry_near", hasPastEvents ? "เตือนก่อนวันหมดอายุ {count}" : "ใกล้หมดอายุ {count}"],
    ].filter(([kind]) => totals[kind]).map(([kind, key]) => t(key, { count: totals[kind] }));
}

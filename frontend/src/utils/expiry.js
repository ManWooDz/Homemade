// "YYYY-MM-DD" strings compare correctly as plain strings, so this mirrors
// the backend's date/time order with missing dates and times last. Used to
// re-sort the in-memory list right after adding an ingredient, since the
// list is only re-fetched (and thus re-sorted server-side) on page load.
export function sortByExpiry(items) {
    return [...items].sort((a, b) => {
        if (a.expiry_date == null && b.expiry_date == null) return a.id - b.id;
        if (a.expiry_date == null) return 1;
        if (b.expiry_date == null) return -1;
        if (a.expiry_date !== b.expiry_date) {
            return a.expiry_date < b.expiry_date ? -1 : 1;
        }
        if ((a.expiry_time ?? "") !== (b.expiry_time ?? "")) {
            if (!a.expiry_time) return 1;
            if (!b.expiry_time) return -1;
            return a.expiry_time < b.expiry_time ? -1 : 1;
        }
        return a.id - b.id;
    });
}

const NEAR_EXPIRY_THRESHOLD_DAYS = 3;
const bangkokCalendar = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit" });

export function bangkokDate(now = new Date()) {
    return bangkokCalendar.format(now);
}

export function expiryInstant(date, time) {
    if (!date || !time) return NaN;
    return Date.parse(`${date}T${time}:00+07:00`);
}

export const INCOMPLETE_EXPIRY_TIME_MESSAGE = "เลือกชั่วโมงและนาทีให้ครบ หรือล้างเวลาหมดอายุ";

export function hasIncompleteExpiryTime(value) {
    return Boolean(value) && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

// Compare calendar dates, so all devices agree with account notifications.
export function daysUntilExpiry(expiryDateStr, now = new Date()) {
    if (!expiryDateStr) return null;
    const [y, m, d] = expiryDateStr.split("-").map(Number);
    const expiry = Date.UTC(y, m - 1, d);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expiryDateStr) || new Date(expiry).toISOString().slice(0, 10) !== expiryDateStr) return null;
    const [ty, tm, td] = bangkokDate(now).split("-").map(Number);
    const today = Date.UTC(ty, tm - 1, td);
    const msPerDay = 24 * 60 * 60 * 1000;
    return (expiry - today) / msPerDay;
}

// null when there's no expiry date or it's not near enough to flag.
export function expiryBadgeLabel(expiryDateStr, locale = "th", time = null, now = new Date()) {
    const days = daysUntilExpiry(expiryDateStr, now);
    if (days === null || days > NEAR_EXPIRY_THRESHOLD_DAYS) return null;
    return relativeExpiryText(expiryDateStr, time, days, locale, now);
}

export function relativeExpiryText(date, time, days, locale, now) {
    const en = locale === "en";
    if (days < 0) {
        const past = Math.abs(days);
        return en ? `Expired ${past} ${past === 1 ? "day" : "days"} ago` : `เลยวันหมดอายุแล้ว ${past} วัน`;
    }
    if (days === 0) {
        if (!time) return en ? "Expires today" : "หมดอายุภายในวันนี้";
        const expired = now.getTime() >= expiryInstant(date, time);
        if (expired) return en ? `Expired today at ${time}` : `หมดอายุแล้ววันนี้ เวลา ${time}`;
        return en ? `Expires today at ${time}` : `หมดอายุภายในวันนี้ เวลา ${time}`;
    }
    if (days === 1) return en ? "Expires tomorrow" : "หมดอายุพรุ่งนี้";
    return en ? `Expires in ${days} days` : `อีก ${days} วันจะหมดอายุ`;
}

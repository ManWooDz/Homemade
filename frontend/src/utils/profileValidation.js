export const MAX_PROFILE_IMAGE_BYTES = 5 * 1024 * 1024;
export const MIN_PROFILE_AGE = 15;
export const MAX_PROFILE_AGE = 80;

export function isValidDisplayName(value) {
    const length = Array.from(value.trim()).length;
    return length >= 1 && length <= 50 && !hasDisplayNameControls(value);
}

export function hasDisplayNameControls(value) {
    return /\p{Cc}/u.test(value);
}

export function profileAgeValue(value) {
    const digits = value.trim().replace(/[๐-๙]/g, digit => String(digit.charCodeAt(0) - 0x0E50));
    if (digits === "") return null;
    const age = Number(digits);
    if (/^[0-9]{2}$/.test(digits) && age >= MIN_PROFILE_AGE && age <= MAX_PROFILE_AGE) return age;
    return undefined;
}

export function profileImageError(file) {
    if (!file || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) return "profile_image_invalid";
    return file.size > MAX_PROFILE_IMAGE_BYTES ? "profile_image_too_large" : null;
}

export function profileErrorKey(code) {
    const messages = {
        profile_name_invalid: "กรุณาระบุชื่อ 1–50 ตัวอักษร โดยไม่ใช้อักขระพิเศษ เช่น แท็บหรือการขึ้นบรรทัดใหม่",
        profile_image_invalid: "เลือกรูป JPG, PNG หรือ WebP ที่เปิดอ่านได้",
        profile_image_too_large: "รูปมีขนาดใหญ่เกินไป กรุณาเลือกรูปไม่เกิน 5 MB",
        profile_image_dimensions_invalid: "ครอปรูปเป็นสี่เหลี่ยมจัตุรัสแล้วลองใหม่",
        profile_image_action_invalid: "กรุณาเลือกรูปและยืนยันการครอปอีกครั้ง",
    };
    return Object.hasOwn(messages, code) ? messages[code] : "บันทึกโปรไฟล์ไม่สำเร็จ กรุณาลองอีกครั้ง";
}

export async function cropAvatar(image, area) {
    if (![area?.x, area?.y, area?.width, area?.height].every(Number.isFinite) || area.x < 0 || area.y < 0 || area.width <= 0 || area.height <= 0 || Math.abs(area.width - area.height) > 1 || area.x + area.width > image.naturalWidth + 1 || area.y + area.height > image.naturalHeight + 1) {
        throw new Error("Invalid crop area");
    }
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 512;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas unavailable");
    context.fillStyle = "white";
    context.fillRect(0, 0, 512, 512);
    context.drawImage(image, area.x, area.y, area.width, area.height, 0, 0, 512, 512);
    return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Image export failed")), "image/jpeg", 0.85));
}

const preferenceByKind = new Map([
    ["expiry_summary", "expiry_enabled"],
    ["expiry_near", "expiry_enabled"],
    ["expiry_today", "expiry_enabled"],
    ["expiry_passed", "expiry_enabled"],
    ["recipe_history_saved", "history_saved_enabled"],
    ["recipe_favorite_added", "favorite_added_enabled"],
]);

export function allowsNotificationToast(kind, preferences) {
    return preferences?.[preferenceByKind.get(kind)] !== false;
}

export function isExpiryLeadDays(value) {
    return Number.isInteger(value) && value >= 0 && value <= 30;
}

export async function requestNotificationPreferences(apiFetch, accountId, options) {
    const response = await apiFetch("/api/notifications/preferences", {
        ...options,
        headers: { ...options?.headers, "X-Homemade-Account": String(accountId) },
    });
    if (!response.ok) throw new Error("Notification preferences request failed");
    const result = await response.json();
    const data = result?.data;
    if (result?.status !== "success" || typeof data?.expiry_enabled !== "boolean" ||
        typeof data.history_saved_enabled !== "boolean" || typeof data.favorite_added_enabled !== "boolean" ||
        !isExpiryLeadDays(data.expiry_lead_days)) {
        throw new Error("Invalid notification preferences response");
    }
    return data;
}

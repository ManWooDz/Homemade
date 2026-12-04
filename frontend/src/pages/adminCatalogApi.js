import { useEffect, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext";

export const button = "inline-flex min-h-11 items-center justify-center rounded-xl border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-800 hover:bg-gray-50 disabled:opacity-50";
export const primary = "inline-flex min-h-11 items-center justify-center rounded-xl bg-[#B93E25] px-4 py-2 text-sm font-semibold text-white hover:bg-[#9F351F] disabled:opacity-50";
export const field = "w-full min-h-11 rounded-xl border border-gray-300 bg-white px-3 py-2 text-gray-900 focus:border-[#B93E25] focus:outline-none focus:ring-1 focus:ring-[#B93E25] disabled:bg-gray-100";
export const card = "min-w-0 space-y-4 rounded-2xl border border-gray-200 bg-white p-4 sm:p-6";

export async function requestAdmin(apiFetch, path, { method, body, signal } = {}) {
    const response = await apiFetch(`/api/admin${path}`, {
        method,
        signal,
        ...(body !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || payload?.status !== "success") {
        const error = new Error("Admin request failed");
        error.status = response.status;
        error.code = payload?.detail?.code;
        throw error;
    }
    return payload.data;
}

export function errorText(error, copy) {
    if (error.code === "unsupported_ingredient_unit") return copy("หน่วยนี้ใช้กับวัตถุดิบที่เลือกไม่ได้ กรุณาระบุหน่วยและปริมาณใหม่", "This unit is not supported for the selected ingredient. Choose a unit and enter the quantity again.");
    if (error.code === "published_menus_use_ingredient") return copy("ยังมีเมนูเผยแพร่ที่ใช้วัตถุดิบนี้ กรุณาเลือกตัวแทนก่อนปิดใช้", "Published menus still use this ingredient. Replace it before completing retirement.");
    if (error.code === "catalog_ingredient_unavailable") return copy("วัตถุดิบที่เลือกไม่พร้อมใช้งาน กรุณาตรวจตัวเลือก", "A selected ingredient is unavailable. Review your selections.");
    if (error.code === "base_recipe_draft_stale") return copy("ฉบับเผยแพร่เปลี่ยนแล้ว กรุณาทบทวนก่อนยืนยันร่างกับฉบับล่าสุด", "The published menu changed. Review the latest revision before confirming this draft.");
    if (error.status === 409) return copy("ข้อมูลเปลี่ยนหรือยังมีเมนูอ้างถึง ตรวจข้อมูลล่าสุดแล้วลองใหม่", "The data changed or a menu still uses this ingredient. Check the latest details and try again.");
    if (error.status === 422) return copy("ตรวจข้อมูลที่กรอก ปริมาณ และหน่วย แล้วลองใหม่", "Check the fields, quantities, and units, then try again.");
    if (error.status === 404) return copy("ไม่พบรายการนี้", "This item was not found.");
    return copy("ทำรายการไม่สำเร็จ กรุณาลองอีกครั้ง", "Could not complete the request. Try again.");
}

export function useAdminResource(path) {
    const { apiFetch } = useAuth();
    const [attempt, setAttempt] = useState(0);
    const [result, setResult] = useState({});
    useEffect(() => {
        if (!path) return undefined;
        const controller = new AbortController();
        requestAdmin(apiFetch, path, { signal: controller.signal }).then(data => {
            if (!controller.signal.aborted) setResult({ path, attempt, data });
        }).catch(error => {
            if (!controller.signal.aborted) setResult({ path, attempt, error });
        });
        return () => controller.abort();
    }, [apiFetch, path, attempt]);
    const samePath = result.path === path;
    const matches = samePath && result.attempt === attempt;
    return {
        data: samePath ? result.data : undefined,
        error: matches ? result.error : undefined,
        pending: Boolean(path) && !matches,
        reload: () => setAttempt(current => current + 1),
    };
}

export function useAdminMutation() {
    const { apiFetch } = useAuth();
    const lock = useRef(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    async function run(work) {
        if (lock.current) return undefined;
        lock.current = true;
        setBusy(true);
        setError(null);
        try {
            return await work((path, options) => requestAdmin(apiFetch, path, options));
        } catch (failure) {
            setError(failure);
            return undefined;
        } finally {
            lock.current = false;
            setBusy(false);
        }
    }
    return { busy, error, run };
}

export function listValues(text) {
    return [...new Set(text.split(/[,\n]/).map(item => item.trim()).filter(Boolean))];
}

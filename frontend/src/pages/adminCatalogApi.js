import { useEffect, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext";

export const button = "admin-button";
export const primary = "admin-button admin-button--primary";
export const field = "admin-field";
export const card = "admin-panel space-y-4";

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
    if (error.code === "base_recipe_draft_changed") return copy("มีผู้บันทึกร่างใหม่แล้ว ข้อมูลที่คุณแก้ยังอยู่ในหน้านี้ คัดลอกส่วนที่ต้องการเก็บก่อนโหลดร่างล่าสุด", "A newer draft was saved. Your edits are still here. Copy any changes you want to keep before reloading.");
    if (error.code === "servings_evidence_required") return copy("ระบุที่มาและหลักฐานของจำนวนเสิร์ฟก่อนเผยแพร่", "Choose the serving count basis and record the evidence before publishing.");
    if (error.code === "imported_ingredient_needs_review") return copy("ตรวจข้อความต้นทางของวัตถุดิบ แล้วแทนด้วยปริมาณและหน่วยที่ยืนยันได้ หรือหมายเหตุตามต้นฉบับ", "Review the imported ingredient text and replace it with a verified quantity and unit or a note supported by the source.");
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

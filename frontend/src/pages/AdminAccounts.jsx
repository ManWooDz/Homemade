import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useLocale } from "../context/LocaleContext";
import AdminLayout, { AdminEmpty, AdminRow, AdminSearchInput, AdminStatus } from "./AdminLayout";
import { button as secondary, card, field, primary } from "./adminCatalogApi";

function useAccountsData(url) {
    const { apiFetch } = useAuth();
    const [result, setResult] = useState({ data: null, pending: true, error: false });
    const active = useRef(null);

    const load = useCallback(async (next = url, merge) => {
        active.current?.abort();
        const controller = new AbortController();
        active.current = controller;
        try {
            const response = await apiFetch(next, { signal: controller.signal });
            if (!response.ok) throw new Error("Account lookup failed");
            const { data } = await response.json();
            if (!controller.signal.aborted) {
                setResult(previous => ({ data: merge ? merge(previous.data, data) : data, pending: false, error: false }));
                return data;
            }
        } catch {
            if (!controller.signal.aborted) setResult(previous => ({ ...previous, pending: false, error: true }));
        }
    }, [apiFetch, url]);

    useEffect(() => {
        void load();
        return () => active.current?.abort();
    }, [load]);
    return { ...result, load };
}

function AccountList({ query, onSelect, returnAccountRef, visible, updatedAccounts }) {
    const { t } = useLocale();
    const url = `/api/admin/users?q=${encodeURIComponent(query)}`;
    const { data, pending, error, load } = useAccountsData(url);

    useEffect(() => {
        const id = returnAccountRef.current;
        if (!visible || pending || id == null) return;
        returnAccountRef.current = null;
        if (document.activeElement !== document.body) return;
        const target = document.getElementById(`admin-account-${id}`) ?? document.getElementById("account-search");
        target?.focus();
    }, [pending, returnAccountRef, visible]);

    return (
        <div className="space-y-3">
            {pending && !error && <p role="status">{t("กำลังโหลดบัญชี")}</p>}
            {error && <p role="alert" className="text-sm text-red-800">{t("โหลดข้อมูลบัญชีไม่สำเร็จ")}</p>}
            {error && !data && <button type="button" className={secondary} onClick={() => load()}>{t("ลองอีกครั้ง")}</button>}
            {data?.items.length === 0 && <AdminEmpty>{t("ไม่พบบัญชีที่ตรงกับคำค้น")}</AdminEmpty>}
            {!!data?.items.length && (
                <ul className="admin-list">
                    {data.items.map(account => (
                        <AdminRow key={account.id} id={`admin-account-${account.id}`} title={account.display_name || t("ผู้ใช้ Homemade")}
                            aside={<AccountStatus value={updatedAccounts[account.id]?.session_version > account.session_version
                                ? updatedAccounts[account.id].account_status : account.account_status} />} onClick={() => onSelect(account.id)}>
                            <span className="admin-row-meta">{account.email}</span>
                        </AdminRow>
                    ))}
                </ul>
            )}
            {data?.next_before_id != null && (
                <button type="button" className={secondary} onClick={() =>
                    load(`${url}&before_id=${data.next_before_id}`, (previous, page) =>
                        ({ ...page, items: [...previous.items, ...page.items] }))
                }>{t("โหลดเพิ่มเติม")}</button>
            )}
        </div>
    );
}

function AccountStatus({ value }) {
    const { t, locale } = useLocale();
    const suspended = value === "suspended";
    return <AdminStatus tone={suspended ? "danger" : "success"}>
        {suspended ? t("ถูกระงับ") : (locale === "en" ? "Active" : "ใช้งานอยู่")}
    </AdminStatus>;
}

function AccountDetail({ id, goBack, onAccountChanged }) {
    const { t, locale } = useLocale();
    const { apiFetch } = useAuth();
    const url = `/api/admin/users/${id}`;
    const { data, pending, error, load } = useAccountsData(url);
    const [reason, setReason] = useState("");
    const [pendingSave, setPendingSave] = useState(false);
    const [message, setMessage] = useState(null);
    const action = data?.account_status === "active" ? "ระงับบัญชี" : "เปิดใช้งานบัญชี";
    const saving = useRef(false);
    const accountHeading = useRef(null);
    const hasAccount = Boolean(data);
    useEffect(() => {
        if (hasAccount && document.activeElement === document.body) accountHeading.current?.focus();
    }, [hasAccount]);

    const dateFormat = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "th-TH", {
        dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok",
    });

    async function submit(event) {
        event.preventDefault();
        if (saving.current || !reason.trim()) return;
        saving.current = true;
        setPendingSave(true);
        setMessage(null);
        try {
            const response = await apiFetch(`${url}/status`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    status: data.account_status === "active" ? "suspended" : "active",
                    reason: reason.trim(), expected_version: data.session_version,
                }),
            });
            if (response.status === 409) {
                const latest = await load();
                if (latest) onAccountChanged(latest);
                if (latest && latest.account_status !== data.account_status) setReason("");
                setMessage({ error: true, text: "สถานะบัญชีเปลี่ยนแล้ว กรุณาตรวจสอบก่อนยืนยันอีกครั้ง" });
                return;
            }
            if (!response.ok) throw new Error("Account update failed");
            setReason("");
            const updated = await response.json();
            const latest = await load();
            if (latest ?? updated.data) onAccountChanged(latest ?? updated.data);
            setMessage({ error: false, text: "บันทึกสถานะบัญชีแล้ว" });
        } catch {
            setMessage({ error: true, text: "บันทึกสถานะบัญชีไม่สำเร็จ กรุณาลองอีกครั้ง" });
        } finally {
            setPendingSave(false);
            saving.current = false;
        }
    }

    return (
        <div className="space-y-5">
            <button type="button" className={secondary} onClick={goBack}><ArrowLeft size={16} aria-hidden="true" />{t("กลับไปรายชื่อบัญชี")}</button>
            {pending && !error && <p role="status">{t("กำลังโหลดบัญชี")}</p>}
            {error && <p role="alert" className="text-sm text-red-800">{t("โหลดข้อมูลบัญชีไม่สำเร็จ")}</p>}
            {error && <button type="button" className={secondary} onClick={() => load()}>{t("ลองอีกครั้ง")}</button>}
            {data && <div className="admin-account-detail">
                <section className={card}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                            <h2 ref={accountHeading} tabIndex={-1} className="text-xl font-bold wrap-anywhere">{data.display_name || t("ผู้ใช้ Homemade")}</h2>
                            <p className="admin-row-meta wrap-anywhere">{data.email}</p>
                        </div>
                        <AccountStatus value={data.account_status} />
                    </div>
                    <form onSubmit={submit} className="space-y-3 border-t border-(--admin-line) pt-4">
                        <label htmlFor="account-reason" className="block font-semibold">
                            {t(data.account_status === "active" ? "เหตุผลที่จะแสดงให้ผู้ใช้เห็น" : "เหตุผลที่เปิดใช้งานบัญชีอีกครั้ง")}
                        </label>
                        <textarea id="account-reason" className={field} rows={3} maxLength={500} required
                            value={reason} disabled={pendingSave} onChange={event => setReason(event.target.value)} />
                        {message && <p role={message.error ? "alert" : "status"} className={message.error ? "text-red-800" : "text-green-800"}>{t(message.text)}</p>}
                        <p className="text-sm text-gray-700">
                            {data.account_status === "active"
                                ? t("การระงับจะออกจากระบบทุกอุปกรณ์และป้องกันการเข้าสู่ระบบ")
                                : t("เมื่อเปิดใช้งานอีกครั้ง ผู้ใช้จะเข้าสู่ระบบใหม่ได้")}
                        </p>
                        <button type="submit" className={primary} disabled={pendingSave || error || !reason.trim()}>
                            {t(pendingSave ? "กำลังบันทึก..." : action)}
                        </button>
                    </form>
                </section>
                <section className="space-y-3">
                    <h2 className="text-lg font-bold">{t("ประวัติการเปลี่ยนสถานะบัญชี")}</h2>
                    {data.events.length === 0 && <AdminEmpty>{t("ยังไม่มีประวัติการเปลี่ยนสถานะ")}</AdminEmpty>}
                    {data.events.length > 0 && <ul className="admin-list">
                        {data.events.map(entry => <li key={entry.id} className="p-4">
                            <div className="flex flex-wrap items-center gap-2">
                                <AccountStatus value={entry.new_status} />
                                <time dateTime={entry.created_at} className="text-sm text-gray-600">{dateFormat.format(new Date(entry.created_at))}</time>
                            </div>
                            <p className="mt-2 text-sm text-gray-600 wrap-anywhere">{t("ดำเนินการโดย {name}", { name: entry.actor_display_name || entry.actor_email })}</p>
                            <p className="mt-1 whitespace-pre-wrap wrap-anywhere">{entry.reason}</p>
                        </li>)}
                    </ul>}
                    {data.next_before_event_id != null && <button type="button" className={secondary} onClick={() =>
                        load(`${url}?before_event_id=${data.next_before_event_id}`, (previous, page) =>
                            ({ ...page, events: [...previous.events, ...page.events] }))
                    }>{t("โหลดเพิ่มเติม")}</button>}
                </section>
            </div>}
        </div>
    );
}

export default function AdminAccounts() {
    const { user } = useAuth();
    const { t, locale } = useLocale();
    const [search, setSearch] = useState("");
    const [query, setQuery] = useState("");
    const [id, setId] = useState(null);
    const [updatedAccounts, setUpdatedAccounts] = useState({});
    const returnAccountRef = useRef(null);
    if (!user?.is_admin) return <Navigate to="/home" replace />;

    return <AdminLayout copy={(th, en) => locale === "en" ? en : th} title={t("จัดการบัญชีผู้ใช้")}>
        {id != null && <AccountDetail key={id} id={id} onAccountChanged={account => setUpdatedAccounts(current => ({ ...current, [account.id]: account }))} goBack={() => {
            returnAccountRef.current = id;
            setId(null);
        }} />}
        <div className="space-y-4" hidden={id != null}>
            <form onSubmit={event => { event.preventDefault(); setQuery(search.trim()); }} className="admin-panel">
                <label htmlFor="account-search" className="mb-1.5 block text-sm font-semibold">{t("ค้นหาด้วยชื่อหรืออีเมล")}</label>
                <div className="admin-search-actions">
                    <AdminSearchInput id="account-search" maxLength={254} className={field}
                        value={search} onChange={event => setSearch(event.target.value)} />
                    <button type="submit" className={secondary}>{t("ค้นหา")}</button>
                </div>
            </form>
            <AccountList key={query} query={query} onSelect={setId} returnAccountRef={returnAccountRef}
                visible={id == null} updatedAccounts={updatedAccounts} />
        </div>
    </AdminLayout>;
}

import { useCallback, useEffect, useRef, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useLocale } from "../context/LocaleContext";
import { AdminNavigation } from "./AdminCatalogControls";

const secondary = "min-h-11 rounded-xl border border-gray-300 px-4 py-2 font-medium hover:bg-gray-50 disabled:opacity-50";
const primary = "min-h-11 rounded-xl bg-[#B93E25] px-4 py-2 font-semibold text-white disabled:opacity-50";
const input = "w-full min-h-11 rounded-xl border border-gray-300 px-3 py-2";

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

function AccountList({ query, onSelect }) {
    const { t } = useLocale();
    const url = `/api/admin/users?q=${encodeURIComponent(query)}`;
    const { data, pending, error, load } = useAccountsData(url);
    return (
        <div className="space-y-3">
            {pending && !error && <p role="status">{t("กำลังโหลดบัญชี")}</p>}
            {error && <p role="alert">{t("โหลดข้อมูลบัญชีไม่สำเร็จ")}</p>}
            {error && !data && <button type="button" className={secondary} onClick={() => load()}>{t("ลองอีกครั้ง")}</button>}
            {data?.items.length === 0 && <p>{t("ไม่พบบัญชีที่ตรงกับคำค้น")}</p>}
            {!!data?.items.length && (
                <ul className="divide-y divide-gray-200 rounded-2xl border border-gray-200 bg-white">
                    {data.items.map(account => (
                        <li key={account.id}>
                            <button type="button" onClick={() => onSelect(account.id)}
                                className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 text-left hover:bg-gray-50">
                                <span className="min-w-0">
                                    <span className="block font-semibold">{account.display_name || t("ผู้ใช้ Homemade")}</span>
                                    <span className="block wrap-anywhere text-sm text-gray-600">{account.email}</span>
                                </span>
                                <AccountStatus value={account.account_status} />
                            </button>
                        </li>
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
    const { t } = useLocale();
    const suspended = value === "suspended";
    return <span className={`rounded-full px-3 py-1 text-sm ${suspended ? "bg-red-50 text-red-800" : "bg-green-50 text-green-800"}`}>
        {t(suspended ? "ถูกระงับ" : "ใช้งานอยู่")}
    </span>;
}

function AccountDetail({ id, goBack }) {
    const { t, locale } = useLocale();
    const { apiFetch } = useAuth();
    const url = `/api/admin/users/${id}`;
    const { data, pending, error, load } = useAccountsData(url);
    const [reason, setReason] = useState("");
    const [pendingSave, setPendingSave] = useState(false);
    const [message, setMessage] = useState(null);
    const action = data?.account_status === "active" ? "ระงับบัญชี" : "เปิดใช้งานบัญชี";
    const saving = useRef(false);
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
                if (latest && latest.account_status !== data.account_status) setReason("");
                setMessage({ error: true, text: "สถานะบัญชีเปลี่ยนแล้ว กรุณาตรวจสอบก่อนยืนยันอีกครั้ง" });
                return;
            }
            if (!response.ok) throw new Error("Account update failed");
            setReason("");
            await load();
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
            <button type="button" className={secondary} onClick={goBack}>{t("กลับไปรายชื่อบัญชี")}</button>
            {pending && !error && <p role="status">{t("กำลังโหลดบัญชี")}</p>}
            {error && <p role="alert">{t("โหลดข้อมูลบัญชีไม่สำเร็จ")}</p>}
            {error && <button type="button" className={secondary} onClick={() => load()}>{t("ลองอีกครั้ง")}</button>}
            {data && <>
                <section className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-6">
                    <h2 className="text-xl font-bold">{data.display_name || t("ผู้ใช้ Homemade")}</h2>
                    <p className="mb-3 wrap-anywhere text-gray-600">{data.email}</p>
                    <AccountStatus value={data.account_status} />
                    <form onSubmit={submit} className="mt-5 space-y-3">
                        <label htmlFor="account-reason" className="block font-semibold">
                            {t(data.account_status === "active" ? "เหตุผลที่จะแสดงให้ผู้ใช้เห็น" : "เหตุผลที่เปิดใช้งานบัญชีอีกครั้ง")}
                        </label>
                        <textarea id="account-reason" className={input} rows={3} maxLength={500} required
                            value={reason} disabled={pendingSave} onChange={event => setReason(event.target.value)} />
                        {message && <p role={message.error ? "alert" : "status"} className={message.error ? "text-red-800" : "text-green-800"}>{t(message.text)}</p>}
                        <button type="submit" className={primary} disabled={pendingSave || error || !reason.trim()}>
                            {t(pendingSave ? "กำลังบันทึก..." : action)}
                        </button>
                    </form>
                </section>
                <section className="space-y-3">
                    <h2 className="text-lg font-bold">{t("ประวัติการเปลี่ยนสถานะบัญชี")}</h2>
                    {data.events.length === 0 && <p className="text-gray-600">{t("ยังไม่มีประวัติการเปลี่ยนสถานะ")}</p>}
                    <ul className="space-y-3">
                        {data.events.map(entry => <li key={entry.id} className="rounded-xl border border-gray-200 bg-white p-4">
                            <div className="flex flex-wrap items-center gap-2">
                                <AccountStatus value={entry.new_status} />
                                <time dateTime={entry.created_at} className="text-sm text-gray-600">{dateFormat.format(new Date(entry.created_at))}</time>
                            </div>
                            <p className="mt-2 text-sm text-gray-600 wrap-anywhere">{t("ดำเนินการโดย {name}", { name: entry.actor_display_name || entry.actor_email })}</p>
                            <p className="mt-1 whitespace-pre-wrap wrap-anywhere">{entry.reason}</p>
                        </li>)}
                    </ul>
                    {data.next_before_event_id != null && <button type="button" className={secondary} onClick={() =>
                        load(`${url}?before_event_id=${data.next_before_event_id}`, (previous, page) =>
                            ({ ...page, events: [...previous.events, ...page.events] }))
                    }>{t("โหลดเพิ่มเติม")}</button>}
                </section>
            </>}
        </div>
    );
}

export default function AdminAccounts() {
    const { user } = useAuth();
    const { t, locale } = useLocale();
    const [search, setSearch] = useState("");
    const [query, setQuery] = useState("");
    const [id, setId] = useState(null);
    if (!user?.is_admin) return <Navigate to="/home" replace />;

    return (
        <main className="min-h-dvh bg-gray-50 text-gray-900">
            <div className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:px-8">
                <Link to="/home" className="inline-flex min-h-11 items-center font-medium text-[#9F351F] underline underline-offset-4">{t("กลับหน้า Home")}</Link>
                <AdminNavigation copy={(th, en) => locale === "en" ? en : th} />
                <h1 className="text-2xl font-bold">{t("จัดการบัญชีผู้ใช้")}</h1>
                {id != null ? <AccountDetail key={id} id={id} goBack={() => setId(null)} /> : <>
                    <form onSubmit={event => { event.preventDefault(); setQuery(search.trim()); }} className="space-y-2">
                        <label htmlFor="account-search" className="block font-semibold">{t("ค้นหาด้วยชื่อหรืออีเมล")}</label>
                        <div className="flex gap-2">
                            <input id="account-search" type="search" maxLength={254} className={`${input} min-w-0 bg-white`}
                                value={search} onChange={event => setSearch(event.target.value)} />
                            <button type="submit" className={primary}>{t("ค้นหา")}</button>
                        </div>
                    </form>
                    <AccountList key={query} query={query} onSelect={setId} />
                </>}
            </div>
        </main>
    );
}

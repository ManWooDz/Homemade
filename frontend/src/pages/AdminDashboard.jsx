import { useRef } from "react";
import { ArrowRight } from "lucide-react";
import { Link, Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useLocale } from "../context/LocaleContext";
import AdminLayout from "./AdminLayout";
import { button, useAdminResource } from "./adminCatalogApi";
import "./adminDashboard.css";

function DashboardMetrics({ copy, data, format }) {
    return <dl className="admin-panel admin-dashboard-metrics">
        <div className="admin-dashboard-metric">
            <dt>{copy("บัญชีทั้งหมดในระบบ", "Total system accounts")}</dt>
            <dd className="admin-dashboard-value">{format(data.total_accounts)}</dd>
            <dd className="admin-dashboard-caption">
                {copy("รวมบัญชีผู้ดูแลและบัญชีที่ถูกระงับ", "Includes administrators and suspended accounts")}
            </dd>
        </div>
        <div className="admin-dashboard-metric">
            <dt>{copy("สูตร AI ที่บันทึกในประวัติ", "AI recipes saved to history")}</dt>
            <dd className="admin-dashboard-value">{format(data.saved_ai_recipes)}</dd>
        </div>
        <div className="admin-dashboard-metric">
            <dt>{copy("รายงานปัญหาสูตรที่ยังไม่ปิด", "Open recipe reports")}</dt>
            <dd className="admin-dashboard-value">{format(data.open_recipe_reports)}</dd>
            <dd className="admin-dashboard-caption">
                {copy("รวมรายงานที่รับเรื่องแล้วและกำลังตรวจ", "Includes received reports and reports under review")}
                <Link className="admin-dashboard-report-link" to="/admin/recipe-reports" state={{ focusAdminHeading: true }}>
                    {copy("ดูรายงานปัญหาสูตร", "View recipe reports")}
                    <ArrowRight size={16} aria-hidden="true" />
                </Link>
            </dd>
        </div>
    </dl>;
}

function PopularMenus({ copy, menus, format }) {
    return <section className="admin-panel admin-dashboard-ranking" aria-labelledby="admin-dashboard-ranking-title">
        <h2 id="admin-dashboard-ranking-title">{copy("เมนูต้นแบบยอดนิยม", "Most favorited base menus")}</h2>
        <p className="admin-dashboard-caption">
            {copy("สูงสุด 5 อันดับตามจำนวนบัญชีที่บันทึกเป็นรายการโปรด", "Up to 5 menus ranked by accounts that currently have them in favorites")}
        </p>
        {menus.length ? <ol className="admin-dashboard-ranks" role="list">
            {menus.map(({ id, name, favorite_count }, index) => <li key={id}>
                <span className="admin-dashboard-rank">
                    <span className="sr-only">{copy("อันดับ", "Rank")} </span>{format(index + 1)}
                </span>
                <span className="admin-dashboard-menu-name">{name}</span>
                <span className="admin-dashboard-favorites">
                    <strong>{format(favorite_count)}</strong> {copy("บัญชี", favorite_count === 1 ? "account" : "accounts")}
                </span>
            </li>)}
        </ol> : <p className="admin-dashboard-no-menus">
            {copy("ยังไม่มีเมนูต้นแบบที่ถูกบันทึกเป็นรายการโปรด", "No base menus have been added to favorites yet.")}
        </p>}
    </section>;
}

function DashboardContent({ copy, locale }) {
    const { data, error, pending, reload } = useAdminResource("/dashboard");
    const summaryRef = useRef(null);
    const format = new Intl.NumberFormat(locale).format;
    const loadingText = copy("กำลังโหลดสถิติระบบ…", "Loading system statistics…");

    return <>
        <span className="sr-only" role="status">
            {pending ? loadingText : data ? copy("โหลดสถิติระบบแล้ว", "System statistics loaded.") : ""}
        </span>
        <section ref={summaryRef} tabIndex={-1} aria-label={copy("สถิติภาพรวม", "Overview statistics")}>
            {pending && <p className="admin-panel admin-dashboard-message" aria-hidden="true">{loadingText}</p>}
            {error && <div className="admin-panel admin-dashboard-message">
                <p role="alert">{copy("โหลดสถิติระบบไม่สำเร็จ", "Could not load system statistics.")}</p>
                <button className={button} type="button" onClick={() => {
                    summaryRef.current.focus();
                    reload();
                }}>{copy("ลองใหม่", "Try again")}</button>
            </div>}
            {data && !pending && !error && <DashboardMetrics copy={copy} data={data} format={format} />}
        </section>
        {data && !pending && !error && <PopularMenus copy={copy} menus={data.popular_base_menus} format={format} />}
    </>;
}

export default function AdminDashboard() {
    const { user } = useAuth();
    const { locale } = useLocale();
    const copy = (th, en) => locale === "en" ? en : th;

    if (!user?.is_admin) return <Navigate to="/home" replace />;

    return <AdminLayout copy={copy} title={copy("ภาพรวมระบบ", "System overview")}>
        <DashboardContent copy={copy} locale={locale} />
    </AdminLayout>;
}

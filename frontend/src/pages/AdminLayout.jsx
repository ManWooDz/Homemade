import { ArrowUpRight, BookOpen, Carrot, ChefHat, ChevronDown, ChevronRight, ClipboardList, Search, UsersRound } from "lucide-react";
import { Link, NavLink } from "react-router-dom";
import logo from "../assets/HomeMade_Logo.png";
import "./adminLayout.css";

const destinations = [
    { to: "/admin", th: "บัญชีผู้ใช้", en: "User accounts", Icon: UsersRound },
    { to: "/admin/ingredients", th: "วัตถุดิบกลาง", en: "Ingredients", Icon: Carrot },
    { to: "/admin/base-recipes", th: "เมนูต้นแบบ", en: "Base menus", Icon: ChefHat },
    { to: "/admin/recipe-reports", th: "รายงานปัญหาสูตร", en: "Recipe reports", Icon: ClipboardList },
    { to: "/admin/food-blog", th: "บทความอาหาร", en: "Food blog", Icon: BookOpen },
];

function AdminNavigation({ copy, onNavigate }) {
    return (
        <nav className="admin-nav" aria-label={copy("เมนูจัดการระบบ", "Administration")}>
            {destinations.map(destination => {
                const { to, th, en, Icon } = destination;
                return <NavLink end key={to} to={to} className="admin-nav-link" onClick={onNavigate}>
                    <Icon size={19} strokeWidth={1.75} aria-hidden="true" />
                    <span>{copy(th, en)}</span>
                </NavLink>;
            })}
        </nav>
    );
}

export default function AdminLayout({ copy, title, children }) {
    const navigationLabel = copy("เมนูจัดการระบบ", "Administration");
    return (
        <div className="admin-workspace">
            <header className="admin-topbar">
                <div className="admin-topbar-inner">
                    <div className="admin-brand">
                        <img src={logo} alt="HomeMade" width="48" height="48" />
                        <span>{copy("จัดการระบบ", "Admin")}</span>
                    </div>
                    <Link className="admin-home-link" to="/home">
                        {copy("กลับหน้า Home", "Back to Home")}
                        <ArrowUpRight size={16} aria-hidden="true" />
                    </Link>
                </div>
            </header>
            <div className="admin-layout">
                <aside className="admin-sidebar">
                    <AdminNavigation copy={copy} />
                </aside>
                <details className="admin-mobile-nav">
                    <summary>{navigationLabel}<ChevronDown size={18} aria-hidden="true" /></summary>
                    <AdminNavigation copy={copy} onNavigate={event => {
                        if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                            event.currentTarget.closest("details").open = false;
                        }
                    }} />
                </details>
                <main className="admin-content" aria-labelledby="admin-page-title">
                    <h1 className="admin-title" id="admin-page-title">{title}</h1>
                    {children}
                </main>
            </div>
        </div>
    );
}

export function AdminRow({ to, onClick, title, children, aside }) {
    const content = <>
        <span className="admin-row-text">
            <span className="admin-row-title">{title}</span>
            {children}
        </span>
        <span className="admin-row-end">
            {aside}
            <ChevronRight className="admin-row-chevron" size={18} aria-hidden="true" />
        </span>
    </>;
    return <li>{to
        ? <Link className="admin-row" to={to}>{content}</Link>
        : <button className="admin-row" type="button" onClick={onClick}>{content}</button>
    }</li>;
}

export function AdminStatus({ tone = "neutral", children }) {
    return <span className="admin-status" data-tone={tone}>{children}</span>;
}

export function AdminEmpty({ children }) {
    return <p className="admin-empty">{children}</p>;
}

export function AdminSearchInput({ className, ...props }) {
    return <span className="admin-search-input">
        <Search size={18} aria-hidden="true" />
        <input {...props} type="search" className={className} />
    </span>;
}

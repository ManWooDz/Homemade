import { Link, Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useLocale } from "../context/LocaleContext";
import AdminBaseRecipes from "./AdminBaseRecipes";
import AdminIngredients from "./AdminIngredients";
import { AdminNavigation } from "./AdminCatalogControls";

export default function AdminCatalog({ section }) {
    const { user } = useAuth();
    const { locale } = useLocale();
    const copy = (th, en) => locale === "en" ? en : th;
    if (!user?.is_admin) return <Navigate to="/home" replace />;

    const recipes = section === "recipes";
    return <main className="min-h-dvh bg-gray-50 text-gray-900">
        <div className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:px-8">
            <Link to="/home" className="inline-flex min-h-11 items-center font-medium text-[#9F351F] underline underline-offset-4">
                {copy("กลับหน้า Home", "Back to Home")}
            </Link>
            <AdminNavigation copy={copy} />
            <h1 className="text-2xl font-bold">{recipes ? copy("จัดการเมนูต้นแบบ", "Manage base menus") : copy("จัดการวัตถุดิบกลาง", "Manage catalog ingredients")}</h1>
            {recipes ? <AdminBaseRecipes copy={copy} /> : <AdminIngredients copy={copy} />}
        </div>
    </main>;
}

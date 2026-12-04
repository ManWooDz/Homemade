import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useLocale } from "../context/LocaleContext";
import AdminBaseRecipes from "./AdminBaseRecipes";
import AdminIngredients from "./AdminIngredients";
import AdminLayout from "./AdminLayout";

export default function AdminCatalog({ section }) {
    const { user } = useAuth();
    const { locale } = useLocale();
    const copy = (th, en) => locale === "en" ? en : th;
    if (!user?.is_admin) return <Navigate to="/home" replace />;

    const recipes = section === "recipes";
    return <AdminLayout copy={copy} title={recipes ? copy("จัดการเมนูต้นแบบ", "Manage base menus") : copy("จัดการวัตถุดิบกลาง", "Manage catalog ingredients")}>
        {recipes ? <AdminBaseRecipes copy={copy} /> : <AdminIngredients copy={copy} />}
    </AdminLayout>;
}

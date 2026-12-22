import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import "./index.css";
import App from "./App.jsx";
import AdminAccounts from "./pages/AdminAccounts.jsx";
import { AuthProvider } from "./context/AuthContext.jsx";
import AdminWorkingDrafts from "./context/AdminWorkingDrafts.jsx";
import { LocaleProvider } from "./context/LocaleContext.jsx";
import ProtectedRoute from "./components/ProtectedRoute.jsx";
import Loading from "./pages/auth/Loading.jsx";
import Login from "./pages/auth/Login.jsx";
import Register from "./pages/auth/Register.jsx";
import Onboarding from "./pages/auth/Onboarding.jsx";
import ResetPasswordEmail from "./pages/auth/ResetPasswordEmail.jsx";
import OtpVerify from "./pages/auth/OtpVerify.jsx";
import ResetPasswordConfirm from "./pages/auth/ResetPasswordConfirm.jsx";

const AdminCatalog = lazy(() => import("./pages/AdminCatalog.jsx"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard.jsx"));
const AdminRecipeReports = lazy(() => import("./pages/AdminRecipeReports.jsx"));
const AdminFoodBlog = lazy(() => import("./pages/AdminFoodBlog.jsx"));
const FoodBlog = lazy(() => import("./pages/FoodBlog.jsx"));

createRoot(document.getElementById("root")).render(
    <StrictMode>
        <BrowserRouter>
            <AuthProvider>
                <LocaleProvider>
                <AdminWorkingDrafts>
                <Routes>
                    <Route path="/" element={<Loading />} />
                    <Route path="/login" element={<Login />} />
                    <Route path="/register" element={<Register />} />
                    <Route path="/register/otp" element={<OtpVerify key="registration" purpose="registration" />} />
                    <Route path="/onboarding" element={<Onboarding />} />
                    <Route path="/reset-password" element={<ResetPasswordEmail />} />
                    <Route path="/reset-password/otp" element={<OtpVerify />} />
                    <Route path="/reset-password/confirm" element={<ResetPasswordConfirm />} />
                    <Route path="/admin" element={<ProtectedRoute><Suspense><AdminDashboard /></Suspense></ProtectedRoute>} />
                    <Route path="/admin/users" element={<ProtectedRoute><AdminAccounts /></ProtectedRoute>} />
                    <Route path="/admin/ingredients" element={<ProtectedRoute><Suspense><AdminCatalog section="ingredients" /></Suspense></ProtectedRoute>} />
                    <Route path="/admin/base-recipes" element={<ProtectedRoute><Suspense><AdminCatalog section="recipes" /></Suspense></ProtectedRoute>} />
                    <Route path="/admin/recipe-reports" element={<ProtectedRoute><Suspense><AdminRecipeReports /></Suspense></ProtectedRoute>} />
                    <Route path="/admin/food-blog" element={<ProtectedRoute><Suspense><AdminFoodBlog /></Suspense></ProtectedRoute>} />
                    <Route path="/food-blog" element={<Suspense><FoodBlog /></Suspense>} />
                    <Route path="/food-blog/:articleId" element={<Suspense><FoodBlog /></Suspense>} />
                    <Route
                        path="/home/*"
                        element={
                            <ProtectedRoute>
                                <App />
                            </ProtectedRoute>
                        }
                    />
                    <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
                </AdminWorkingDrafts>
                </LocaleProvider>
            </AuthProvider>
        </BrowserRouter>
    </StrictMode>,
);

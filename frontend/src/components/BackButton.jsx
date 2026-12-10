import { useLocale } from "../context/LocaleContext";
import { ChevronLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";

const CONTROL_SIZE = "w-11 h-11";

function BackControl({ onClick, disabled, label, className, size = CONTROL_SIZE, iconSize = "w-6 h-6" }) {
  const { t } = useLocale();
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label={label ?? t("Back")}
      className={`${className} ${size} flex shrink-0 items-center justify-center rounded-full bg-[#B93E25] text-white shadow-md cursor-pointer hover:bg-[#9F351F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B93E25] disabled:cursor-default disabled:opacity-50`}
    >
      <ChevronLeft aria-hidden="true" className={iconSize} />
    </button>
  );
}

export function PageBackButton({ onClick, disabled, label }) {
  return <BackControl className="page-header-back" onClick={onClick} disabled={disabled} label={label} />;
}

export default function BackButton({ to, onClick, disabled = false, size = CONTROL_SIZE, iconSize }) {
  const navigate = useNavigate();

  const handleBack = () => {
    if (onClick) {
      onClick();
      return;
    }
    if (window.history.state?.idx > 0) {
      navigate(-1);
    } else {
      navigate(to);
    }
  };

  return (
    <span className={`inline-flex shrink-0 ${size}`}>
      <BackControl className="auth-back-control" onClick={handleBack} disabled={disabled} size={size} iconSize={iconSize} />
    </span>
  );
}

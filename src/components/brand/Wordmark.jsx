import he from "@/components/i18n/locales/he";
import en from "@/components/i18n/locales/en";
import { LogoMark } from "./LogoMark";
import "./wordmark.css";

export function Wordmark({ language = "he", size = "md", layout = "horizontal", tone = "auto" }) {
  const english = language === "en";
  return (
    <span
      role="img"
      aria-label={english ? en.common.brandName : he.common.brandName}
      lang={english ? "en" : "he"}
      dir={english ? "ltr" : "rtl"}
      data-tone={tone}
      className={`sp-wordmark sp-wordmark--${layout} sp-wordmark--${size}`}
    >
      <span className="sp-wordmark__pair motion-safe:animate-[logo-enter_150ms_cubic-bezier(0.22,1,0.36,1)_backwards]" aria-hidden="true">
        <LogoMark className="sp-wordmark__emblem" />
        <span className="sp-wordmark__name" />
      </span>
    </span>
  );
}

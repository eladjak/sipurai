import StorybookArt from '@/components/storybook/StorybookArt';
import { Link } from "react-router-dom";
import { Wordmark } from "@/components/brand/Wordmark";
import { useI18n } from "@/components/i18n/i18nProvider";
import "@/styles/sp-tokens.css";
import "@/styles/sp-fonts.css";

export function AuthFrame({ children }) {
  const { isRTL, language, t } = useI18n();
  return (
    <main className="sp-shell storybook-auth" dir={isRTL ? "rtl" : "ltr"}>
      <div className="storybook-auth__spread">
        <div className="storybook-auth__cover">
          <div className="storybook-surface__copy">
            <Link to="/" className="inline-flex min-h-12 items-center rounded-[var(--sp-r-sm)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f5d5a2]">
              <Wordmark language={language === "english" || language === "en" ? "en" : "he"} layout="stacked" tone="dark" />
            </Link>
            <p className="mt-1 text-sm leading-snug text-[#fff0d5] sm:text-base">{t("auth.reassurance")}</p>
          </div>
          <StorybookArt scene="arrival" />
        </div>
        <div className="storybook-auth__panel">{children}</div>
      </div>
    </main>
  );
}

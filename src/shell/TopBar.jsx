import { Link } from "react-router-dom";
import { UserRound } from "lucide-react";
import { Wordmark } from "@/components/brand/Wordmark";
import { useI18n } from "@/components/i18n/i18nProvider";
import NavigationMenu from "./NavigationMenu";

export default function TopBar({ signedIn, standalone = false, legacy = false }) {
  const { t, language } = useI18n();
  const focus = "rounded-xl focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-sp-violet-500";
  return (
    <header className={`flex min-h-14 items-center gap-2 px-4 py-1.5 sm:px-6 ${standalone ? "mx-auto max-w-6xl" : ""}`}>
      <NavigationMenu signedIn={signedIn} legacy={legacy} />
      <Link to="/" aria-label={t("common.home")} className={`inline-flex min-h-11 items-center ${focus} ${standalone ? "" : "min-[960px]:hidden"}`}>
        <Wordmark language={language === "english" ? "en" : "he"} size="sm" layout="compact" tone="light" />
      </Link>
      {signedIn && (
        <Link to="/profile" aria-label={t("common.myProfile")} className={`ms-auto grid size-11 place-items-center bg-sp-gold-300 text-sp-night-700 ${focus}`}>
          <UserRound aria-hidden="true" size={21} />
        </Link>
      )}
    </header>
  );
}

import { Link } from "react-router-dom";
import { ArrowRight, UsersRound } from "lucide-react";
import { useI18n } from "@/components/i18n/i18nProvider";

export default function CharactersEntry({ to = "/heroes" }) {
  const { t } = useI18n();
  return (
    <Link to={to} className="mb-5 flex min-h-16 items-center gap-3 rounded-sp-md border border-sp-line bg-sp-card p-2.5 text-sp-ink-900 shadow-sp-1 hover:border-sp-violet-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sp-violet-700 sm:p-3">
      <img src="/images/spx/topics/fairy_tale.webp" alt="" width="48" height="48" className="size-12 shrink-0 rounded-sp-sm object-cover" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 font-sp-display font-semibold">
          <UsersRound size={16} aria-hidden="true" />{t("common.characters")}
        </span>
        <span className="block text-sm text-sp-ink-600">{t("characters.libraryDescription")}</span>
      </span>
      <ArrowRight size={20} aria-hidden="true" className="shrink-0 text-sp-violet-700 rtl:rotate-180" />
    </Link>
  );
}

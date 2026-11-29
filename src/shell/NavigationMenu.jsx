import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { NavLink, useLocation } from "react-router-dom";
import { Accessibility, BookOpen, House, LifeBuoy, Mail, Menu, PenLine, Settings, Sparkles, UserRound, UsersRound, X } from "lucide-react";
import { useI18n } from "@/components/i18n/i18nProvider";

export default function NavigationMenu({ signedIn, legacy = false }) {
  const { t, isRTL } = useI18n();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const trigger = useRef(null);
  useEffect(() => setOpen(false), [location.key]);

  const links = [
    { to: "/", label: t("common.home"), icon: House },
    ...(signedIn ? [
      { to: legacy ? "/BookWizard" : "/new", label: t("common.createBook"), icon: Sparkles },
      { to: legacy ? "/Library" : "/shelf", label: t("common.library"), icon: BookOpen },
      { to: legacy ? "/Characters" : "/heroes", label: t("common.characters"), icon: UsersRound },
      { to: "/BookCreation", label: t("common.advancedEditor"), icon: PenLine },
      { to: "/profile", label: t("common.myProfile"), icon: UserRound },
      { to: "/parents", label: t("common.settings"), icon: Settings },
    ] : []),
    { to: "/help", label: t("shell.help"), icon: LifeBuoy },
    { to: "/help/contact", label: t("common.contact"), icon: Mail },
    { to: "/help/accessibility", label: t("common.accessibilityStatement"), icon: Accessibility },
  ];
  const focus = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-sp-violet-700";

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger ref={trigger} className={`grid size-11 shrink-0 place-items-center rounded-xl text-sp-ink-900 hover:bg-sp-violet-100 ${focus}`} aria-label={t("nav.openMenu")}>
        <Menu size={24} aria-hidden="true" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[70] bg-black/55 motion-safe:animate-in motion-safe:fade-in-0" />
        <Dialog.Content
          dir={isRTL ? "rtl" : "ltr"}
          aria-describedby={undefined}
          onCloseAutoFocus={event => {
            if (trigger.current?.isConnected) return;
            const main = document.getElementById("main-content");
            if (main) {
              event.preventDefault();
              main.focus({ preventScroll: true });
            }
          }}
          className={`sp-shell fixed inset-y-0 start-0 z-[71] w-[min(21rem,calc(100%-3rem))] overflow-y-auto overscroll-contain border-e border-sp-line bg-sp-paper px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] text-sp-ink-900 shadow-xl outline-none motion-safe:animate-in motion-safe:duration-200 ${isRTL ? "motion-safe:slide-in-from-right" : "motion-safe:slide-in-from-left"}`}
        >
          <div className="mb-2 flex items-center justify-between gap-3 border-b border-sp-line pb-2">
            <Dialog.Title className="font-sp-display text-xl font-semibold">{t("shell.navigation")}</Dialog.Title>
            <Dialog.Close className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-sm hover:bg-sp-violet-100 ${focus}`}>
              <X size={19} aria-hidden="true" />
              {t("nav.closeMenu")}
            </Dialog.Close>
          </div>
          <nav aria-label={t("nav.primaryNavigation")} className="space-y-1">
            {links.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end
                onClick={() => setOpen(false)}
                className={({ isActive }) => `flex min-h-11 items-center gap-3 rounded-xl px-3 font-medium hover:bg-sp-violet-50 ${focus} ${isActive ? "bg-sp-violet-100 text-sp-violet-700" : ""}`}
              >
                <Icon size={20} aria-hidden="true" className="shrink-0" />
                {label}
              </NavLink>
            ))}
          </nav>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

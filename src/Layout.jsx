import { Wordmark } from "@/components/brand/Wordmark";

import { useState, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { useI18n } from "@/components/i18n/i18nProvider";
import CancelSubscriptionLink from "@/components/CancelSubscriptionLink";
import { useAuth } from "@/lib/AuthContext";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import useGamification from "@/hooks/useGamification";
import GamificationOverlay from "@/components/gamification/GamificationOverlay";
import NotificationBell from "@/components/social/NotificationBell";
import ErrorBoundary from "@/components/ErrorBoundary";
import NavigationMenu from "@/shell/NavigationMenu";
import InstallPrompt from "@/components/shared/InstallPrompt";

import {
  Settings,
  Home,
  Library,
  LogOut,
  User as UserIcon,
  Users2,
  Sparkles,
  PenTool,
  Globe,
  Mail,
  Accessibility
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";

/**
 * NavLink — Sidebar navigation item.
 * Defined outside Layout so React keeps the links mounted across Layout updates.
 * @param {{item: {href: string, label: string, pageName: string, icon: import('lucide-react').LucideIcon}, currentPath: string}} props
 */
function NavLink({ item, currentPath }) {
  const isActive = currentPath.toLowerCase() === item.href.toLowerCase();
  return (
    <Link
      to={item.href}
      aria-current={isActive ? 'page' : undefined}
      className={`relative flex min-h-12 items-center gap-3 rounded-xl px-4 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${isActive
        ? 'bg-[#e9dbc2] text-[#182638] dark:bg-[#354458] dark:text-[#fff4d7]'
        : 'text-slate-700 hover:bg-[#f0e4cf] dark:text-slate-200 dark:hover:bg-slate-700'}`}
    >
      <item.icon className="size-5 shrink-0" aria-hidden="true" />
      {item.label}
    </Link>
  );
}

export default function Layout({ children }) {
  const [darkMode, setDarkMode] = useState(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem("darkMode") === "true";
  });
  const location = useLocation();
  const { t: i18nT, isRTL: i18nIsRTL, language: i18nLanguage } = useI18n();
  // Use i18n context as single source of truth for language/RTL
  const currentLanguage = i18nLanguage;
  const isRTL = i18nIsRTL;
  const { logout: authLogout } = useAuth();
  const { user } = useCurrentUser();
  const gamification = useGamification();

  // Sync dark mode from user preferences
  useEffect(() => {
    try {
      const userDarkMode = user?.dark_mode;
      const storedDarkMode = localStorage.getItem("darkMode") === "true";
      const shouldUseDarkMode = userDarkMode ?? storedDarkMode;

      setDarkMode(shouldUseDarkMode);
      localStorage.setItem("darkMode", shouldUseDarkMode.toString());

      if (shouldUseDarkMode) {
        document.documentElement.classList.add("dark");
      } else {
        document.documentElement.classList.remove("dark");
      }
    } catch {
      const storedDarkMode = localStorage.getItem("darkMode") === "true";
      setDarkMode(storedDarkMode);
      if (storedDarkMode) {
        document.documentElement.classList.add("dark");
      }
    }
  }, [user]);

  // Sync dir attribute from i18n context (single source of truth)
  useEffect(() => {
    if (isRTL) {
      document.documentElement.dir = "rtl";
      document.body.classList.add("rtl");
      document.body.classList.remove("ltr");
    } else {
      document.documentElement.dir = "ltr";
      document.body.classList.remove("rtl");
      document.body.classList.add("ltr");
    }
  }, [isRTL]);

  const t = i18nT;

  const navItems = {
    main: [
      { href: "/", label: t("common.home"), icon: Home, pageName: "Home" },
    ],
    create: [
      { href: "/BookWizard", label: t("common.createBook"), icon: Sparkles, pageName: "BookWizard" },
      { href: "/BookCreation", label: t("common.advancedEditor"), icon: PenTool, pageName: "BookCreation" },
      { href: "/Characters", label: t("common.characters"), icon: Users2, pageName: "Characters" },
    ],
    mySpace: [
      { href: "/Library", label: t("common.library"), icon: Library, pageName: "Library" },
      { href: "/profile", label: t("common.myProfile"), icon: UserIcon, pageName: "Profile" },
    ],
    system: [
      { href: "/parents", label: t("common.settings"), icon: Settings, pageName: "Settings" },
      { href: "/help/contact", label: t("common.contact"), icon: Mail, pageName: "Contact" },
      { href: "/help/accessibility", label: t("common.accessibilityStatement"), icon: Accessibility, pageName: "Accessibility" }
    ]
  };

  const handleLogout = async () => {
    try {
      const currentPreferences = {
        language: currentLanguage,
        darkMode: darkMode
      };

      localStorage.setItem("lastUserPreferences", JSON.stringify(currentPreferences));
      // authLogout calls clerk.signOut() which properly ends the Clerk session
      authLogout(true);
    } catch (error) {
      // silently handled — fall back to a hard reload
      window.location.href = '/';
    }
  };

  // Map user font_size and text_density settings to Tailwind classes
  const fontSizeClass = {
    small: 'text-sm',
    medium: '',
    large: 'text-lg',
    'x-large': 'text-xl',
  }[user?.font_size] ?? '';

  const textDensityClass = {
    low: 'leading-relaxed space-y-3',
    medium: '',
    high: 'leading-tight space-y-1',
  }[user?.text_density] ?? '';

  return (
    <div className={`sp-shell min-h-screen w-full bg-[#f8f3e8] dark:bg-gray-900 text-gray-800 dark:text-gray-200 font-sans transition-colors duration-300 ${fontSizeClass} ${textDensityClass}`.trim()}>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:start-4 focus:z-50 focus:bg-purple-600 focus:text-white focus:px-4 focus:py-2 focus:rounded-lg"
      >
        {t("common.skipToMainContent")}
      </a>
      <div className="lg:ps-64">
        <aside className="fixed start-0 top-0 z-50 hidden h-dvh w-64 flex-col border-e border-[#e6d7b9] bg-[#fff9ec] dark:border-gray-700 dark:bg-[#1c2a3b] lg:flex">
          <div className="flex items-center px-4 py-5">
            <Link to="/" className="inline-flex min-h-12 items-center rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"><Wordmark language={currentLanguage === 'english' ? 'en' : 'he'} size="sm" /></Link>
          </div>

          <nav aria-label={t("nav.primaryNavigation")} className="flex-1 space-y-1 overflow-y-auto p-4">
            <div className="mb-6">
              <h2 className="px-4 text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                {t("common.main")}
              </h2>
              <div className="space-y-1">
                {navItems.main.map(item => <NavLink key={item.href} item={item} currentPath={location.pathname} />)}
              </div>
            </div>

            <div className="mb-6">
              <h2 className="px-4 text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                {t("common.create")}
              </h2>
              <div className="space-y-1">
                {navItems.create.map(item => <NavLink key={item.href} item={item} currentPath={location.pathname} />)}
              </div>
            </div>

            <div className="mb-6">
              <h2 className="px-4 text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                {t("common.mySpace")}
              </h2>
              <div className="space-y-1">
                {navItems.mySpace.map(item => <NavLink key={item.href} item={item} currentPath={location.pathname} />)}
              </div>
            </div>

            <div className="mb-6">
              <h2 className="px-4 text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                {t("common.system")}
              </h2>
              <div className="space-y-1">
                {navItems.system.map(item => <NavLink key={item.href} item={item} currentPath={location.pathname} />)}
              </div>
            </div>
          </nav>

          <div className="p-4 border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50">
            <Link to="/profile" className="w-full">
              <div className={`flex items-center gap-3 p-2 hover:bg-gray-100 dark:hover:bg-gray-700/50 rounded-lg transition-colors`}>
                <Avatar className="h-10 w-10 border-2 border-white dark:border-gray-700 shadow-md">
                  {user?.avatar_url ? (
                    <AvatarImage src={user.avatar_url} alt={user.full_name} />
                  ) : (
                    <AvatarFallback className="bg-gradient-to-br from-purple-500 to-indigo-500 text-white">
                      {user?.full_name?.charAt(0) || "G"}
                    </AvatarFallback>
                  )}
                </Avatar>
                <div className={`flex-1 min-w-0`}>
                  <p className="font-medium text-gray-900 dark:text-gray-100 truncate">
                    {user?.full_name || t("common.guest")}
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                    {user?.email ? <bdi dir="ltr">{user.email}</bdi> : t("common.myProfile")}
                  </p>
                </div>
              </div>
            </Link>

            <div className="space-y-1 mt-4">
              <Link to="/welcome" className="w-full">
                <Button
                  variant="ghost"
                  className={`w-full justify-start py-5 px-4 rounded-xl hover:bg-purple-50 dark:hover:bg-purple-900/20 text-gray-500 dark:text-gray-400 hover:text-purple-600 dark:hover:text-purple-300`}
                >
                  <Globe className={`h-4 w-4 me-3 opacity-70`} />
                  <span className="text-sm">{t("spxLibrary.about")}</span>
                </Button>
              </Link>

              <Button
                variant="ghost"
                className={`w-full justify-start py-5 px-4 rounded-xl text-red-500 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20`}
                onClick={handleLogout}
              >
                <LogOut className={`h-5 w-5 me-3`} />
                {t("common.logout")}
              </Button>
            </div>
          </div>
        </aside>

        <div>
          <div className={`lg:hidden fixed top-0 inset-x-0 z-40 h-16 bg-white/95 dark:bg-gray-800/95 backdrop-blur-md border-b border-gray-200/80 dark:border-gray-700/80 shadow-sm`}>
            <div className="px-4 h-full flex items-center justify-between" dir={isRTL ? "rtl" : "ltr"}>
              <NavigationMenu signedIn legacy />

              <Link to="/" className="inline-flex min-h-12 items-center rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"><Wordmark language={currentLanguage === 'english' ? 'en' : 'he'} size="sm" layout="compact" /></Link>

              <div className="flex items-center gap-1">
                <NotificationBell />
                <Link to="/profile" aria-label={t("common.myProfile")}>
                  <Avatar className="h-10 w-10 border-2 border-white dark:border-gray-700 shadow-sm hover:shadow-md transition-shadow">
                    {user?.avatar_url ? (
                      <AvatarImage src={user.avatar_url} alt={user.full_name} />
                    ) : (
                      <AvatarFallback className="bg-gradient-to-br from-purple-500 to-indigo-500 text-white">
                        {user?.full_name?.charAt(0) || "G"}
                      </AvatarFallback>
                    )}
                  </Avatar>
                </Link>
              </div>
            </div>
          </div>

          <div className={`min-h-screen pt-16 lg:pt-0`}>
            <main id="main-content" tabIndex={-1} className="p-4">
              <ErrorBoundary>
                {children}
              </ErrorBoundary>
            </main>
            <footer className="px-4 pb-6 pt-2 text-center text-sm text-gray-500">
              <CancelSubscriptionLink />
            </footer>
          </div>
        </div>
      </div>

      {/* Global gamification celebrations - available on all pages */}
      <GamificationOverlay
        pendingCelebrations={gamification.pendingCelebrations}
        onDismiss={gamification.dismissCelebration}
        isRTL={isRTL}
        isHebrew={currentLanguage === "hebrew"}
        isYiddish={currentLanguage === "yiddish"}
      />

      <InstallPrompt />
    </div>
  );
}

import { Wordmark } from "@/components/brand/Wordmark";

import { useState, useEffect, useRef, useCallback } from "react";
import { Link, useLocation } from "react-router-dom";
import { createPageUrl } from "@/utils";
import { useI18n } from "@/components/i18n/i18nProvider";
import CancelSubscriptionLink from "@/components/CancelSubscriptionLink";
import { useAuth } from "@/lib/AuthContext";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import useGamification from "@/hooks/useGamification";
import GamificationOverlay from "@/components/gamification/GamificationOverlay";
import NotificationBell from "@/components/social/NotificationBell";
import ErrorBoundary from "@/components/ErrorBoundary";
import InstallPrompt from "@/components/shared/InstallPrompt";

import {
  Settings,
  Home,
  Menu,
  X,
  Library,
  LogOut,
  Users,
  User as UserIcon,
  Users2,
  Trophy,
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
      to={createPageUrl(item.pageName)}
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

export default function Layout({ children, currentPageName }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const menuButton = useRef(null);
  const closeMenuButton = useRef(null);
  const appContent = useRef(null);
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

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  const closeMenu = useCallback(() => {
    if (appContent.current) appContent.current.inert = false;
    setSidebarOpen(false);
    menuButton.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const content = appContent.current;
    if (!sidebarOpen || !content) return;
    const desktop = window.matchMedia('(min-width: 1024px)');
    const leaveMobile = () => {
      if (desktop.matches) setSidebarOpen(false);
    };
    leaveMobile();
    if (desktop.matches) return;
    content.inert = true;
    const focusClose = requestAnimationFrame(() => closeMenuButton.current?.focus({ preventScroll: true }));
    const dismissOnEscape = event => {
      if (event.key === 'Escape') closeMenu();
    };
    document.addEventListener('keydown', dismissOnEscape);
    desktop.addEventListener('change', leaveMobile);
    return () => {
      content.inert = false;
      cancelAnimationFrame(focusClose);
      document.removeEventListener('keydown', dismissOnEscape);
      desktop.removeEventListener('change', leaveMobile);
    };
  }, [closeMenu, sidebarOpen]);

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
      { href: "/Profile", label: t("common.myProfile"), icon: UserIcon, pageName: "Profile" },
    ],
    community: [
      { href: "/Community", label: t("common.community"), icon: Users, pageName: "Community" },
      { href: "/Leaderboard", label: t("common.leaderboard"), icon: Trophy, pageName: "Leaderboard" },
    ],
    system: [
      { href: "/Settings", label: t("common.settings"), icon: Settings, pageName: "Settings" },
      { href: "/Contact", label: t("common.contact"), icon: Mail, pageName: "Contact" },
      { href: "/Accessibility", label: t("common.accessibilityStatement"), icon: Accessibility, pageName: "Accessibility" }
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

  const getLocalizedPageName = (pageName) => {
    const localized = i18nT(`pageTitles.${pageName}`);
    return localized !== `pageTitles.${pageName}` ? localized : pageName;
  };

  const getCurrentPageFromPath = () => {
    const path = location.pathname;
    if (path === "/" || path === "") return "Home";

    const pagePath = path.split("?")[0];
    const pageName = pagePath.replace(/^\/+/, "");
    switch (pageName.toLowerCase()) {
      case "library": return "Library";
      case "community": return "Community";
      case "profile": return "Profile";
      case "characters": return "Characters";
      case "leaderboard": return "Leaderboard";
      case "bookwizard": return "BookWizard";
      case "bookcreation": return "BookCreation";
      case "settings": return "Settings";
      default: return pageName.charAt(0).toUpperCase() + pageName.slice(1);
    }
  };

  const displayPageName = getLocalizedPageName(currentPageName || getCurrentPageFromPath());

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
    <div className={`min-h-screen w-full bg-[#f8f3e8] dark:bg-gray-900 text-gray-800 dark:text-gray-200 font-sans transition-colors duration-300 ${fontSizeClass} ${textDensityClass}`.trim()}>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:bg-purple-600 focus:text-white focus:px-4 focus:py-2 focus:rounded-lg"
      >
        {t("common.skipToMainContent")}
      </a>
      <div className="lg:ps-64">
        <aside
          id="legacy-sidebar"
          className={`fixed start-0 top-0 border-e h-full w-64 bg-[#fff9ec] dark:bg-[#1c2a3b] border-[#e6d7b9] dark:border-gray-700 flex flex-col duration-300 motion-reduce:transition-none z-50 ${sidebarOpen ? 'translate-x-0 transition-transform' : `invisible transition-[transform,visibility] ${isRTL ? 'translate-x-full' : '-translate-x-full'}`} lg:visible lg:translate-x-0`}>
          <div className="storybook-banner storybook-banner--library flex items-center justify-between gap-2 px-4 py-5">
            <Link to="/" className="inline-flex min-h-12 items-center rounded-xl bg-[#f8f1e3] px-2 text-[#202b3c] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"><Wordmark language={currentLanguage === 'english' ? 'en' : 'he'} size="sm" /></Link>
            <Button
              variant="ghost"
              size="icon"
              ref={closeMenuButton}
              className="lg:hidden size-11 shrink-0 rounded-full bg-[#fff7e6] text-[#202b3c] hover:bg-[#ffebc6]"
              onClick={closeMenu}
              aria-label={t("nav.closeMenu")}
            >
              <X className="size-5" aria-hidden="true" />
            </Button>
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
                {t("common.communitySection")}
              </h2>
              <div className="space-y-1">
                {navItems.community.map(item => <NavLink key={item.href} item={item} currentPath={location.pathname} />)}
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
            <Link to={createPageUrl("Profile")} className="w-full">
              <div className={`flex items-center gap-3 p-2 hover:bg-gray-100 dark:hover:bg-gray-700/50 rounded-lg transition-colors ${isRTL ? 'flex-row-reverse' : ''}`}>
                <Avatar className="h-10 w-10 border-2 border-white dark:border-gray-700 shadow-md">
                  {user?.avatar_url ? (
                    <AvatarImage src={user.avatar_url} alt={user.full_name} />
                  ) : (
                    <AvatarFallback className="bg-gradient-to-br from-purple-500 to-indigo-500 text-white">
                      {user?.full_name?.charAt(0) || "G"}
                    </AvatarFallback>
                  )}
                </Avatar>
                <div className={`flex-1 min-w-0 ${isRTL ? 'text-right' : ''}`}>
                  <p className="font-medium text-gray-900 dark:text-gray-100 truncate">
                    {user?.full_name || t("common.guest")}
                  </p>
                  <p className="text-sm text-gray-500 dark:text-gray-400 truncate">
                    {t("common.myProfile")}
                  </p>
                </div>
              </div>
            </Link>

            <div className="space-y-1 mt-4">
              <Link to="/welcome" className="w-full">
                <Button
                  variant="ghost"
                  className={`w-full ${isRTL ? 'justify-end flex-row-reverse' : 'justify-start'} py-5 px-4 rounded-xl hover:bg-purple-50 dark:hover:bg-purple-900/20 text-gray-500 dark:text-gray-400 hover:text-purple-600 dark:hover:text-purple-300`}
                >
                  <Globe className={`h-4 w-4 ${isRTL ? 'ms-3' : 'me-3'} opacity-70`} />
                  <span className="text-sm">{t("spxLibrary.about")}</span>
                </Button>
              </Link>

              <Button
                variant="ghost"
                className={`w-full ${isRTL ? 'justify-end flex-row-reverse' : 'justify-start'} py-5 px-4 rounded-xl text-red-500 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20`}
                onClick={handleLogout}
              >
                <LogOut className={`h-5 w-5 ${isRTL ? 'ms-3' : 'me-3'}`} />
                {t("common.logout")}
              </Button>
            </div>
          </div>
        </aside>

        <div ref={appContent}>
          <div className={`lg:hidden fixed top-0 inset-x-0 z-40 h-16 bg-white/95 dark:bg-gray-800/95 backdrop-blur-md border-b border-gray-200/80 dark:border-gray-700/80 shadow-sm`}>
            <div className="px-4 h-full flex items-center justify-between" dir={isRTL ? "rtl" : "ltr"}>
              <Button
                variant="ghost"
                size="icon"
                className="h-11 w-11 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-full"
                ref={menuButton}
                onClick={() => setSidebarOpen(true)}
                aria-label={t("nav.openMenu")}
                aria-controls="legacy-sidebar"
                aria-expanded={sidebarOpen}
              >
                <Menu className="h-5 w-5 dark:text-gray-300" />
              </Button>

              <Link to="/" className="inline-flex min-h-12 items-center rounded-xl bg-[#f8f1e3] px-2 text-[#202b3c] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"><Wordmark language={currentLanguage === 'english' ? 'en' : 'he'} size="sm" /></Link>

              <div className="flex items-center gap-1">
                <NotificationBell />
                <Link to={createPageUrl("Settings")} aria-label={t("common.settings")}>
                  <Button variant="ghost" size="icon" className="h-10 w-10 rounded-full hover:bg-gray-100 dark:hover:bg-gray-700">
                    <Settings className="h-5 w-5 text-gray-500 dark:text-gray-400" />
                  </Button>
                </Link>
                <Link to={createPageUrl("Profile")} aria-label="View profile">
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
            <main id="main-content" className="p-4">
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

      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm lg:hidden"
          onClick={closeMenu}
          role="presentation"
          aria-hidden="true"
        />
      )}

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

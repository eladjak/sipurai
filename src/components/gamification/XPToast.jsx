import React, { useEffect } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { Star, Zap } from "lucide-react";
import { useI18n } from "@/components/i18n/i18nProvider";

/**
 * XPToast - Floating +XP announcement at the bottom edge of the viewport.
 * Positioned above the bottom safe area with pointer-events-none so it never
 * covers the book cover, headline, or interactive buttons.
 */
const XPToast = React.memo(function XPToast({
  celebration,
  onDismiss
}) {
  const { t } = useI18n();
  const prefersReduced = useReducedMotion();
  const isActive = Boolean(celebration && celebration.type === "xp");

  useEffect(() => {
    if (!isActive || !onDismiss) return undefined;
    const timer = setTimeout(onDismiss, 2500);
    return () => clearTimeout(timer);
  }, [isActive, celebration, onDismiss]);

  if (!isActive) return null;

  const eventLabels = {
    book_created: t("xpToast.bookCreated"),
    book_read: t("xpToast.bookRead"),
    page_edited: t("xpToast.pageEdited"),
    character_created: t("xpToast.characterCreated"),
    community_share: t("xpToast.communityShare"),
    streak_day: t("xpToast.streakDay"),
    book_completed: t("xpToast.bookCompleted"),
    first_login: t("xpToast.firstLogin"),
  };
  const eventLabel = Object.hasOwn(eventLabels, celebration.eventType)
    ? eventLabels[celebration.eventType]
    : "";

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom,0px)+1rem)] z-40 flex justify-center px-4 pointer-events-none"
    >
      <AnimatePresence>
        <motion.div
          key={`${celebration.eventType || "xp"}-${celebration.amount}`}
          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 20 }}
          animate={prefersReduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
          exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
          transition={prefersReduced ? { duration: 0.01 } : { duration: 0.2, ease: "easeOut" }}
          className="pointer-events-none max-w-xs"
        >
          <div className="bg-[#fffbf0] dark:bg-[#151a39] rounded-xl shadow-lg border border-[#d9c6a7] dark:border-[#e7b249]/40 px-4 py-2.5 flex items-center gap-3">
            <div className="flex-shrink-0 w-9 h-9 rounded-full bg-[#151a39] dark:bg-[#e7b249] flex items-center justify-center">
              <Zap className="h-4 w-4 text-[#e7b249] dark:text-[#151a39]" aria-hidden="true" />
            </div>

            <div>
              {eventLabel && (
                <p className="text-xs text-[#784b0f] dark:text-[#fff0d5]">{eventLabel}</p>
              )}
              <p className="text-base font-bold text-[#151a39] dark:text-[#fff7e6]">
                +{celebration.amount} XP
              </p>
            </div>

            <motion.div
              animate={prefersReduced ? undefined : { rotate: [0, 15, -15, 0] }}
              transition={prefersReduced ? { duration: 0.01 } : { repeat: 2, duration: 0.3 }}
            >
              <Star className="h-4 w-4 text-[#d99b26] dark:text-[#e7b249]" aria-hidden="true" />
            </motion.div>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
});

export default XPToast;

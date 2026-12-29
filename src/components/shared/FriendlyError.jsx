import { CONTACT_EMAIL } from '@/data/privacyPolicyContent';
import React from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { RefreshCw, ArrowLeft } from "lucide-react";
import { useI18n } from "@/components/i18n/i18nProvider";

/**
 * FriendlyError - A child-friendly error display with one of the story friends.
 * Shows a friendly message with retry and go-back buttons.
 */
export default function FriendlyError({ title, message, onRetry, onGoBack, isRTL }) {
  const { t } = useI18n();

  return (
    <motion.div
      className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center"
      dir={isRTL ? "rtl" : "ltr"}
      role="alert"
      aria-live="assertive"
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.3 }}
    >
      <img src="/images/spx/characters/invisible_friend.webp" alt="" width="176" height="174"
        className="mb-6 w-44 rounded-3xl border-4 border-[#fff8e9] object-cover shadow-md dark:border-white/15" />

      {/* Title */}
      <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
        {title || t("legal.errorTitle")}
      </h2>

      {/* Message */}
      <p className="text-gray-600 dark:text-gray-400 text-lg mb-8 max-w-md">
        {message || t("legal.errorDescription")}
      </p>

      {/* Action buttons */}
      <div className="flex flex-wrap justify-center gap-3">
        {onRetry && (
          <Button
            onClick={onRetry}
            className="bg-[#151a39] text-[#fff7e6] hover:bg-[#2b3158] gap-2 min-h-11"
            aria-label={t("legal.retry")}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            {t("legal.retry")}
          </Button>
        )}
        {onGoBack && (
          <Button
            variant="outline"
            onClick={onGoBack}
            className="gap-2 min-h-11"
            aria-label={t("legal.back")}
          >
            <ArrowLeft className={`h-4 w-4 ${isRTL ? "rotate-180" : ""}`} aria-hidden="true" />
            {t("legal.back")}
          </Button>
        )}
      </div>
      <p className="mt-6 text-sm text-gray-600 dark:text-gray-300">
        {t("legal.help")}{" "}
        <a className="inline-flex min-h-11 items-center underline" dir="ltr" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
      </p>
    </motion.div>
  );
}

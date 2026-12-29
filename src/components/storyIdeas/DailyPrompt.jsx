import { Lightbulb, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/components/i18n/i18nProvider";

export default function DailyPrompt({
  prompt,
  onUse,
  onDismiss,
  onRefresh,
}) {
  const { t, isRTL } = useI18n();

  if (!prompt) return null;

  return (
    <Card className="bg-[#fffbf0] border-[#e6dac4] dark:bg-[#151a39] dark:border-white/10 mb-6 rounded-2xl">
      <CardHeader>
        {/* Title row with refresh button — positioned at the logical end (right in LTR, left in RTL) */}
        <div className="flex items-center justify-between" dir={isRTL ? "rtl" : "ltr"}>
          <CardTitle className="text-amber-800 dark:text-amber-300 flex items-center gap-2">
            <Lightbulb className="h-5 w-5 text-amber-500" aria-hidden="true" />
            {t("dailyPrompt.title")}
          </CardTitle>
          {onRefresh && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onRefresh}
              className="min-h-11 min-w-11 text-amber-700 hover:text-amber-900 hover:bg-amber-100"
              aria-label={t("dailyPrompt.refreshAriaLabel")}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
        </div>
        <p className="text-amber-700 dark:text-amber-400 text-sm">{t("dailyPrompt.subtitle")}</p>
      </CardHeader>
      <CardContent>
        <div className="mb-4" dir={isRTL ? "rtl" : "ltr"}>
          <h4 className="font-medium text-amber-800 dark:text-amber-300">{prompt.title}</h4>
          <p className="text-amber-700 dark:text-amber-400 mt-1">{prompt.description}</p>
        </div>
        <div className={`flex gap-2 ${isRTL ? "flex-row-reverse justify-end" : ""}`}>
          <Button
            className="min-h-11 bg-[#e7b249] hover:bg-[#d99b26] text-[#151a39] font-semibold border border-[#c9922b] rounded-xl"
            onClick={onUse}
          >
            <Lightbulb className={`h-4 w-4 ${isRTL ? "ms-2" : "me-2"}`} />
            {t("dailyPrompt.use")}
          </Button>
          <Button
            variant="outline"
            className="min-h-11 border-[#d9c6a7] text-[#784b0f] hover:bg-[#fff7e6] dark:border-white/15 dark:text-[#fff7e6] dark:hover:bg-[#1d234a] rounded-xl"
            onClick={onDismiss}
          >
            {t("dailyPrompt.dismiss")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
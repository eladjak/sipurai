import { useId } from "react";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useI18n } from "@/components/i18n/i18nProvider";
import "@/styles/sp-tokens.css";
import "@/styles/sp-fonts.css";

const PATTERNS = ["aabb", "abab", "abcb", "abba", "monorhyme"];

export default function RhymeOptions({ rhymeSettings, setRhymeSettings, patternOnly = false }) {
  const { t, isRTL } = useI18n();
  const patternId = useId();
  const pattern = PATTERNS.includes(rhymeSettings?.pattern) ? rhymeSettings.pattern : "aabb";

  const names = {
    aabb: t("rhyme.pattern.aabb"),
    abab: t("rhyme.pattern.abab"),
    abcb: t("rhyme.pattern.abcb"),
    abba: t("rhyme.pattern.abba"),
    monorhyme: t("rhyme.pattern.monorhyme"),
  };
  const hints = {
    aabb: t("spxWizard.rhymePatternHint.aabb"),
    abab: t("spxWizard.rhymePatternHint.abab"),
    abcb: t("spxWizard.rhymePatternHint.abcb"),
    abba: t("spxWizard.rhymePatternHint.abba"),
    monorhyme: t("spxWizard.rhymePatternHint.monorhyme"),
  };
  const samples = {
    aabb: t("spxWizard.rhymeSampleShort.aabb"),
    abab: t("spxWizard.rhymeSampleShort.abab"),
    abcb: t("spxWizard.rhymeSampleShort.abcb"),
    abba: t("spxWizard.rhymeSampleShort.abba"),
    monorhyme: t("spxWizard.rhymeSampleShort.monorhyme"),
  };
  const hint = patternOnly ? hints[pattern] : "";
  const shortSample = patternOnly ? samples[pattern] : "";

  const handleChange = (field, value) => {
    setRhymeSettings((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const focusRing =
    "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36] dark:focus-visible:outline-[#f5d5a2]";

  return (
    <div className="space-y-3.5 text-sp-ink-900 dark:text-[#fff7e6]" dir={isRTL ? "rtl" : "ltr"}>
      <div className="space-y-2">
        <Label htmlFor={patternId} className="text-sm font-semibold text-sp-ink-900 dark:text-[#fff7e6]">
          {t("rhyme.pattern.label")}
        </Label>
        <Select
          value={pattern}
          onValueChange={(value) => handleChange("pattern", value)}
        >
          <SelectTrigger
            id={patternId}
            className={`min-h-11 rounded-sp-sm border-[#d9c6a7] bg-sp-paper dark:border-white/15 dark:bg-sp-night-900/60 ${focusRing}`}
            aria-describedby={patternOnly ? `${patternId}-hint` : undefined}
          >
            <SelectValue placeholder={t("rhyme.pattern.label")} />
          </SelectTrigger>
          <SelectContent>
            {PATTERNS.map((id) => (
              <SelectItem key={id} value={id}>
                {names[id]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {patternOnly ? (
        <div className="space-y-2.5">
          {hint && (
            <p id={`${patternId}-hint`} className="text-sm text-sp-ink-600 dark:text-sp-on-night-muted">
              {hint}
            </p>
          )}
          {shortSample && (
            <blockquote
              aria-label={t("spxWizard.rhymeSampleTitle")}
              className="rounded-sp-sm border border-[#e6dac4] border-s-4 border-s-[#d9b46c] bg-[#fffbf0] px-3.5 py-2.5 dark:border-white/10 dark:border-s-[#f5d5a2] dark:bg-sp-night-900/70"
            >
              <p className="text-xs font-semibold text-[#8a5a1e] dark:text-[#f5d5a2] mb-1">
                {t("spxWizard.rhymeSampleTitle")}
              </p>
              <p
                className="font-sp-display text-sm sm:text-base leading-relaxed whitespace-pre-line text-sp-ink-900 dark:text-[#fff7e6]"
                dir="auto"
              >
                {shortSample}
              </p>
            </blockquote>
          )}
        </div>
      ) : (
        <>
          <div className="space-y-2">
            <Label htmlFor="rhymeMeter" className="text-sm font-semibold">
              {t("rhyme.meter.label")}
            </Label>
            <Select
              id="rhymeMeter"
              value={rhymeSettings.meter}
              onValueChange={(value) => handleChange("meter", value)}
            >
              <SelectTrigger className={`min-h-11 rounded-sp-sm border-[#d9c6a7] bg-sp-paper dark:border-white/15 dark:bg-sp-night-900/60 ${focusRing}`}>
                <SelectValue placeholder={t("rhyme.meter.label")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="iambic">{t("rhyme.meter.iambic")}</SelectItem>
                <SelectItem value="trochaic">{t("rhyme.meter.trochaic")}</SelectItem>
                <SelectItem value="anapestic">{t("rhyme.meter.anapestic")}</SelectItem>
                <SelectItem value="dactylic">{t("rhyme.meter.dactylic")}</SelectItem>
                <SelectItem value="free">{t("rhyme.meter.free")}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between">
              <Label htmlFor="complexity" className="text-sm font-semibold">
                {t("rhyme.complexity.label")}
              </Label>
              <span className="text-sm text-sp-ink-500 dark:text-sp-on-night-muted">
                {rhymeSettings.complexity === "simple"
                  ? t("rhyme.complexity.simple")
                  : rhymeSettings.complexity === "moderate"
                    ? t("rhyme.complexity.moderate")
                    : t("rhyme.complexity.complex")}
              </span>
            </div>
            <Select
              id="complexity"
              value={rhymeSettings.complexity}
              onValueChange={(value) => handleChange("complexity", value)}
            >
              <SelectTrigger className={`min-h-11 rounded-sp-sm border-[#d9c6a7] bg-sp-paper dark:border-white/15 dark:bg-sp-night-900/60 ${focusRing}`}>
                <SelectValue placeholder={t("rhyme.complexity.label")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="simple">{t("rhyme.complexity.simple")}</SelectItem>
                <SelectItem value="moderate">{t("rhyme.complexity.moderate")}</SelectItem>
                <SelectItem value="complex">{t("rhyme.complexity.complex")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </>
      )}
    </div>
  );
}

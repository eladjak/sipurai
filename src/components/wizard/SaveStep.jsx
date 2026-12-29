import { PRINT_PRESETS } from "@/lib/printSpec";
import { pageCountFor } from "@/lib/bookRecipe";
import { motion, useReducedMotion } from "framer-motion";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Sparkles, Loader2, Pencil } from "lucide-react";
import { useI18n } from "@/components/i18n/i18nProvider";
import { artStyleLabel } from "./PreviewEditStep";
import { TOPIC_CARDS, getTopicLabel } from "./TopicStep";
import "@/styles/sp-tokens.css";
import "@/styles/sp-fonts.css";

const MAGIC_LABEL_STEPS = [
  { at: 5, key: "magicLabels.step1" },
  { at: 10, key: "magicLabels.step2" },
  { at: 20, key: "magicLabels.step3" },
  { at: 35, key: "magicLabels.step4" },
  { at: 50, key: "magicLabels.step5" },
  { at: 70, key: "magicLabels.step6" },
  { at: 85, key: "magicLabels.step7" },
  { at: 95, key: "magicLabels.step8" },
];

function getMagicLabel(percent, t) {
  let activeKey = MAGIC_LABEL_STEPS[0].key;
  for (const entry of MAGIC_LABEL_STEPS) {
    if (percent >= entry.at) activeKey = entry.key;
  }
  return t(activeKey);
}

function resolveAgeLabel(ageRange, t) {
  const keyMap = {
    "3-5": "wizard.preview.age3to5",
    "5-7": "wizard.preview.age5to7",
    "7-10": "wizard.preview.age7to10",
    "10-12": "wizard.preview.age10to12",
  };
  const key = keyMap[ageRange || "5-7"];
  if (!key) return ageRange || "5-7";
  const translated = t(key);
  return translated && translated !== key ? translated : ageRange || "5-7";
}

function safeT(t, key, fallback, vars) {
  const value = t(key, vars);
  return value && value !== key ? value : fallback;
}

/**
 * SaveStep - Final step before book creation.
 * A book cover resting on a night table, a concise line of choices with
 * "change" links back to each step, and one large gold button.
 */
export default function SaveStep({
  bookData,
  selectedCharacters,
  selectedTopic,
  isCreating,
  onCreateBook,
  onGoToStep,
  creationProgress,
  isRTL,
}) {
  const { t } = useI18n();
  const prefersReduced = useReducedMotion();

  const size =
    PRINT_PRESETS.find((item) => item.id === (bookData.print_size || "square-220")) ||
    PRINT_PRESETS[0];

  const topicValue =
    selectedTopic === "custom"
      ? t("wizard.topic.customIdeaShort")
      : TOPIC_CARDS.some((topic) => topic.id === selectedTopic)
        ? getTopicLabel(TOPIC_CARDS.find((topic) => topic.id === selectedTopic), t)
        : t("wizard.save.notSelected");

  const heroValue =
    selectedCharacters.length > 0
      ? selectedCharacters.map((c) => c.name).join(", ")
      : t("wizard.save.noneSelected");

  const lengthLabel =
    bookData.length === "short"
      ? t("wizard.preview.lengthShort")
      : bookData.length === "long"
        ? t("wizard.preview.lengthLong")
        : t("wizard.preview.lengthMedium");

  const styleValue = artStyleLabel(bookData.art_style || "disney", t);
  const ageValue = resolveAgeLabel(bookData.age_range, t);
  const pagesCount = pageCountFor(bookData.length);
  const sizeText = safeT(
    t,
    "spxWizard.save.sizeValue",
    `${size.widthMm / 10}×${size.heightMm / 10} ${isRTL ? "ס״מ" : "cm"} · ${pagesCount}`,
    { width: size.widthMm / 10, height: size.heightMm / 10, pages: pagesCount }
  );

  const changeWord = safeT(t, "spxWizard.save.change", isRTL ? "שינוי" : "Change");

  // Wizard step indices: 0 topic · 1 characters · 2 structure · 3 preview · 4 size · 5 save
  const detailItems = [
    { key: "hero", label: safeT(t, "spxWizard.save.heroLabel", t("wizard.save.characters")), value: heroValue, step: 1 },
    { key: "age", label: safeT(t, "spxWizard.save.ageLabel", isRTL ? "גיל" : "Age"), value: ageValue, step: 3 },
    { key: "length", label: safeT(t, "spxWizard.save.lengthLabel", t("wizard.save.length")), value: `${lengthLabel} (${sizeText})`, step: 3 },
    { key: "topic", label: safeT(t, "spxWizard.save.topicLabel", t("wizard.save.topic")), value: topicValue, step: 0 },
    { key: "style", label: safeT(t, "spxWizard.save.styleLabel", t("wizard.save.artStyle")), value: styleValue, step: 3 },
  ];

  const magicLabel = creationProgress ? getMagicLabel(creationProgress.percent, t) : null;
  const focusRing =
    "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36] dark:focus-visible:outline-[#f5d5a2]";

  return (
    <div className="sp-shell font-sp-body space-y-6 text-sp-ink-900 dark:text-[#fff7e6]" dir={isRTL ? "rtl" : "ltr"}>
      {/* Header */}
      <div className="text-center">
        <h2 className="font-sp-display text-2xl md:text-3xl font-bold text-sp-ink-900 dark:text-[#fff7e6] mb-1.5">
          {t("wizard.save.title")}
        </h2>
        <p className="text-sp-ink-600 dark:text-sp-on-night-muted text-base">
          {t("wizard.save.subtitle")}
        </p>
      </div>

      {/* Book cover lying on a warm night table */}
      <div className="relative overflow-hidden rounded-sp-lg border border-[#2b3158] bg-[#151a39] px-5 pt-7 pb-8 sm:px-8 sm:pt-9 sm:pb-10 shadow-sp-2">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 75% 55% at 50% 8%, rgba(245, 213, 162, 0.18), transparent 70%)",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-[#2a1f18]/80 border-t border-[#f5d5a2]/15"
        />

        <motion.div
          initial={prefersReduced ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: prefersReduced ? 0 : 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="relative mx-auto w-full max-w-sm"
        >
          <div className="relative overflow-hidden rounded-sp-md border border-[#f5d5a2]/30 border-s-4 border-s-[#d9b46c] bg-[#1d234a] shadow-[0_18px_36px_rgba(7,9,24,0.65)]">
            <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#232a54]">
              <img
                src={`/images/spx/styles/${bookData.art_style || "disney"}.webp`}
                alt=""
                aria-hidden="true"
                className="h-full w-full object-cover"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#1d234a] to-transparent"
              />
            </div>
            <div className="px-5 pt-3 pb-5 text-center space-y-1.5">
              <p className="font-sp-display text-xl sm:text-2xl font-bold leading-snug text-[#fff7e6] break-words">
                {bookData.title || t("wizard.save.autoGenerated")}
              </p>
              <p className="text-xs font-medium tracking-wide text-[#f5d5a2]">
                {styleValue}
              </p>
            </div>
          </div>
        </motion.div>
      </div>

      {/* Short details line under the cover, each with "change" */}
      <div className="rounded-sp-md border border-[#e6dac4] bg-[#fffbf0] px-4 py-3.5 shadow-sp-1 dark:border-white/10 dark:bg-sp-night-800">
        <dl className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2.5 text-sm">
          {detailItems.map((item) => (
            <div
              key={item.key}
              className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full"
            >
              <dt className="text-sp-ink-500 dark:text-sp-on-night-muted font-medium">
                {item.label}:
              </dt>
              <dd className="font-semibold text-sp-ink-900 dark:text-[#fff7e6] break-words">
                {item.value}
              </dd>
              {onGoToStep && (
                <button
                  type="button"
                  disabled={isCreating}
                  onClick={() => onGoToStep(item.step)}
                  aria-label={safeT(
                    t,
                    "spxWizard.save.changeField",
                    `${changeWord} ${item.label}`,
                    { field: item.label }
                  )}
                  className={`inline-flex min-h-9 items-center gap-1 rounded-sp-pill px-2.5 text-xs font-semibold text-[#8a5a1e] hover:bg-[#fef3c7] hover:text-[#5c390b] disabled:opacity-40 dark:text-[#f5d5a2] dark:hover:bg-sp-night-700 ${focusRing}`}
                >
                  <Pencil className="h-3 w-3" aria-hidden="true" />
                  <span>{changeWord}</span>
                </button>
              )}
            </div>
          ))}
        </dl>
      </div>

      {/* One large gold button */}
      <div className="mx-auto max-w-md">
        <Button
          type="button"
          onClick={onCreateBook}
          disabled={isCreating}
          aria-label={t("wizard.nav.createBook")}
          className={`w-full min-h-14 sm:min-h-16 px-6 rounded-sp-md font-sp-display text-lg sm:text-xl font-bold bg-[#e7b249] hover:bg-[#d99b26] active:scale-[0.99] text-[#151a39] border border-[#c9922b] shadow-sp-2 gap-3 disabled:opacity-60 motion-safe:transition-colors ${focusRing}`}
        >
          {isCreating ? (
            <Loader2 className="h-6 w-6 animate-spin shrink-0" aria-hidden="true" />
          ) : (
            <Sparkles className="h-6 w-6 shrink-0" aria-hidden="true" />
          )}
          <span>
            {isCreating ? t("wizard.nav.generating") : t("wizard.nav.createBook")}
          </span>
        </Button>
      </div>

      {/* Generation Progress */}
      {isCreating && creationProgress && (
        <Card className="rounded-sp-md border border-[#e6dac4] bg-[#fffbf0] dark:border-white/10 dark:bg-sp-night-800 shadow-sp-1 overflow-hidden">
          <CardContent className="p-5 space-y-4">
            <div aria-live="polite">
              <p className="text-center font-sp-display text-base font-bold text-[#784b0f] dark:text-[#f5d5a2]">
                {magicLabel}
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="w-full bg-[#efe4ce] dark:bg-sp-night-900 rounded-full h-3 overflow-hidden">
                <div
                  className="bg-[#d99b26] dark:bg-[#f5d5a2] h-3 rounded-full motion-safe:transition-[width] motion-safe:duration-500"
                  style={{ width: `${creationProgress.percent}%` }}
                />
              </div>
              <div className="flex justify-end">
                <span className="text-xs font-bold tabular-nums text-[#784b0f] dark:text-[#f5d5a2]">
                  {creationProgress.percent}%
                </span>
              </div>
            </div>
            {creationProgress.step && (
              <p className="text-xs text-sp-ink-500 dark:text-sp-on-night-muted text-center">
                {creationProgress.step}
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

import { useId, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import IllustratedChoice from "./IllustratedChoice";
import { artStylePreviewSource } from "./artStylePreview";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { Sparkles, RefreshCw, Edit3, BookOpen, Globe, ChevronDown, Settings2, Music } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import RhymeOptions from "@/components/bookCreation/RhymeOptions";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/components/i18n/i18nProvider";
import "@/styles/sp-tokens.css";
import "@/styles/sp-fonts.css";

/**
 * Visual art style definitions with emoji, color, and trilingual descriptions.
 * Used in PreviewEditStep to show child-friendly style previews.
 */
const ART_STYLE_VISUAL = [
  {
    value: "disney",
    emoji: "🏰",
    color: "#4f46e5",
    gradient: "from-indigo-400 to-violet-500",
    bg: "bg-indigo-50 dark:bg-indigo-950/30",
    border: "border-indigo-200 dark:border-indigo-700",
    en: "Disney Animation",
    he: "אנימציית דיסני",
    yi: "דיסני אַנימאַציע",
    desc: { en: "Colorful & magical", he: "צבעוני וקסום", yi: "פֿאַרביק און כּישופֿדיק" }
  },
  {
    value: "watercolor",
    emoji: "🎨",
    color: "#06b6d4",
    bg: "bg-cyan-50 dark:bg-cyan-950/30",
    border: "border-cyan-200 dark:border-cyan-700",
    en: "Watercolor",
    he: "צבעי מים",
    yi: "וואַסערפֿאַרבן",
    desc: { en: "Soft & dreamy", he: "עדין וחלומי", yi: "ווייך און חלומדיק" }
  },
  {
    value: "cartoon",
    emoji: "😄",
    color: "#f59e0b",
    bg: "bg-amber-50 dark:bg-amber-950/30",
    border: "border-amber-200 dark:border-amber-700",
    en: "Bright Cartoon",
    he: "קומיקס צבעוני",
    yi: "קאַריקאַטור",
    desc: { en: "Fun & playful", he: "כיפי ושובבי", yi: "שפּאַסיק" }
  },
  {
    value: "realistic",
    emoji: "📷",
    color: "#64748b",
    bg: "bg-slate-50 dark:bg-slate-950/30",
    border: "border-slate-200 dark:border-slate-700",
    en: "Semi-Realistic",
    he: "מציאותי למחצה",
    yi: "האַלב-רעאַליסטיש",
    desc: { en: "Photo-like detail", he: "פרטים כמו צילום", yi: "פֿאָטאָ-ווי" }
  },
  {
    value: "comic",
    emoji: "💥",
    color: "#ef4444",
    bg: "bg-red-50 dark:bg-red-950/30",
    border: "border-red-200 dark:border-red-700",
    en: "Comic Book",
    he: "ספר קומיקס",
    yi: "קאָמיקס",
    desc: { en: "Bold & dynamic", he: "נועז ודינמי", yi: "שטאַרק" }
  },
  {
    value: "storybook",
    emoji: "📖",
    color: "#8b5cf6",
    bg: "bg-violet-50 dark:bg-violet-950/30",
    border: "border-violet-200 dark:border-violet-700",
    en: "Storybook",
    he: "ספר ילדים קלאסי",
    yi: "מעשׂה-ביכל",
    desc: { en: "Classic & warm", he: "קלאסי וחמים", yi: "קלאַסיש" }
  },
  {
    value: "anime",
    emoji: "⭐",
    color: "#ec4899",
    bg: "bg-pink-50 dark:bg-pink-950/30",
    border: "border-pink-200 dark:border-pink-700",
    en: "Anime/Manga",
    he: "אנימה/מנגה",
    yi: "אַנימע",
    desc: { en: "Japanese style", he: "סגנון יפני", yi: "יאַפּאַנישער סטיל" }
  },
  {
    value: "impressionist",
    emoji: "🌻",
    color: "#84cc16",
    bg: "bg-lime-50 dark:bg-lime-950/30",
    border: "border-lime-200 dark:border-lime-700",
    en: "Impressionist",
    he: "אימפרסיוניסטי",
    yi: "אימפּרעסיאָניסטיש",
    desc: { en: "Artistic & textured", he: "אמנותי ומרקמי", yi: "קינסטלעריש" }
  },
  {
    value: "pixar",
    emoji: "🎬",
    color: "#0ea5e9",
    bg: "bg-sky-50 dark:bg-sky-950/30",
    border: "border-sky-200 dark:border-sky-700",
    en: "Pixar 3D",
    he: "תלת מימד פיקסאר",
    yi: "פּיקסאַר 3D",
    desc: { en: "3D & expressive", he: "תלת-מימדי ומרגש", yi: "3D" }
  },
  {
    value: "minimalist",
    emoji: "⬜",
    color: "#94a3b8",
    bg: "bg-gray-50 dark:bg-gray-950/30",
    border: "border-gray-200 dark:border-gray-700",
    en: "Minimalist",
    he: "מינימליסטי",
    yi: "מינימאַליסטיש",
    desc: { en: "Clean & simple", he: "נקי ופשוט", yi: "פּשוט" }
  },
  {
    value: "vintage",
    emoji: "🕰️",
    color: "#92400e",
    bg: "bg-orange-50 dark:bg-orange-950/30",
    border: "border-orange-200 dark:border-orange-700",
    en: "Vintage",
    he: "וינטג'",
    yi: "וינטאַזש",
    desc: { en: "Nostalgic charm", he: "קסם נוסטלגי", yi: "נאָסטאַלגיש" }
  },
  {
    value: "fantasy",
    emoji: "🧚",
    color: "#a855f7",
    bg: "bg-purple-50 dark:bg-purple-950/30",
    border: "border-purple-200 dark:border-purple-700",
    en: "Fantasy Art",
    he: "פנטזיה קסומה",
    yi: "פֿאַנטאַזיע",
    desc: { en: "Magical & enchanted", he: "קסום ומכושף", yi: "כּישופֿדיק" }
  },
  {
    value: "pop_art",
    emoji: "🎯",
    color: "#e11d48",
    bg: "bg-rose-50 dark:bg-rose-950/30",
    border: "border-rose-200 dark:border-rose-700",
    en: "Pop Art",
    he: "פופ ארט",
    yi: "פּאָפּ קונסט",
    desc: { en: "Bold & colorful", he: "נועז וצבעוני", yi: "שטאַרק" }
  },
  {
    value: "crayon",
    emoji: "🖍️",
    color: "#f97316",
    bg: "bg-orange-50 dark:bg-orange-950/30",
    border: "border-orange-200 dark:border-orange-700",
    en: "Crayon & Pastel",
    he: "צבעי פסטל",
    yi: "פּאַסטעל",
    desc: { en: "Soft & hand-drawn", he: "עדין ומצויר ביד", yi: "ווייך" }
  },
  {
    value: "collage",
    emoji: "✂️",
    color: "#14b8a6",
    bg: "bg-teal-50 dark:bg-teal-950/30",
    border: "border-teal-200 dark:border-teal-700",
    en: "Paper Collage",
    he: "קולאז' נייר",
    yi: "פּאַפּיר קאָלאַזש",
    desc: { en: "Textured & layered", he: "מרקמי ושכבות", yi: "טעקסטורירט" }
  },
  {
    value: "gouache",
    emoji: "🖌️",
    color: "#059669",
    bg: "bg-emerald-50 dark:bg-emerald-950/30",
    border: "border-emerald-200 dark:border-emerald-700",
    en: "Gouache Painting",
    he: "גואש",
    yi: "גואַש",
    desc: { en: "Rich & opaque", he: "עשיר ואטום", yi: "רייַך" }
  },
  {
    value: "chibi",
    emoji: "🌸",
    color: "#f472b6",
    bg: "bg-pink-50 dark:bg-pink-950/30",
    border: "border-pink-200 dark:border-pink-700",
    en: "Chibi",
    he: "צ'יבי (מיני אנימה)",
    yi: "טשיבי",
    desc: { en: "Cute & tiny", he: "חמוד וזעיר", yi: "חמודיק" }
  }
];

function getStyleLabel(style, t) {
  return t("illustrationStyles." + style.value + ".name") || style.en;
}

export function artStyleLabel(value, t) {
  return getStyleLabel(ART_STYLE_VISUAL.find((style) => style.value === value) || { value, en: value }, t);
}

function getStyleDesc(style, t) {
  return t("illustrationStyles." + style.value + ".desc") || style.desc.en;
}

/**
 * PreviewEditStep - Step 3 of the wizard: Preview and edit the story outline.
 * Shows generated story details with edit capability.
 * Art style selection uses visual preview cards instead of plain text buttons.
 */
export default function PreviewEditStep({
  bookData,
  onBookDataChange,
  isGeneratingOutline,
  isRTL,
  useRhyming,
  onUseRhymingChange,
  rhymeSettings,
  onRhymeSettingsChange,
}) {
  const { t } = useI18n();
  const prefersReduced = useReducedMotion();
  const artStyleGroup = useId();
  const lengthGroupId = useId();
  const advancedPanelId = useId();
  const [showAdvanced, setShowAdvanced] = useState(false);

  const safeT = (key, fallback) => {
    const val = t(key);
    return val && val !== key ? val : fallback;
  };

  const focusRing = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36] dark:focus-visible:outline-[#f5d5a2]";
  const warmCard = "rounded-sp-md border border-[#e6dac4] bg-sp-card shadow-sp-1 dark:border-white/10 dark:bg-sp-night-800";
  const warmField = `rounded-sp-sm border-[#d9c6a7] bg-sp-paper text-sp-ink-900 dark:border-white/15 dark:bg-sp-night-900/60 dark:text-[#fff7e6] ${focusRing}`;

  if (isGeneratingOutline) {
    return (
      <div className="sp-shell font-sp-body space-y-6" dir={isRTL ? "rtl" : "ltr"}>
        <div className="text-center mb-6">
          <h2 className="font-sp-display text-2xl md:text-3xl font-bold text-sp-ink-900 dark:text-[#fff7e6] mb-2">
            {t("wizard.preview.preparingStory")}
          </h2>
          <p className="text-sp-ink-600 dark:text-sp-on-night-muted text-lg">
            {t("wizard.preview.aiCrafting")}
          </p>
        </div>
        <Card className={warmCard}>
          <CardContent className="p-6 space-y-4">
            <Skeleton className="h-8 w-3/4 mx-auto" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-4 w-4/6" />
            <div className="flex justify-center pt-6">
              <div className="flex items-center gap-2 text-[#8a5a1e] dark:text-[#f5d5a2]">
                <RefreshCw className="h-5 w-5 motion-safe:animate-spin" aria-hidden="true" />
                <span className="text-sm font-medium">{t("wizard.preview.generatingStory")}</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const lengthOptions = [
    { value: "short", label: t("wizard.preview.lengthShort") },
    { value: "medium", label: t("wizard.preview.lengthMedium") },
    { value: "long", label: t("wizard.preview.lengthLong") },
  ];
  const currentLength = bookData.length || "medium";

  return (
    <div className="sp-shell font-sp-body space-y-5 text-sp-ink-900 dark:text-[#fff7e6]" dir={isRTL ? "rtl" : "ltr"}>
      <div className="text-center mb-3">
        <h2 className="font-sp-display text-2xl md:text-3xl font-bold text-sp-ink-900 dark:text-[#fff7e6] mb-1.5">
          {t("wizard.preview.title")}
        </h2>
        <p className="text-sp-ink-600 dark:text-sp-on-night-muted text-base">
          {t("wizard.preview.subtitle")}
        </p>
      </div>

      {/* 1. Story Length FIRST */}
      <section aria-labelledby={lengthGroupId} className="rounded-sp-md border border-[#e6dac4] bg-[#fffbf0] p-4 sm:p-5 shadow-sp-1 dark:border-white/10 dark:bg-sp-night-800">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-start">
            <h3 id={lengthGroupId} className="font-sp-display text-base sm:text-lg font-semibold text-sp-ink-900 dark:text-[#fff7e6]">
              {t("wizard.preview.storyLength")}
            </h3>
            {safeT("spxWizard.preview.lengthSubtitle", "") && (
              <p className="text-xs sm:text-sm text-sp-ink-600 dark:text-sp-on-night-muted">
                {safeT("spxWizard.preview.lengthSubtitle", "")}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-labelledby={lengthGroupId}>
            {lengthOptions.map((opt) => {
              const active = currentLength === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onBookDataChange("length", opt.value)}
                  className={[
                    "min-h-11 px-4 py-2 rounded-sp-pill text-sm font-semibold border motion-safe:transition-colors",
                    focusRing,
                    active
                      ? "bg-[#151a39] border-[#151a39] text-[#fff7e6] dark:bg-[#f5d5a2] dark:border-[#f5d5a2] dark:text-[#151a39] shadow-sm"
                      : "bg-sp-card border-[#d9c6a7] text-sp-ink-900 hover:bg-[#f2e8d5] dark:bg-sp-night-900 dark:border-white/15 dark:text-[#fff7e6] dark:hover:bg-sp-night-700",
                  ].join(" ")}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2. Story Title */}
      <Card className={warmCard}>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 font-sp-display text-lg text-sp-ink-900 dark:text-[#fff7e6]">
            <BookOpen className="h-5 w-5 text-[#8a5a1e] dark:text-[#f5d5a2]" aria-hidden="true" />
            {t("wizard.preview.storyTitle")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Input
            value={bookData.title || ""}
            onChange={(e) => onBookDataChange("title", e.target.value)}
            placeholder={t("wizard.preview.storyTitlePlaceholder")}
            dir={isRTL ? "rtl" : "ltr"}
            className={`min-h-11 text-lg font-semibold ${warmField}`}
            maxLength={100}
            aria-label={t("wizard.preview.storyTitle")}
          />
        </CardContent>
      </Card>

      {/* 3. Story Description & Moral */}
      <Card className={warmCard}>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 font-sp-display text-lg text-sp-ink-900 dark:text-[#fff7e6]">
            <Edit3 className="h-5 w-5 text-[#8a5a1e] dark:text-[#f5d5a2]" aria-hidden="true" />
            {t("wizard.preview.storyDescription")}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <Textarea
            value={bookData.description || ""}
            onChange={(e) => onBookDataChange("description", e.target.value)}
            placeholder={t("wizard.preview.storyDescPlaceholder")}
            dir={isRTL ? "rtl" : "ltr"}
            rows={4}
            maxLength={500}
            className={`resize-none ${warmField}`}
            aria-label={t("wizard.preview.storyDescription")}
          />
          <div>
            <Label className="mb-1.5 block text-sm font-medium text-sp-ink-900 dark:text-[#fff7e6]">
              {t("wizard.preview.moral")}
            </Label>
            <Input
              value={bookData.moral || ""}
              onChange={(e) => onBookDataChange("moral", e.target.value)}
              placeholder={t("wizard.preview.moralPlaceholder")}
              dir={isRTL ? "rtl" : "ltr"}
              maxLength={200}
              className={`min-h-11 ${warmField}`}
              aria-label={t("wizard.preview.moral")}
            />
          </div>
        </CardContent>
      </Card>

      {/* 4. Language Selector */}
      <Card className={warmCard}>
        <CardContent className="p-4">
          <div className="flex flex-wrap items-center gap-4">
            <Globe className="h-5 w-5 text-[#8a5a1e] dark:text-[#f5d5a2] flex-shrink-0" aria-hidden="true" />
            <Label className="text-sm font-semibold whitespace-nowrap text-sp-ink-900 dark:text-[#fff7e6]">
              {t("wizard.preview.storyLanguage")}
            </Label>
            <Select
              value={bookData.language || "english"}
              onValueChange={(value) => onBookDataChange("language", value)}
            >
              <SelectTrigger className={`min-h-11 w-[170px] ${warmField}`} aria-label={t("wizard.preview.selectLanguage")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="english">{t("common.languageNames.english")}</SelectItem>
                <SelectItem value="hebrew">{t("common.languageNames.hebrew")}</SelectItem>
                <SelectItem value="yiddish">{t("common.languageNames.yiddish")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* 5. Art Style */}
      <section aria-labelledby={`${artStyleGroup}-title`} className="space-y-4">
        <h3 id={`${artStyleGroup}-title`} className="flex items-center gap-2 font-sp-display text-lg font-semibold text-sp-ink-900 dark:text-[#fff7e6]">
          <Sparkles className="h-5 w-5 text-[#b88635] dark:text-[#f5d5a2]" aria-hidden="true" />
          {t("wizard.preview.artStyle")}
        </h3>
        <fieldset>
          <legend className="sr-only">{t("wizard.preview.selectArtStyle")}</legend>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-3">
            {ART_STYLE_VISUAL.map((style) => (
              <IllustratedChoice
                key={style.value}
                group={artStyleGroup}
                value={style.value}
                checked={bookData.art_style === style.value}
                onSelect={(value) => onBookDataChange("art_style", value)}
                src={artStylePreviewSource(style.value)}
                label={getStyleLabel(style, t)}
                description={getStyleDesc(style, t)}
              />
            ))}
          </div>
        </fieldset>
      </section>

      {/* 6. Rhyming Options with inline 2-line example */}
      <Card className={warmCard}>
        <CardContent className="p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-3">
            <Music className="h-5 w-5 text-[#8a5a1e] dark:text-[#f5d5a2] flex-shrink-0" aria-hidden="true" />
            <Label htmlFor="use-rhyming-wizard" className="font-sp-display text-base font-semibold flex-1 text-sp-ink-900 dark:text-[#fff7e6]">
              {t("wizard.preview.rhymingStory")}
            </Label>
            <Switch
              id="use-rhyming-wizard"
              checked={useRhyming}
              onCheckedChange={onUseRhymingChange}
              aria-label={t("wizard.preview.enableRhyming")}
              aria-describedby="wizard-rhyme-hint"
            />
          </div>
          <p id="wizard-rhyme-hint" className="text-sm text-sp-ink-600 dark:text-sp-on-night-muted">
            {t("spxWizard.rhymeHint")}
          </p>
          {useRhyming && rhymeSettings && onRhymeSettingsChange && (
            <div className="pt-2 border-t border-[#e6dac4] dark:border-white/10">
              <RhymeOptions
                rhymeSettings={rhymeSettings}
                setRhymeSettings={onRhymeSettingsChange}
                patternOnly
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* 7. Advanced Tone & Details (folded by default) */}
      <div className="space-y-3">
        <div className="flex justify-center">
          <Button
            type="button"
            variant="outline"
            onClick={() => setShowAdvanced((open) => !open)}
            aria-expanded={showAdvanced}
            aria-controls={advancedPanelId}
            className={`min-h-11 rounded-sp-pill border-[#d9c6a7] bg-[#fffbf0] px-5 text-sm font-semibold text-sp-ink-900 hover:bg-[#f2e8d5] dark:border-white/15 dark:bg-sp-night-800 dark:text-[#fff7e6] dark:hover:bg-sp-night-700 gap-2 ${focusRing}`}
          >
            <Settings2 className="h-4 w-4 text-[#8a5a1e] dark:text-[#f5d5a2]" aria-hidden="true" />
            <span>{safeT("spxWizard.preview.advancedToneToggle", t("wizard.preview.advancedToggle"))}</span>
            <ChevronDown className={`h-4 w-4 motion-safe:transition-transform motion-safe:duration-200 ${showAdvanced ? "rotate-180" : ""}`} aria-hidden="true" />
          </Button>
        </div>

        <AnimatePresence initial={false}>
          {showAdvanced && (
            <motion.div
              id={advancedPanelId}
              initial={prefersReduced ? false : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={prefersReduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
              transition={{ duration: prefersReduced ? 0 : 0.22 }}
              className="overflow-hidden"
            >
              <div className="rounded-sp-md border border-[#e6dac4] bg-[#fffbf0] dark:border-white/10 dark:bg-sp-night-800 divide-y divide-[#e6dac4] dark:divide-white/10 shadow-sp-1">
                <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <Label className="text-sm font-semibold text-sp-ink-900 dark:text-[#fff7e6]">{t("wizard.preview.tone")}</Label>
                  <Select value={bookData.tone || "exciting"} onValueChange={(value) => onBookDataChange("tone", value)}>
                    <SelectTrigger className={`min-h-11 w-[190px] ${warmField}`} aria-label={t("wizard.preview.selectTone")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="exciting">{t("wizard.preview.toneExciting")}</SelectItem>
                      <SelectItem value="calm">{t("wizard.preview.toneCalm")}</SelectItem>
                      <SelectItem value="funny">{t("wizard.preview.toneFunny")}</SelectItem>
                      <SelectItem value="educational">{t("wizard.preview.toneEducational")}</SelectItem>
                      <SelectItem value="mysterious">{t("wizard.preview.toneMysterious")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <Label className="text-sm font-semibold text-sp-ink-900 dark:text-[#fff7e6]">{t("wizard.preview.ageRange")}</Label>
                  <Select value={bookData.age_range || "5-7"} onValueChange={(value) => onBookDataChange("age_range", value)}>
                    <SelectTrigger className={`min-h-11 w-[190px] ${warmField}`} aria-label={t("wizard.preview.ageRange")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="3-5">{t("wizard.preview.age3to5")}</SelectItem>
                      <SelectItem value="5-7">{t("wizard.preview.age5to7")}</SelectItem>
                      <SelectItem value="7-10">{t("wizard.preview.age7to10")}</SelectItem>
                      <SelectItem value="10-12">{t("wizard.preview.age10to12")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="p-4 space-y-2">
                  <Label className="text-sm font-semibold block text-sp-ink-900 dark:text-[#fff7e6]">{t("wizard.preview.moralDetail")}</Label>
                  <Textarea
                    value={bookData.moral_detail || ""}
                    onChange={(e) => onBookDataChange("moral_detail", e.target.value)}
                    placeholder={t("wizard.preview.moralDetailPlaceholder")}
                    dir={isRTL ? "rtl" : "ltr"}
                    rows={2}
                    maxLength={300}
                    className={`resize-none ${warmField}`}
                    aria-label={t("wizard.preview.moralDetail")}
                  />
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

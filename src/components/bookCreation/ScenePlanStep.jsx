import { imageAspectForBook } from "@/lib/printSpec";
import { useState, useCallback } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  Sparkles,
  RefreshCw,
  Wand2,
  AlertCircle,
  BookOpen,
  ImageIcon,
  CheckCircle2,
  Loader2,
  ChevronDown,
  ChevronUp,
  Pencil,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { generateScenePlan } from "@/lib/sceneGenerator";
import { GenerateImage } from "@/integrations/Core";
import heStudio from "@/components/i18n/locales/he/studio";
import enStudio from "@/components/i18n/locales/en/studio";
import { captureError } from "@/lib/errorTracking";
import "@/styles/sp-tokens.css";
import "@/styles/sp-fonts.css";

const MOOD_PALETTE = [
  { swatch: "bg-[#fef3c7] border-[#e8c670] text-[#784b0f]", dot: "bg-[#d99b26]" },
  { swatch: "bg-[#e0e7ff] border-[#a5b4fc] text-[#2c3573]", dot: "bg-[#4f5db8]" },
  { swatch: "bg-[#ffedd5] border-[#fdba74] text-[#8a3b12]", dot: "bg-[#d96b27]" },
  { swatch: "bg-[#d1fae5] border-[#6ee7b7] text-[#115e46]", dot: "bg-[#1b8a66]" },
  { swatch: "bg-[#fce7f3] border-[#f9a8d4] text-[#832152]", dot: "bg-[#be3c7a]" },
  { swatch: "bg-[#ede9fe] border-[#c4b5fd] text-[#4c2889]", dot: "bg-[#6d42b5]" },
];

function getMoodStyle(mood, index) {
  const m = String(mood || "").toLowerCase();
  if (/happy|joy|play|fun|bright|שמח|עליז|מצחיק|חגיג/.test(m)) return MOOD_PALETTE[0];
  if (/calm|sleep|night|dream|peace|שקט|רגוע|לילה|חלום|שלוו/.test(m)) return MOOD_PALETTE[1];
  if (/adventur|excit|brave|action|הרפתק|מרגש|אמיץ|מהיר/.test(m)) return MOOD_PALETTE[2];
  if (/nature|forest|garden|wonder|טבע|יער|גן|סקרנ/.test(m)) return MOOD_PALETTE[3];
  if (/warm|love|heart|family|friend|חם|אהב|משפח|חבר|מתוק/.test(m)) return MOOD_PALETTE[4];
  if (/magic|myster|fantas|קסם|קסום|מסתור|פלא/.test(m)) return MOOD_PALETTE[5];
  return MOOD_PALETTE[index % MOOD_PALETTE.length];
}

function getShortSentence(text) {
  const clean = String(text || "").trim().replace(/\s+/g, " ");
  if (!clean) return "";
  const match = clean.match(/^.+?[.!?](?:\s|$)/);
  if (match && match[0].trim().length <= 140) return match[0].trim();
  return clean.length > 120 ? `${clean.slice(0, 117).trimEnd()}…` : clean;
}

/**
 * Scene Plan Step — sits between "story idea" (draft) and "page generation".
 *
 * Renders each scene as a light visual card (number, mood colour or preview
 * picture, title and one short sentence) and opens full inline editing only
 * when the parent asks for it.
 */
export default function ScenePlanStep({
  book,
  isRTL,
  t,
  onBack,
  onConfirm,
  isGenerating,
}) {
  const prefersReduced = useReducedMotion();

  const studioT = (studioKey) => {
    const name = studioKey.split(".").at(-1);
    const key = `book.scenePlan.${name}`;
    const legacy = t?.(key);
    if (legacy && legacy !== key) return legacy;
    if (isRTL) return heStudio.studio.scenePlan[name];
    if (book?.language === "yiddish") return heStudio.studio.scenePlanYiddish[name];
    return enStudio.studio.scenePlan[name];
  };

  const [scenes, setScenes] = useState([]);
  const [planning, setPlanning] = useState(false);
  const [error, setError] = useState(null);
  const [previewIndex, setPreviewIndex] = useState(null);
  const [previewUrls, setPreviewUrls] = useState({});
  const [expandedIds, setExpandedIds] = useState({});

  const labels = {
    title: studioT("studio.scenePlan.title"),
    subtitle: studioT("studio.scenePlan.subtitle"),
    generate: studioT("studio.scenePlan.generate"),
    regenerate: studioT("studio.scenePlan.regenerate"),
    sceneLabel: studioT("studio.scenePlan.scene"),
    titleField: studioT("studio.scenePlan.titleField"),
    descriptionField: studioT("studio.scenePlan.descriptionField"),
    moodField: studioT("studio.scenePlan.moodField"),
    settingField: studioT("studio.scenePlan.settingField"),
    charactersField: studioT("studio.scenePlan.charactersField"),
    imagePromptField: studioT("studio.scenePlan.imagePromptField"),
    previewBtn: studioT("studio.scenePlan.previewBtn"),
    previewGenerating: studioT("studio.scenePlan.previewGenerating"),
    back: studioT("studio.scenePlan.back"),
    confirm: studioT("studio.scenePlan.confirm"),
    empty: studioT("studio.scenePlan.empty"),
    errorTitle: studioT("studio.scenePlan.errorTitle"),
    previewError: studioT("studio.scenePlan.previewError"),
    unknownError: studioT("studio.scenePlan.unknownError"),
    editScene: studioT("studio.scenePlan.editScene"),
    closeEdit: studioT("studio.scenePlan.closeEdit"),
  };

  const buildStoryIdea = useCallback(() => {
    if (!book) return "";
    const parts = [];
    if (book.title) parts.push(book.title);
    if (book.genre) parts.push(`Genre: ${book.genre}`);
    if (book.moral) parts.push(`Moral: ${book.moral}`);
    if (book.interests) parts.push(`Child's interests: ${book.interests}`);
    if (book.child_name) parts.push(`Main character: ${book.child_name}, age ${book.child_age || ""}`);
    return parts.join(" — ") || "A warm children's story";
  }, [book]);

  const buildCharacters = useCallback(() => {
    const list = [];
    if (book?.child_name) {
      list.push({
        name: book.child_name,
        description: `${book.child_age || ""} years old, the main character`,
      });
    }
    if (book?.family_members) {
      book.family_members
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((name) => list.push({ name, description: "family member" }));
    }
    return list;
  }, [book]);

  const handleGenerate = useCallback(async () => {
    setPlanning(true);
    setError(null);
    try {
      const sceneCount = book?.length === "short" ? 5 : book?.length === "long" ? 8 : 6;
      const result = await generateScenePlan({
        bookKey: book?.id ?? "",
        storyIdea: buildStoryIdea(),
        characters: buildCharacters(),
        language: book?.language || "english",
        ageRange: book?.age_range || "5-7",
        sceneCount,
        genre: book?.genre,
        tone: book?.tone,
        artStyle: book?.art_style,
      });
      setScenes(result.scenes || []);
      setPreviewUrls({});
      setExpandedIds({});
    } catch (err) {
      captureError(
        err instanceof Error ? err : new Error(String(err?.message || err)),
        { context: "ScenePlanStep.handleGenerate" }
      );
      setError(`${labels.errorTitle}: ${err?.message?.slice(0, 200) || labels.unknownError}`);
    } finally {
      setPlanning(false);
    }
  }, [book, buildStoryIdea, buildCharacters, labels.errorTitle, labels.unknownError]);

  const updateScene = useCallback((index, patch) => {
    setScenes((prev) => prev.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  }, []);

  const toggleSceneEdit = useCallback((sceneKey) => {
    setExpandedIds((prev) => ({ ...prev, [sceneKey]: !prev[sceneKey] }));
  }, []);

  const handlePreview = useCallback(
    async (index) => {
      const scene = scenes[index];
      if (!scene?.prompt_for_image) return;
      setPreviewIndex(index);
      try {
        const result = await GenerateImage({ prompt: scene.prompt_for_image, aspectRatio: imageAspectForBook(book), bookKey: book?.id ?? "" });
        if (result?.url) {
          setPreviewUrls((p) => ({ ...p, [scene.id]: result.url }));
        }
      } catch (err) {
        captureError(
          err instanceof Error ? err : new Error(String(err?.message || err)),
          { context: "ScenePlanStep.handlePreview", index }
        );
        setError(labels.previewError);
      } finally {
        setPreviewIndex(null);
      }
    },
    [scenes, book, labels.previewError]
  );

  const handleConfirm = useCallback(() => {
    onConfirm?.(scenes);
  }, [scenes, onConfirm]);

  const hasScenes = scenes.length > 0;
  const fieldClass = "min-h-11 rounded-sp-sm bg-sp-paper dark:bg-sp-night-900/60 border-[#d9c6a7] dark:border-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36]";

  return (
    <div className="sp-shell max-w-5xl mx-auto py-8 px-4 font-sp-body text-sp-ink-900 dark:text-sp-on-night" dir={isRTL ? "rtl" : "ltr"}>
      <div className="flex items-center gap-2 mb-4">
        <Button
          type="button"
          variant="ghost"
          onClick={onBack}
          disabled={isGenerating || planning}
          className="min-h-11 rounded-sp-sm text-sp-ink-900 dark:text-[#fff7e6] hover:bg-[#f2e8d5] dark:hover:bg-sp-night-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36]"
        >
          <ArrowLeft className="h-4 w-4 me-2 rtl:rotate-180" aria-hidden="true" />
          {labels.back}
        </Button>
      </div>

      <div className="text-center mb-6">
        <div className="flex items-center justify-center gap-2.5 mb-2">
          <BookOpen className="h-7 w-7 text-[#8a5a1e] dark:text-[#f5d5a2]" aria-hidden="true" />
          <h1 className="font-sp-display text-2xl md:text-3xl font-bold text-sp-ink-900 dark:text-[#fff7e6]">
            {labels.title}
          </h1>
        </div>
        <p className="text-sp-ink-600 dark:text-sp-on-night-muted text-base max-w-2xl mx-auto">
          {labels.subtitle}
        </p>
      </div>

      <div className="flex justify-center mb-6">
        <Button
          type="button"
          onClick={handleGenerate}
          disabled={planning || isGenerating}
          size="lg"
          className="min-h-12 bg-[#151a39] hover:bg-[#1f2752] text-[#fff7e6] dark:bg-[#f5d5a2] dark:hover:bg-[#ffebc6] dark:text-[#151a39] gap-2 rounded-sp-sm px-6 font-semibold shadow-sp-1 border-0 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36] motion-safe:transition-colors"
          aria-label={hasScenes ? labels.regenerate : labels.generate}
        >
          {planning ? (
            <RefreshCw className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />
          ) : hasScenes ? (
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Wand2 className="h-4 w-4" aria-hidden="true" />
          )}
          <span>{hasScenes ? labels.regenerate : labels.generate}</span>
        </Button>
      </div>

      <AnimatePresence>
        {error && (
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
            className="flex items-start gap-2 rounded-sp-sm bg-sp-danger-50 dark:bg-red-950/30 border border-sp-danger/35 dark:border-red-900 px-4 py-3 mb-4"
            role="alert"
          >
            <AlertCircle
              className="h-4 w-4 text-sp-danger mt-0.5 shrink-0"
              aria-hidden="true"
            />
            <div className="flex-1 text-sm text-sp-danger dark:text-red-300 text-start">{error}</div>
          </motion.div>
        )}
      </AnimatePresence>

      {planning && !hasScenes && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Card key={i} className="rounded-sp-md border border-[#e6dac4] dark:border-white/10 bg-sp-card dark:bg-sp-night-800">
              <CardContent className="p-4 flex items-center gap-4">
                <Skeleton className="h-16 w-16 rounded-sp-sm shrink-0" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-5 w-2/5" />
                  <Skeleton className="h-4 w-full" />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {!planning && !hasScenes && !error && (
        <Card className="rounded-sp-md border border-[#e6dac4] dark:border-white/10 bg-sp-card dark:bg-sp-night-800 shadow-sp-1">
          <CardContent className="p-8 text-center">
            <Sparkles className="h-10 w-10 text-[#b88635] dark:text-[#f5d5a2] mx-auto mb-3" aria-hidden="true" />
            <p className="text-sm text-sp-ink-600 dark:text-sp-on-night-muted">{labels.empty}</p>
          </CardContent>
        </Card>
      )}

      {hasScenes && (
        <div className="space-y-4">
          <AnimatePresence initial={false}>
            {scenes.map((scene, i) => {
              const sceneKey = scene.id ?? `scene-${i}`;
              const isExpanded = !!expandedIds[sceneKey];
              const moodStyle = getMoodStyle(scene.mood, i);
              const shortLine = getShortSentence(scene.description);
              const previewUrl = previewUrls[scene.id];
              const editorPanelId = `scene-editor-${sceneKey}`;

              return (
                <motion.div
                  key={sceneKey}
                  layout={!prefersReduced}
                  initial={prefersReduced ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
                  transition={{ duration: prefersReduced ? 0 : 0.2, delay: prefersReduced ? 0 : i * 0.03 }}
                >
                  <Card className="overflow-hidden rounded-sp-md border border-[#e6dac4] dark:border-white/10 bg-sp-card dark:bg-sp-night-800 shadow-sp-1">
                    <div className="p-4 sm:p-5 flex items-start gap-4 text-start">
                      <div className="relative shrink-0">
                        {previewUrl ? (
                          <img
                            src={previewUrl}
                            alt={scene.title || `${labels.sceneLabel} ${i + 1}`}
                            className="h-16 w-16 sm:h-20 sm:w-20 rounded-sp-sm object-cover border border-[#e6dac4] dark:border-white/15"
                            loading="lazy"
                          />
                        ) : (
                          <div
                            aria-hidden="true"
                            className={`h-16 w-16 sm:h-20 sm:w-20 rounded-sp-sm border flex flex-col items-center justify-center gap-1 ${moodStyle.swatch}`}
                          >
                            <span className={`h-2.5 w-2.5 rounded-full ${moodStyle.dot}`} />
                            <Sparkles className="h-5 w-5 opacity-80" />
                          </div>
                        )}
                        <span
                          aria-label={`${labels.sceneLabel} ${i + 1}`}
                          className="absolute -top-2 -start-2 flex h-7 w-7 items-center justify-center rounded-full bg-[#151a39] text-[#f5d5a2] border-2 border-sp-card dark:border-sp-night-800 font-sp-display text-xs font-bold shadow-sm"
                        >
                          {i + 1}
                        </span>
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          <h2 className="font-sp-display text-base sm:text-lg font-bold text-sp-ink-900 dark:text-[#fff7e6] truncate">
                            {scene.title || `${labels.sceneLabel} ${i + 1}`}
                          </h2>
                          {scene.mood && (
                            <Badge variant="outline" className={`text-xs rounded-sp-pill border ${moodStyle.swatch}`}>
                              {scene.mood}
                            </Badge>
                          )}
                        </div>
                        {shortLine && (
                          <p className="text-sm text-sp-ink-600 dark:text-sp-on-night-muted line-clamp-2 leading-relaxed">
                            {shortLine}
                          </p>
                        )}
                      </div>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => toggleSceneEdit(sceneKey)}
                        aria-expanded={isExpanded}
                        aria-controls={editorPanelId}
                        className="min-h-11 shrink-0 gap-1.5 rounded-sp-sm border-[#d9c6a7] text-sp-ink-900 hover:bg-[#f8f1e3] dark:border-white/20 dark:text-[#fff7e6] dark:hover:bg-sp-night-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36]"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="hidden sm:inline">
                          {isExpanded ? labels.closeEdit : labels.editScene}
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-4 w-4" aria-hidden="true" />
                        )}
                      </Button>
                    </div>

                    {isExpanded && (
                      <CardContent
                        id={editorPanelId}
                        className="border-t border-[#efe5d2] dark:border-white/10 bg-[#fffaf0]/60 dark:bg-sp-night-900/40 p-4 sm:p-5 space-y-4 text-start"
                      >
                        <div>
                          <Label htmlFor={`scene-title-${sceneKey}`} className="text-xs font-semibold text-sp-ink-600 dark:text-sp-on-night-muted mb-1 block text-start">
                            {labels.titleField}
                          </Label>
                          <Input
                            id={`scene-title-${sceneKey}`}
                            value={scene.title || ""}
                            onChange={(e) => updateScene(i, { title: e.target.value })}
                            dir={isRTL ? "rtl" : "ltr"}
                            maxLength={80}
                            className={`${fieldClass} font-semibold`}
                          />
                        </div>

                        <div>
                          <Label htmlFor={`scene-desc-${sceneKey}`} className="text-xs font-semibold text-sp-ink-600 dark:text-sp-on-night-muted mb-1 block text-start">
                            {labels.descriptionField}
                          </Label>
                          <Textarea
                            id={`scene-desc-${sceneKey}`}
                            value={scene.description || ""}
                            onChange={(e) => updateScene(i, { description: e.target.value })}
                            dir={isRTL ? "rtl" : "ltr"}
                            rows={2}
                            maxLength={500}
                            className="rounded-sp-sm resize-none bg-sp-paper dark:bg-sp-night-900/60 border-[#d9c6a7] dark:border-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36]"
                          />
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div>
                            <Label htmlFor={`scene-mood-${sceneKey}`} className="text-xs font-semibold text-sp-ink-600 dark:text-sp-on-night-muted mb-1 block text-start">
                              {labels.moodField}
                            </Label>
                            <Input
                              id={`scene-mood-${sceneKey}`}
                              value={scene.mood || ""}
                              onChange={(e) => updateScene(i, { mood: e.target.value })}
                              dir={isRTL ? "rtl" : "ltr"}
                              maxLength={50}
                              className={fieldClass}
                            />
                          </div>
                          <div>
                            <Label htmlFor={`scene-setting-${sceneKey}`} className="text-xs font-semibold text-sp-ink-600 dark:text-sp-on-night-muted mb-1 block text-start">
                              {labels.settingField}
                            </Label>
                            <Input
                              id={`scene-setting-${sceneKey}`}
                              value={scene.setting || ""}
                              onChange={(e) => updateScene(i, { setting: e.target.value })}
                              dir={isRTL ? "rtl" : "ltr"}
                              maxLength={120}
                              className={fieldClass}
                            />
                          </div>
                        </div>

                        {Array.isArray(scene.characters) && scene.characters.length > 0 && (
                          <div>
                            <span className="text-xs font-semibold text-sp-ink-600 dark:text-sp-on-night-muted mb-1.5 block text-start">
                              {labels.charactersField}
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {scene.characters.map((c, idx) => (
                                <Badge key={idx} variant="outline" className="text-xs rounded-sp-pill bg-[#f8f1e3] text-[#3a2e20] border-[#e6dac4] dark:bg-sp-night-700 dark:text-[#fff0d5] dark:border-white/10">
                                  {c}
                                </Badge>
                              ))}
                            </div>
                          </div>
                        )}

                        <div>
                          <Label htmlFor={`scene-prompt-${sceneKey}`} className="text-xs font-semibold text-sp-ink-600 dark:text-sp-on-night-muted mb-1 flex items-center gap-1.5">
                            <ImageIcon className="h-3.5 w-3.5 text-[#9a6b2f] dark:text-[#f5d5a2]" aria-hidden="true" />
                            {labels.imagePromptField}
                          </Label>
                          <Textarea
                            id={`scene-prompt-${sceneKey}`}
                            value={scene.prompt_for_image || ""}
                            onChange={(e) => updateScene(i, { prompt_for_image: e.target.value })}
                            dir={isRTL ? "rtl" : "ltr"}
                            rows={2}
                            maxLength={600}
                            className="rounded-sp-sm resize-none text-sm bg-[#fff9eb] dark:bg-sp-night-900/60 border-[#e6dac4] dark:border-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36]"
                          />
                        </div>

                        <div className="flex items-center gap-3">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={previewIndex !== null || !scene.prompt_for_image}
                            onClick={() => handlePreview(i)}
                            className="min-h-11 gap-1.5 rounded-sp-sm border-[#d9c6a7] text-[#151a39] hover:bg-[#f8f1e3] dark:border-[#f5d5a2]/35 dark:text-[#f5d5a2] dark:hover:bg-sp-night-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36]"
                          >
                            {previewIndex === i ? (
                              <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />
                            ) : (
                              <Sparkles className="h-4 w-4" aria-hidden="true" />
                            )}
                            <span className="text-xs font-medium">
                              {previewIndex === i ? labels.previewGenerating : labels.previewBtn}
                            </span>
                          </Button>

                          {previewUrl && (
                            <img
                              src={previewUrl}
                              alt={scene.title || `${labels.sceneLabel} ${i + 1}`}
                              className="h-14 w-14 rounded-sp-sm object-cover ring-1 ring-[#d9c6a7]"
                              loading="lazy"
                            />
                          )}
                        </div>
                      </CardContent>
                    )}
                  </Card>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}

      {hasScenes && (
        <div className="mt-8 flex justify-end">
          <Button
            type="button"
            onClick={handleConfirm}
            disabled={planning || isGenerating}
            size="lg"
            className="min-h-12 bg-[#151a39] hover:bg-[#1f2752] text-[#fff7e6] dark:bg-[#f5d5a2] dark:hover:bg-[#ffebc6] dark:text-[#151a39] gap-2 rounded-sp-sm px-8 font-semibold shadow-sp-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36] motion-safe:transition-colors"
          >
            {isGenerating ? (
              <Loader2 className="h-5 w-5 motion-safe:animate-spin" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            )}
            <span>{labels.confirm}</span>
          </Button>
        </div>
      )}
    </div>
  );
}

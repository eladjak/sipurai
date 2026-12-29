import { useId, useState, useEffect, useRef } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { Music, Lightbulb, PencilLine, Shuffle, Sparkles, Check, RefreshCw } from "lucide-react";
import IllustratedChoice from "./IllustratedChoice";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { StoryIdea } from "@/entities/StoryIdea";
import { useI18n } from "@/components/i18n/i18nProvider";
import "@/styles/sp-tokens.css";
import "@/styles/sp-fonts.css";

const TOPIC_CARDS = [
  { id: "animals", en: "Animals" },
  { id: "space", en: "Space" },
  { id: "family", en: "Family" },
  { id: "fairy_tale", en: "Fairy Tales" },
  { id: "adventure", en: "Adventure" },
  { id: "nature", en: "Nature" },
  { id: "science", en: "Science" },
  { id: "magic", en: "Magic" },
  { id: "friendship", en: "Friendship" },
  { id: "music", en: "Music" },
  { id: "art", en: "Art" },
  { id: "travel", en: "Travel" },
];

const SURPRISE_TWISTS = {
  en: [
    "who discovers they can talk to clouds",
    "on a mission to find the world's tastiest cookie",
    "who accidentally shrinks to the size of an ant",
    "that can travel through rainbows",
    "who builds a rocket out of cardboard boxes",
    "that befriends a tiny invisible dragon",
    "who discovers a secret library under the sea",
    "on a quest to collect every color of the sunset",
  ],
  he: [
    "שמגלה שאפשר לדבר עם העננים",
    "במשימה למצוא את העוגייה הטעימה בעולם",
    "שמתכווץ בטעות לגודל של נמלה",
    "שאפשר לנסוע דרכו על קשתות",
    "שבונה רקטה מקרטון",
    "שמתיידד עם דרקון קטנטן בלתי נראה",
    "שמגלה ספרייה סודית מתחת לים",
    "במסע לאסוף את כל צבעי השקיעה",
  ],
  yi: [
    "וואָס ענטדעקט אַז מען קען רעדן מיט וואָלקנס",
    "אויף אַ מיסיע צו געפֿינען דעם טעמסטן קיכל אין דער וועלט",
    "וואָס שרומפּט אַראָפּ צו דער גרייס פֿון אַן אַמייז",
    "וואָס קען רײַזן דורך רעגנבויגנס",
    "וואָס בויט אַ ראַקעטע פֿון קאַרטאָן",
    "וואָס ווערט אַ פֿרײַנד מיט אַ קליין אומזעיִקן דראַקאָן",
    "וואָס ענטדעקט אַ סודותדיקע ביבליאָטעק אונטער ים",
    "אויף אַ קוועסט צו זאַמלען אַלע פֿאַרבן פֿון שקיעה",
  ],
};

export function getTopicLabel(topic, t) {
  return t("topicNames." + topic.id) || topic.en;
}

export function getSelectedTopicLabel(selectedTopic, t) {
  if (selectedTopic === "custom") return t("wizard.topic.customIdeaShort");
  const topic = TOPIC_CARDS.find((card) => card.id === selectedTopic);
  return topic ? getTopicLabel(topic, t) : "";
}

/**
 * TopicStep - Step 1 of the wizard: Choose a story topic.
 * Illustrated choices, interactive surprise card reveal, and custom ideas.
 */
export default function TopicStep({
  ownerId,
  selectedTopic,
  onSelectTopic,
  customIdea,
  onCustomIdeaChange,
  isRTL,
  language,
}) {
  const { t } = useI18n();
  const prefersReduced = useReducedMotion();
  const isHebrew = language === "hebrew";
  const isYiddish = language === "yiddish";
  const group = useId();
  const customIdeaId = `${group}-idea`;
  const showCustomIdea = selectedTopic === "custom";
  const savedIdeasId = `${group}-saved`;
  const selectedLabel = getSelectedTopicLabel(selectedTopic, t);
  const [showSavedIdeas, setShowSavedIdeas] = useState(false);
  const [savedIdeas, setSavedIdeas] = useState([]);
  const [savedStatus, setSavedStatus] = useState("loading");
  const [retryCount, setRetryCount] = useState(0);
  const [replacement, setReplacement] = useState(null);
  const [surpriseCard, setSurpriseCard] = useState(null);
  const surpriseSeqRef = useRef(0);
  const ideaRef = useRef(null);
  const replacementTriggerRef = useRef(null);
  const surpriseTriggerRef = useRef(null);
  const keepIdeaRef = useRef(null);
  const focusIdeaRef = useRef(false);
  const [soundEnabled, setSoundEnabled] = useState(false);

  function playSurpriseSound() {
    if (!soundEnabled || !window.AudioContext) return;
    const context = new AudioContext();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const start = context.currentTime;
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(523.25, start);
    oscillator.frequency.setValueAtTime(659.25, start + 0.075);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.035, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.21);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.onended = () => { void context.close().catch(() => {}); };
    oscillator.start(start);
    oscillator.stop(start + 0.22);
  }

  useEffect(() => {
    if (!showSavedIdeas || !ownerId) return;
    let ignore = false;
    async function loadSavedIdeas() {
      try {
        const ideas = await StoryIdea.filter({ created_by: ownerId }, "-created_date", 10);
        if (ignore) return;
        setSavedIdeas(ideas);
        setSavedStatus("ready");
      } catch {
        if (!ignore) setSavedStatus("error");
      }
    }
    void loadSavedIdeas();
    return () => { ignore = true; };
  }, [ownerId, showSavedIdeas, retryCount]);

  useEffect(() => {
    if (showCustomIdea && focusIdeaRef.current) {
      ideaRef.current?.focus();
      focusIdeaRef.current = false;
    }
  }, [customIdea, showCustomIdea]);

  useEffect(() => {
    if (!replacement) return;
    keepIdeaRef.current?.focus({ preventScroll: true });
    keepIdeaRef.current?.scrollIntoView?.({ block: "center" });
  }, [replacement]);

  const selectTopic = (topic) => {
    setReplacement(null);
    setShowSavedIdeas(false);
    setSurpriseCard(null);
    onSelectTopic(topic);
  };

  const applyIdea = (idea) => {
    focusIdeaRef.current = true;
    setSurpriseCard(null);
    if (showCustomIdea && customIdea === idea) {
      ideaRef.current?.focus();
      focusIdeaRef.current = false;
    }
    onCustomIdeaChange?.(idea);
    setReplacement(null);
    setShowSavedIdeas(false);
    onSelectTopic("custom");
  };

  const suggestIdea = (idea, trigger) => {
    if (customIdea?.trim() && customIdea !== idea) {
      replacementTriggerRef.current = trigger;
      setReplacement(idea);
      return;
    }
    applyIdea(idea);
  };

  const buildSurprise = (previousIdea) => {
    const twistList = isYiddish ? SURPRISE_TWISTS.yi : isHebrew ? SURPRISE_TWISTS.he : SURPRISE_TWISTS.en;
    for (let attempt = 0; attempt < 5; attempt++) {
      const randomTopic = TOPIC_CARDS[Math.floor(Math.random() * TOPIC_CARDS.length)];
      const randomTwist = twistList[Math.floor(Math.random() * twistList.length)];
      const topicLabel = getTopicLabel(randomTopic, t);
      const idea = isHebrew
        ? `סיפור על ${topicLabel} ${randomTwist}`
        : isYiddish
          ? `אַ מעשׂה וועגן ${topicLabel} ${randomTwist}`
          : `A story about ${topicLabel.toLowerCase()} ${randomTwist}`;
      if (idea !== previousIdea || attempt === 4) {
        surpriseSeqRef.current += 1;
        return { seq: surpriseSeqRef.current, topicId: randomTopic.id, topicLabel, idea };
      }
    }
    return null;
  };

  const handleSurpriseMe = (event) => {
    try { playSurpriseSound(); } catch { /* silent fallback */ }
    if (event?.currentTarget) surpriseTriggerRef.current = event.currentTarget;
    setReplacement(null);
    setShowSavedIdeas(false);
    setSurpriseCard((prev) => buildSurprise(prev?.idea));
  };

  // The card stays mounted, so the focus stays on this button.
  const handleAnotherIdea = () => {
    try { playSurpriseSound(); } catch { /* silent fallback */ }
    setSurpriseCard((prev) => buildSurprise(prev?.idea));
  };

  const handleTakeSurprise = () => {
    if (!surpriseCard) return;
    const idea = surpriseCard.idea;
    setSurpriseCard(null);
    suggestIdea(idea, surpriseTriggerRef.current);
  };

  const focusRing = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36] dark:focus-visible:outline-[#f5d5a2]";

  return (
    <div className="sp-shell font-sp-body space-y-5 text-sp-ink-900 dark:text-[#fff7e6]" dir={isRTL ? "rtl" : "ltr"}>
      <p className="text-sm leading-relaxed text-sp-ink-600 dark:text-sp-on-night-muted sm:text-base">
        {t("wizard.topic.subtitle")}
      </p>
      <fieldset className="space-y-5">
        <legend className="sr-only">{t("wizard.topic.chooseTopic")}</legend>

        <div className="space-y-3 rounded-sp-md border border-[#e6dac4] bg-[#fffbf0] p-3.5 shadow-sp-1 dark:border-white/10 dark:bg-sp-night-800 sm:p-4">
          <div className="flex flex-wrap gap-2">
            <label
              className={`relative inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-sp-sm border border-[#d9c6a7] bg-sp-card px-3.5 text-sm font-semibold text-sp-ink-900 transition-colors hover:bg-[#f6eddc] has-[:checked]:border-[#b88635] has-[:checked]:bg-[#fef3c7] has-[:checked]:ring-2 has-[:checked]:ring-[#b88635] focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#a56c36] dark:border-white/15 dark:bg-sp-night-900 dark:text-[#fff7e6] dark:hover:bg-sp-night-700 dark:has-[:checked]:bg-[#2c244d] dark:has-[:checked]:ring-[#f5d5a2]`}
            >
              <input
                className="sr-only"
                type="radio"
                name={group}
                value="custom"
                checked={showCustomIdea}
                onChange={() => selectTopic("custom")}
              />
              <PencilLine size={16} className="text-[#8a5a1e] dark:text-[#f5d5a2]" aria-hidden="true" />
              {t("wizard.topic.customIdeaShort")}
            </label>

            <Button
              type="button"
              variant="outline"
              onClick={handleSurpriseMe}
              className={`min-h-11 gap-2 rounded-sp-sm border-[#151a39] bg-[#151a39] text-[#fff7e6] hover:bg-[#1f2752] hover:text-[#fff7e6] dark:border-[#f5d5a2] dark:bg-[#f5d5a2] dark:text-[#151a39] dark:hover:bg-[#ffebc6] ${focusRing}`}
            >
              <Shuffle size={16} className="text-[#f5d5a2] dark:text-[#151a39]" aria-hidden="true" />
              {t("surpriseMe")}
            </Button>

            <Button
              type="button"
              variant="outline"
              disabled={!ownerId}
              aria-expanded={showSavedIdeas}
              aria-controls={savedIdeasId}
              onClick={() => {
                if (!showSavedIdeas) setSavedStatus("loading");
                setReplacement(null);
                setSurpriseCard(null);
                setShowSavedIdeas((value) => !value);
              }}
              className={`min-h-11 gap-2 rounded-sp-sm border-[#d9c6a7] bg-sp-card text-sp-ink-900 hover:bg-[#f6eddc] dark:border-white/15 dark:bg-sp-night-900 dark:text-[#fff7e6] dark:hover:bg-sp-night-700 ${focusRing}`}
            >
              <Lightbulb size={16} className="text-[#8a5a1e] dark:text-[#f5d5a2]" aria-hidden="true" />
              {t("wizard.topic.useSavedIdea")}
            </Button>

            {typeof window !== "undefined" && window.AudioContext && (
              <button
                type="button"
                aria-pressed={soundEnabled}
                onClick={() => setSoundEnabled((enabled) => !enabled)}
                className={`inline-flex min-h-11 items-center gap-2 rounded-sp-sm px-3 text-sm font-medium text-sp-ink-600 hover:bg-[#f2e8d5] aria-pressed:bg-[#fef3c7] aria-pressed:text-[#784b0f] dark:text-sp-on-night-muted dark:hover:bg-sp-night-700 dark:aria-pressed:bg-[#2c244d] dark:aria-pressed:text-[#f5d5a2] ${focusRing}`}
              >
                <Music size={16} aria-hidden="true" />
                {t("spxWizard.surpriseSound")}
              </button>
            )}
          </div>

          {/* Surprise Me interactive page-turn card reveal (< 600ms, plain on reduced motion) */}
          <div style={{ perspective: "1000px" }}>
            <AnimatePresence mode="wait">
              {surpriseCard && (
                <motion.div
                  key="surprise-card"
                  initial={prefersReduced ? false : { opacity: 0, rotateY: isRTL ? 14 : -14, y: 8, scale: 0.98 }}
                  animate={{ opacity: 1, rotateY: 0, y: 0, scale: 1 }}
                  exit={prefersReduced ? { opacity: 0 } : { opacity: 0, rotateY: isRTL ? -10 : 10, scale: 0.98 }}
                  transition={{ duration: prefersReduced ? 0 : 0.42, ease: [0.22, 1, 0.36, 1] }}
                  style={{ transformOrigin: isRTL ? "right center" : "left center" }}
                  role="region"
                  aria-live="polite"
                  aria-label={t("spxWizard.topic.surpriseCardTitle")}
                  className="overflow-hidden rounded-sp-md border-2 border-[#d9b46c] bg-sp-card shadow-sp-2 dark:border-[#f5d5a2]/40 dark:bg-sp-night-900"
                >
                  <div className="flex flex-col sm:flex-row items-stretch">
                    <div className="relative sm:w-36 shrink-0 bg-[#151a39] overflow-hidden">
                      <img
                        src={`/images/spx/topics/${surpriseCard.topicId}.webp`}
                        alt=""
                        aria-hidden="true"
                        className="h-32 sm:h-full w-full object-cover opacity-90"
                      />
                    </div>
                    <div className="flex-1 p-4 sm:p-5 flex flex-col justify-between gap-4 text-start">
                      <div className="space-y-2">
                        <span className="inline-flex items-center gap-1.5 rounded-sp-pill bg-[#fef3c7] px-3 py-1 text-xs font-semibold text-[#784b0f] dark:bg-[#2c244d] dark:text-[#f5d5a2]">
                          <Sparkles size={13} aria-hidden="true" />
                          {t("spxWizard.topic.surpriseCardTitle")}
                        </span>
                        <p className="font-sp-display text-lg sm:text-xl font-bold leading-snug text-sp-ink-900 dark:text-[#fff7e6]" dir="auto">
                          {surpriseCard.idea}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2.5">
                        <Button
                          type="button"
                          onClick={handleTakeSurprise}
                          className={`min-h-11 gap-2 rounded-sp-sm bg-[#e7b249] hover:bg-[#d99b26] text-[#151a39] font-semibold border-0 shadow-sm ${focusRing}`}
                        >
                          <Check size={16} aria-hidden="true" />
                          {t("spxWizard.topic.takeThisIdea")}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={handleAnotherIdea}
                          className={`min-h-11 gap-2 rounded-sp-sm border-[#d9c6a7] bg-sp-paper text-sp-ink-900 hover:bg-[#f2e8d5] dark:border-white/15 dark:bg-sp-night-800 dark:text-[#fff7e6] dark:hover:bg-sp-night-700 ${focusRing}`}
                        >
                          <RefreshCw size={15} aria-hidden="true" />
                          {t("spxWizard.topic.anotherIdea")}
                        </Button>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {showCustomIdea && (
            <div className="space-y-2 rounded-sp-sm border border-[#e6dac4] bg-sp-card p-3.5 dark:border-white/10 dark:bg-sp-night-900">
              <label htmlFor={customIdeaId} className="block text-sm font-semibold text-sp-ink-900 dark:text-[#fff7e6]">
                {t("wizard.topic.tellUsIdea")}
              </label>
              <Textarea
                ref={ideaRef}
                id={customIdeaId}
                value={customIdea || ""}
                onChange={(event) => onCustomIdeaChange?.(event.target.value)}
                placeholder={t("ideaPlaceholder")}
                dir="auto"
                rows={3}
                className={`min-h-24 resize-y rounded-sp-sm border-[#d9c6a7] bg-sp-paper text-base dark:border-white/15 dark:bg-sp-night-800 ${focusRing}`}
              />
            </div>
          )}

          <section
            id={savedIdeasId}
            hidden={!showSavedIdeas}
            className="space-y-2 rounded-sp-sm border border-[#e6dac4] bg-sp-card p-3.5 dark:border-white/10 dark:bg-sp-night-900"
          >
            <h2 className="font-sp-display text-sm font-semibold text-sp-ink-900 dark:text-[#fff7e6]">
              {t("wizard.topic.savedIdeasTitle")}
            </h2>
            {savedStatus === "loading" && (
              <p role="status" className="text-sm text-sp-ink-600 dark:text-sp-on-night-muted">
                {t("spxWizard.topic.savedLoading")}
              </p>
            )}
            {savedStatus === "error" && (
              <div className="space-y-2">
                <p role="alert" className="text-sm text-sp-ink-600 dark:text-sp-on-night-muted">
                  {t("spxWizard.topic.savedError")}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className={`min-h-11 rounded-sp-sm border-[#d9c6a7] ${focusRing}`}
                  onClick={() => {
                    setSavedStatus("loading");
                    setRetryCount((count) => count + 1);
                  }}
                >
                  {t("spxWizard.topic.retry")}
                </Button>
              </div>
            )}
            {savedStatus === "ready" && (savedIdeas.length === 0 ? (
              <p role="status" className="text-sm text-sp-ink-600 dark:text-sp-on-night-muted">
                {t("wizard.topic.noSavedIdeas")}
              </p>
            ) : (
              <ul className="grid gap-2">
                {savedIdeas.map((idea) => (
                  <li key={idea.id}>
                    <button
                      type="button"
                      onClick={(event) =>
                        suggestIdea([idea.title, idea.description].filter(Boolean).join(": "), event.currentTarget)
                      }
                      className={`block min-h-11 w-full rounded-sp-sm border border-[#e6dac4] px-3 py-2 text-start hover:bg-[#fffbf0] dark:border-white/10 dark:hover:bg-sp-night-800 ${focusRing}`}
                    >
                      <span className="block break-words text-sm font-semibold text-sp-ink-900 dark:text-[#fff7e6]" dir="auto">
                        {idea.title}
                      </span>
                      {idea.description && (
                        <span className="mt-1 line-clamp-2 text-sm text-sp-ink-600 dark:text-sp-on-night-muted" dir="auto">
                          {idea.description}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            ))}
          </section>

          {replacement && (
            <div className="space-y-2.5 rounded-sp-sm border border-[#d9b46c] bg-[#fef3c7]/70 p-3.5 dark:border-[#f5d5a2]/35 dark:bg-sp-night-900">
              <div role="status">
                <p className="text-sm font-semibold text-sp-ink-900 dark:text-[#fff7e6]">
                  {t("spxWizard.topic.replacePrompt")}
                </p>
                <p className="mt-1 break-words text-sm text-sp-ink-600 dark:text-sp-on-night-muted" dir="auto">
                  {replacement}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  className={`min-h-11 rounded-sp-sm bg-[#151a39] text-[#fff7e6] hover:bg-[#1f2752] dark:bg-[#f5d5a2] dark:text-[#151a39] ${focusRing}`}
                  onClick={() => applyIdea(replacement)}
                >
                  {t("spxWizard.topic.replace")}
                </Button>
                <Button
                  ref={keepIdeaRef}
                  type="button"
                  variant="outline"
                  className={`min-h-11 rounded-sp-sm border-[#d9c6a7] bg-sp-card dark:border-white/15 dark:bg-sp-night-800 ${focusRing}`}
                  onClick={() => {
                    setReplacement(null);
                    replacementTriggerRef.current?.focus();
                  }}
                >
                  {t("spxWizard.topic.keep")}
                </Button>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-1">
          <h2 className="font-sp-display text-base font-semibold text-sp-ink-900 dark:text-[#fff7e6]">
            {t("spxWizard.topic.scenes")}
          </h2>
          <p role="status" className="text-sm font-medium text-[#784b0f] dark:text-[#f5d5a2]">
            {selectedLabel && t("spxWizard.topic.selected", { topic: selectedLabel })}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {TOPIC_CARDS.map((topic) => (
            <IllustratedChoice
              key={topic.id}
              group={group}
              value={topic.id}
              checked={selectedTopic === topic.id}
              onSelect={selectTopic}
              src={`/images/spx/topics/${topic.id}.webp`}
              label={getTopicLabel(topic, t)}
              className="aspect-[4/5] w-full sm:aspect-square"
            />
          ))}
        </div>
      </fieldset>
    </div>
  );
}

export { TOPIC_CARDS };

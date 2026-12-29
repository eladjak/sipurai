import { useEffect, useId, useState, useRef } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { moderateInput } from "@/utils/content-moderation";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, Trash2, UserPlus, User, BookOpen, Star, Check, Shuffle, Wand2 } from "lucide-react";
import BookPhotoCharacter from "@/components/characters/BookPhotoCharacter";
import useCharacterSelector from "@/hooks/useCharacterSelector";
import { useI18n } from "@/components/i18n/i18nProvider";
import "@/styles/sp-tokens.css";
import "@/styles/sp-fonts.css";

const CHARACTER_TEMPLATES = [
  { id: "brave_hero", en: "Brave Hero", he: "גיבור אמיץ", yi: "מוטיקער העלד", traits: "brave, kind, helpful", field: "bg-[#c96a2b] text-[#fff8eb] dark:bg-[#8c4318]", accent: "bg-[#f5d5a2]/25 border-[#f5d5a2]/45" },
  { id: "smart_detective", en: "Smart Detective", he: "בלש חכם", yi: "קלוגער דעטעקטיוו", traits: "clever, curious, observant", field: "bg-[#26466d] text-[#fff8eb] dark:bg-[#1b3250]", accent: "bg-[#d6e4f5]/20 border-[#d6e4f5]/40" },
  { id: "friendly_animal", en: "Friendly Animal", he: "חיה ידידותית", yi: "פֿרײַנדלעכע חיה", traits: "loyal, playful, gentle", field: "bg-[#b88635] text-[#fff8eb] dark:bg-[#7d5a1f]", accent: "bg-[#fef3c7]/25 border-[#fef3c7]/45" },
  { id: "magical_fairy", en: "Magical Fairy", he: "פיה קסומה", yi: "כּישוף פֿייע", traits: "magical, cheerful, wise", field: "bg-[#9d4c6e] text-[#fff8eb] dark:bg-[#6e314b]", accent: "bg-[#fce7f3]/20 border-[#fce7f3]/40" },
  { id: "space_explorer", en: "Space Explorer", he: "חוקר חלל", yi: "קאָסמאָס פֿאָרשער", traits: "adventurous, scientific, brave", field: "bg-[#151a39] text-[#fff7e6] dark:bg-[#111530]", accent: "bg-[#f5d5a2]/20 border-[#f5d5a2]/40" },
  { id: "princess", en: "Princess", he: "נסיכה", yi: "פּרינצעסין", traits: "kind, wise, resourceful", field: "bg-[#a94f5d] text-[#fff8eb] dark:bg-[#73323d]", accent: "bg-[#ffe4e6]/20 border-[#ffe4e6]/40" },
  { id: "pirate", en: "Pirate", he: "פיראט", yi: "פּיראַט", traits: "adventurous, clever, bold", field: "bg-[#3d4c5c] text-[#fff8eb] dark:bg-[#293440]", accent: "bg-[#e2e8f0]/20 border-[#e2e8f0]/35" },
  { id: "robot", en: "Robot Friend", he: "חבר רובוט", yi: "ראָבאָט פֿרײַנד", traits: "smart, helpful, funny", field: "bg-[#2a6b73] text-[#fff8eb] dark:bg-[#1d4c52]", accent: "bg-[#ccfbf1]/20 border-[#ccfbf1]/40" },
  { id: "dragon", en: "Friendly Dragon", he: "דרקון ידידותי", yi: "פֿרײַנדלעכער דראַקאָן", traits: "strong, protective, warm", field: "bg-[#2f6b4f] text-[#fff8eb] dark:bg-[#1f4a36]", accent: "bg-[#d1fae5]/20 border-[#d1fae5]/40" },
  { id: "wizard", en: "Wizard", he: "קוסם", yi: "מכשף", traits: "wise, powerful, mentoring", field: "bg-[#433368] text-[#fff8eb] dark:bg-[#2e2249]", accent: "bg-[#f5d5a2]/20 border-[#f5d5a2]/40" },
];

const SURPRISE_CHARACTERS = {
  en: ["Tiny Talking Mouse", "Invisible Friend", "Cloud Surfer", "Time-Traveling Kid", "Moon Princess"],
  he: ["עכבר מדבר קטנטן", "חבר בלתי נראה", "גולש ענן", "ילד נוסע בזמן", "נסיכת הירח"],
  yi: ["קליינע רעדנדיקע מײַז", "אומזעיִקער פֿרײַנד", "וואָלקן גליטשער", "קינד וואָס פֿאָרט אין צײַט", "פּרינצעסין פֿון דער לבֿנה"],
};

function resolveTemplateName(template, language, t) {
  const key = `spxWizard.characterTemplates.${template.id}`;
  const translated = t?.(key);
  if (translated && translated !== key) return translated;
  if (language === "hebrew") return template.he;
  if (language === "yiddish") return template.yi;
  return template.en;
}

function resolveTemplateAlt(name, language, t) {
  const key = "spxWizard.characterTemplates.alt";
  const translated = t?.(key, { name });
  if (translated && translated !== key) return translated;
  if (language === "hebrew") return `איור דמות: ${name}`;
  if (language === "yiddish") return `בילד פֿון כאַראַקטער: ${name}`;
  return `Character illustration: ${name}`;
}

function TemplatePortraitCard({ template, name, alt, isSelected, onSelect, index, prefersReduced }) {
  const [imgState, setImgState] = useState("loading");
  const isLoaded = imgState === "loaded";

  return (
    <motion.button
      type="button"
      initial={prefersReduced ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={prefersReduced ? { duration: 0 } : { delay: index * 0.03, duration: 0.25, ease: "easeOut" }}
      onClick={onSelect}
      aria-pressed={isSelected}
      aria-label={name}
      className={[
        "group relative flex flex-col overflow-hidden rounded-sp-md text-start cursor-pointer",
        "bg-sp-card dark:bg-sp-night-800 border",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36] dark:focus-visible:outline-[#f5d5a2]",
        "motion-safe:transition-transform motion-safe:duration-200 motion-safe:hover:-translate-y-0.5 active:translate-y-0",
        isSelected
          ? "border-[#b88635] ring-2 ring-[#b88635] dark:border-[#f5d5a2] dark:ring-[#f5d5a2] shadow-sp-2"
          : "border-[#e6dac4] dark:border-white/10 hover:border-[#c9a870] dark:hover:border-[#f5d5a2]/45 shadow-sp-1",
      ].join(" ")}
    >
      {isSelected && (
        <span
          className="absolute top-2.5 end-2.5 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-[#151a39] text-[#f5d5a2] dark:bg-[#f5d5a2] dark:text-[#151a39] shadow-sm ring-2 ring-sp-card dark:ring-sp-night-800"
          aria-hidden="true"
        >
          <Check className="h-4 w-4 stroke-[2.5]" />
        </span>
      )}

      <div className={`relative aspect-square w-full overflow-hidden ${template.field}`}>
        {!isLoaded && (
          <div
            aria-hidden="true"
            data-title={name}
            className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center select-none after:content-[attr(data-title)] after:font-sp-display after:text-lg sm:after:text-xl after:font-bold after:leading-snug after:tracking-tight"
          >
            <span className={`mb-3 h-10 w-10 rounded-full border ${template.accent}`} />
          </div>
        )}

        {imgState !== "error" && (
          <img
            src={`/images/spx/characters/${template.id}.webp`}
            alt={alt}
            width={311}
            height={308}
            loading="lazy"
            onLoad={() => setImgState("loaded")}
            onError={() => setImgState("error")}
            className={`absolute inset-0 h-full w-full object-cover motion-safe:transition-opacity motion-safe:duration-300 ${isLoaded ? "opacity-100" : "opacity-0"}`}
          />
        )}
      </div>

      <div
        className={[
          "w-full px-3 py-2.5 border-t text-center transition-colors",
          isSelected
            ? "bg-[#fef3c7] border-[#e8c670] dark:bg-[#2c244d] dark:border-[#f5d5a2]/30"
            : "bg-[#fffbf0] border-[#e6dac4] dark:bg-sp-night-800 dark:border-white/10",
        ].join(" ")}
      >
        <span className="block font-sp-display text-sm sm:text-base font-semibold text-sp-ink-900 dark:text-[#fff7e6] leading-snug line-clamp-2">
          {name}
        </span>
      </div>
    </motion.button>
  );
}

/**
 * CharacterPicker - Unified character selection with warm portrait cards.
 */
export default function CharacterPicker({
  selectedCharacters,
  onCharactersChange,
  ownerId,
  bookStyle,
  isRTL,
  language,
}) {
  const { t } = useI18n();
  const prefersReduced = useReducedMotion();
  const isHebrew = language === "hebrew";
  const isYiddish = language === "yiddish";
  const [showCustomInput, setShowCustomInput] = useState(false);
  const [customCharacterName, setCustomCharacterName] = useState("");
  const [customTraits, setCustomTraits] = useState("");
  const [customError, setCustomError] = useState("");
  const [addedName, setAddedName] = useState("");
  const formId = useId();
  const addCustomButton = useRef(null);
  const nameInput = useRef(null);
  const { savedCharacters, isLoading, entityToSelection, reload } = useCharacterSelector(ownerId);

  useEffect(() => {
    if (showCustomInput) nameInput.current?.focus();
  }, [showCustomInput]);

  const selectedRef = useRef(selectedCharacters);
  selectedRef.current = selectedCharacters;
  const updateSelection = (next) => {
    selectedRef.current = next;
    onCharactersChange(next);
  };

  const toggleCharacter = (charSelection) => {
    const current = selectedRef.current;
    updateSelection(
      current.some((c) => c.id === charSelection.id)
        ? current.filter((c) => c.id !== charSelection.id)
        : [...current, charSelection]
    );
  };

  const toggleTemplate = (template) => {
    const name = resolveTemplateName(template, language, t);
    toggleCharacter({
      id: template.id,
      name,
      traits: template.traits,
      emoji: null,
      avatar: null, // the saved book must not get a picture address of the site as its reference picture
      portrait: `/images/spx/characters/${template.id}.webp`,
      isTemplate: true,
      isEntity: false,
    });
  };

  const toggleEntity = (entity) => {
    toggleCharacter(entityToSelection(entity));
  };

  const closeCustomInput = () => {
    setShowCustomInput(false);
    setCustomCharacterName("");
    setCustomTraits("");
    setCustomError("");
    addCustomButton.current?.focus();
  };

  const addCustomCharacter = (event) => {
    event.preventDefault();
    const name = moderateInput(customCharacterName.trim(), "name");
    const traits = moderateInput(customTraits.trim(), "description");
    const blocked = name.blocked || traits.blocked;
    if (blocked || !name.sanitized?.trim()) {
      setCustomError(blocked ? t("wizard.error.inappropriateContent") : t("characterPicker.customNameError"));
      return;
    }
    const customChar = {
      id: `custom_${crypto.randomUUID()}`,
      name: name.sanitized.trim(),
      traits: traits.sanitized.trim(),
      emoji: null,
      avatar: null,
      isTemplate: false,
      isEntity: false,
    };
    updateSelection([...selectedRef.current, customChar]);
    setAddedName(customChar.name);
    closeCustomInput();
  };

  const removeCharacter = (charId) => {
    updateSelection(selectedRef.current.filter((c) => c.id !== charId));
  };

  const handleSurpriseMe = () => {
    const ids = ["tiny_mouse", "invisible_friend", "cloud_surfer", "time_traveler", "moon_princess"];
    const available = ids
      .map((id, index) => ({ id, index }))
      .filter(({ id }) => !selectedRef.current.some((c) => c.id === id));
    if (!available.length) return;
    const { id, index } = available[Math.floor(Math.random() * available.length)];
    const names = isYiddish ? SURPRISE_CHARACTERS.yi : isHebrew ? SURPRISE_CHARACTERS.he : SURPRISE_CHARACTERS.en;
    updateSelection([
      ...selectedRef.current,
      {
        id,
        name: names[index],
        traits: "mysterious, magical, surprising",
        emoji: null,
        avatar: null,
        portrait: `/images/spx/characters/${id}.webp`, // shown here only, never saved as a reference picture
        isTemplate: false,
        isEntity: false,
      },
    ]);
  };

  const hasSavedCharacters = savedCharacters.length > 0;
  const focusRing = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36] dark:focus-visible:outline-[#f5d5a2]";

  return (
    <div className="sp-shell font-sp-body space-y-6 text-sp-ink-900 dark:text-[#fff7e6]" dir={isRTL ? "rtl" : "ltr"}>
      <div className="text-center mb-2">
        <h2 className="font-sp-display text-2xl md:text-3xl font-bold text-sp-ink-900 dark:text-[#fff7e6] mb-1.5">
          {t("characterPicker.title")}
        </h2>
        <p className="text-sp-ink-600 dark:text-sp-on-night-muted text-base">
          {t("characterPicker.subtitle")}
        </p>
      </div>

      <BookPhotoCharacter
        key={ownerId}
        ownerId={ownerId}
        bookStyle={bookStyle}
        onSaved={(entity) => {
          const selection = entityToSelection(entity);
          if (!selectedRef.current.some((character) => character.id === selection.id)) {
            updateSelection([...selectedRef.current, selection]);
          }
          void reload();
        }}
      />

      <div className="flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={handleSurpriseMe}
          aria-label={t("characterPicker.surpriseLabel")}
          className={`inline-flex min-h-12 items-center gap-2.5 px-6 py-2.5 rounded-sp-sm font-semibold text-base bg-[#151a39] hover:bg-[#1f2752] text-[#fff7e6] dark:bg-[#f5d5a2] dark:hover:bg-[#ffebc6] dark:text-[#151a39] shadow-sp-1 motion-safe:transition-colors ${focusRing}`}
        >
          <Shuffle className="h-4 w-4 text-[#f5d5a2] dark:text-[#151a39]" aria-hidden="true" />
          <span>{t("characterPicker.surpriseButton")}</span>
          <Wand2 className="h-4 w-4 text-[#f5d5a2] dark:text-[#151a39]" aria-hidden="true" />
        </button>

        <Button
          ref={addCustomButton}
          type="button"
          variant="outline"
          aria-expanded={showCustomInput}
          aria-controls={formId}
          onClick={() => {
            setAddedName("");
            if (showCustomInput) closeCustomInput();
            else setShowCustomInput(true);
          }}
          className={`min-h-12 gap-2 rounded-sp-sm border-[#d9c6a7] bg-sp-card text-sp-ink-900 hover:bg-[#fffbf0] dark:border-white/15 dark:bg-sp-night-800 dark:text-[#fff7e6] dark:hover:bg-sp-night-700 ${focusRing}`}
        >
          <UserPlus className="h-4 w-4 text-[#8a5a1e] dark:text-[#f5d5a2]" aria-hidden="true" />
          {t("characterPicker.addCustomButton")}
        </Button>
      </div>

      <div id={formId} hidden={!showCustomInput}>
        {showCustomInput && (
          <form
            onSubmit={addCustomCharacter}
            onChange={() => setCustomError("")}
            aria-label={t("characterPicker.addCustomButton")}
            className="space-y-4 rounded-sp-md border border-[#e6dac4] bg-[#fffbf0] p-4 sm:p-5 dark:border-white/10 dark:bg-sp-night-800 shadow-sp-1"
          >
            <p className="text-sm text-sp-ink-600 dark:text-sp-on-night-muted">{t("characterPicker.customHint")}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="min-w-0 space-y-2">
                <Label htmlFor={`${formId}-name`} className="text-sp-ink-900 dark:text-[#fff7e6]">
                  {t("characterPicker.charNameLabel")}
                </Label>
                <Input
                  ref={nameInput}
                  id={`${formId}-name`}
                  value={customCharacterName}
                  onChange={(event) => setCustomCharacterName(event.target.value)}
                  dir="auto"
                  placeholder={t("wizard.characters.namePlaceholder")}
                  maxLength={50}
                  required
                  className={`min-h-11 rounded-sp-sm border-[#d9c6a7] bg-sp-card dark:border-white/15 dark:bg-sp-night-900/60 ${focusRing}`}
                />
              </div>
              <div className="min-w-0 space-y-2">
                <Label htmlFor={`${formId}-traits`} className="text-sp-ink-900 dark:text-[#fff7e6]">
                  {t("characterPicker.customTraits")}
                </Label>
                <Input
                  id={`${formId}-traits`}
                  value={customTraits}
                  onChange={(event) => setCustomTraits(event.target.value)}
                  dir="auto"
                  placeholder={t("characterEditor.personalityPlaceholder")}
                  maxLength={160}
                  className={`min-h-11 rounded-sp-sm border-[#d9c6a7] bg-sp-card dark:border-white/15 dark:bg-sp-night-900/60 ${focusRing}`}
                />
              </div>
            </div>
            {customError && (
              <p role="alert" className="text-sm font-semibold text-sp-danger dark:text-red-300">
                {customError}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                disabled={!customCharacterName.trim()}
                className={`min-h-11 rounded-sp-sm bg-[#151a39] text-[#fff7e6] hover:bg-[#1f2752] dark:bg-[#f5d5a2] dark:text-[#151a39] dark:hover:bg-[#ffebc6] ${focusRing}`}
              >
                <Plus className="h-4 w-4 me-1.5" aria-hidden="true" />
                {t("characterPicker.addButton")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                className={`min-h-11 rounded-sp-sm text-sp-ink-600 hover:bg-[#f2e8d5] dark:text-sp-on-night-muted dark:hover:bg-sp-night-700 ${focusRing}`}
                onClick={closeCustomInput}
              >
                {t("characterPicker.cancelButton")}
              </Button>
            </div>
          </form>
        )}
      </div>
      <span role="status" className="sr-only">
        {addedName && t("characterPicker.customAdded", { name: addedName })}
      </span>

      {selectedCharacters.length > 0 && (
        <div className="p-4 rounded-sp-md border border-[#e6dac4] bg-[#fffbf0] dark:border-white/10 dark:bg-sp-night-800 shadow-sp-1">
          <p className="text-sm font-semibold mb-3 text-[#784b0f] dark:text-[#f5d5a2]">
            {t("characterPicker.selectedCount", { count: selectedCharacters.length })}
          </p>
          <div className="flex flex-wrap gap-2">
            <AnimatePresence initial={false}>
              {selectedCharacters.map((char) => (
                <motion.div
                  key={char.id}
                  initial={prefersReduced ? false : { opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
                  transition={{ duration: prefersReduced ? 0 : 0.18 }}
                  className={`flex min-w-0 max-w-full items-center gap-2 ps-3 pe-1 py-1 rounded-sp-pill border shadow-sm ${
                    char.isChildSelf
                      ? "bg-[#fef3c7] border-[#d99b26] dark:bg-[#3a2e16] dark:border-[#f5d5a2]"
                      : "bg-sp-card border-[#e6dac4] dark:bg-sp-night-900 dark:border-white/15"
                  }`}
                >
                  {char.isChildSelf ? (
                    <Star className="h-3.5 w-3.5 text-[#b88635] fill-[#f5d5a2]" aria-hidden="true" />
                  ) : (char.avatar || char.portrait) ? (
                    <Avatar className="h-6 w-6">
                      <AvatarImage src={char.avatar || char.portrait} alt="" />
                      <AvatarFallback className="bg-[#f2e8d5] text-sp-ink-900 dark:bg-sp-night-700 dark:text-[#f5d5a2] text-[10px]">
                        <User className="h-3 w-3" aria-hidden="true" />
                      </AvatarFallback>
                    </Avatar>
                  ) : (
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#f2e8d5] text-[#784b0f] dark:bg-sp-night-700 dark:text-[#f5d5a2]" aria-hidden="true">
                      <User className="h-3.5 w-3.5" />
                    </span>
                  )}
                  <span className="min-w-0 break-words text-sm font-semibold text-sp-ink-900 dark:text-[#fff7e6]">
                    {char.name}
                  </span>
                  {char.isChildSelf && (
                    <span className="text-xs text-[#784b0f] dark:text-[#f5d5a2] font-medium">
                      {char.label}
                    </span>
                  )}
                  <button
                    onClick={() => removeCharacter(char.id)}
                    type="button"
                    className={`inline-flex size-11 shrink-0 items-center justify-center rounded-full text-sp-ink-500 hover:bg-sp-danger-50 hover:text-sp-danger dark:text-sp-on-night-muted dark:hover:bg-red-950/40 dark:hover:text-red-300 ${focusRing}`}
                    aria-label={t("characterPicker.removeChar", { name: char.name })}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </div>
      )}

      {isLoading ? (
        <div>
          <p className="text-sm font-semibold mb-3 text-sp-ink-600 dark:text-sp-on-night-muted">
            {t("characterPicker.myCharacters")}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {Array(4).fill(0).map((_, i) => (
              <Skeleton key={i} className="aspect-square rounded-sp-md" />
            ))}
          </div>
        </div>
      ) : hasSavedCharacters ? (
        <div>
          <p className="text-sm font-semibold mb-3 text-[#784b0f] dark:text-[#f5d5a2] flex items-center gap-1.5">
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            {t("characterPicker.myCharacters")}
          </p>
          <div
            className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4"
            role="group"
            aria-label={t("characterPicker.myCharacters")}
          >
            {savedCharacters.map((entity) => {
              const selectionId = `entity_${entity.id}`;
              const isSelected = selectedCharacters.some((c) => c.id === selectionId);
              return (
                <button
                  key={entity.id}
                  type="button"
                  onClick={() => toggleEntity(entity)}
                  aria-pressed={isSelected}
                  aria-label={entity.name}
                  className={[
                    "relative flex flex-col items-center p-4 rounded-sp-md border cursor-pointer overflow-hidden text-center motion-safe:transition-transform motion-safe:duration-200 motion-safe:hover:-translate-y-0.5",
                    focusRing,
                    isSelected
                      ? "bg-[#fef3c7] border-[#b88635] ring-2 ring-[#b88635] dark:bg-[#2c244d] dark:border-[#f5d5a2] dark:ring-[#f5d5a2] shadow-sp-2"
                      : "bg-sp-card border-[#e6dac4] hover:border-[#c9a870] dark:bg-sp-night-800 dark:border-white/10 shadow-sp-1",
                  ].join(" ")}
                >
                  {isSelected && (
                    <span className="absolute top-2.5 end-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#151a39] text-[#f5d5a2] dark:bg-[#f5d5a2] dark:text-[#151a39] shadow-sm" aria-hidden="true">
                      <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                    </span>
                  )}
                  <Avatar className="h-16 w-16 mb-2.5 border-2 border-[#e6dac4] dark:border-white/15 shadow-sm">
                    <AvatarImage src={entity.primary_image_url} alt={entity.name} />
                    <AvatarFallback className="bg-[#f2e8d5] text-[#784b0f] dark:bg-sp-night-700 dark:text-[#f5d5a2]">
                      <User className="h-7 w-7" aria-hidden="true" />
                    </AvatarFallback>
                  </Avatar>
                  <span className="font-sp-display text-sm font-semibold text-sp-ink-900 dark:text-[#fff7e6] line-clamp-1">
                    {entity.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div>
        <p className="text-sm font-semibold mb-3 text-sp-ink-600 dark:text-sp-on-night-muted">
          {t("characterPicker.quickTemplates")}
        </p>
        <div
          className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4"
          role="group"
          aria-label={t("characterPicker.templateLabel")}
        >
          {CHARACTER_TEMPLATES.map((template, index) => {
            const isSelected = selectedCharacters.some((c) => c.id === template.id);
            const name = resolveTemplateName(template, language, t);
            const alt = resolveTemplateAlt(name, language, t);
            return (
              <TemplatePortraitCard
                key={template.id}
                template={template}
                name={name}
                alt={alt}
                isSelected={isSelected}
                onSelect={() => toggleTemplate(template)}
                index={index}
                prefersReduced={prefersReduced}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}

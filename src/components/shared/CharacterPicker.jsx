import { useEffect, useId, useState, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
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

const CHARACTER_TEMPLATES = [
  {
    id: "brave_hero",
    emoji: "🦸",
    en: "Brave Hero",
    he: "גיבור אמיץ",
    traits: "brave, kind, helpful",
    gradient: "from-yellow-400 via-orange-400 to-red-400",
    bg: "from-yellow-50 to-orange-50 dark:from-yellow-950/40 dark:to-orange-950/40"
  },
  {
    id: "smart_detective",
    emoji: "🔍",
    en: "Smart Detective",
    he: "בלש חכם",
    traits: "clever, curious, observant",
    gradient: "from-blue-400 via-indigo-400 to-violet-500",
    bg: "from-blue-50 to-indigo-50 dark:from-blue-950/40 dark:to-indigo-950/40"
  },
  {
    id: "friendly_animal",
    emoji: "🐻",
    en: "Friendly Animal",
    he: "חיה ידידותית",
    traits: "loyal, playful, gentle",
    gradient: "from-amber-400 via-yellow-400 to-orange-400",
    bg: "from-amber-50 to-yellow-50 dark:from-amber-950/40 dark:to-yellow-950/40"
  },
  {
    id: "magical_fairy",
    emoji: "🧚",
    en: "Magical Fairy",
    he: "פיה קסומה",
    traits: "magical, cheerful, wise",
    gradient: "from-pink-400 via-fuchsia-400 to-purple-500",
    bg: "from-pink-50 to-fuchsia-50 dark:from-pink-950/40 dark:to-fuchsia-950/40"
  },
  {
    id: "space_explorer",
    emoji: "🚀",
    en: "Space Explorer",
    he: "חוקר חלל",
    traits: "adventurous, scientific, brave",
    gradient: "from-indigo-500 via-purple-500 to-violet-600",
    bg: "from-indigo-50 to-purple-50 dark:from-indigo-950/40 dark:to-purple-950/40"
  },
  {
    id: "princess",
    emoji: "👸",
    en: "Princess",
    he: "נסיכה",
    traits: "kind, wise, resourceful",
    gradient: "from-rose-400 via-pink-400 to-fuchsia-400",
    bg: "from-rose-50 to-pink-50 dark:from-rose-950/40 dark:to-pink-950/40"
  },
  {
    id: "pirate",
    emoji: "🏴‍☠️",
    en: "Pirate",
    he: "פיראט",
    traits: "adventurous, clever, bold",
    gradient: "from-slate-500 via-gray-500 to-zinc-600",
    bg: "from-slate-50 to-gray-50 dark:from-slate-950/40 dark:to-gray-950/40"
  },
  {
    id: "robot",
    emoji: "🤖",
    en: "Robot Friend",
    he: "חבר רובוט",
    traits: "smart, helpful, funny",
    gradient: "from-cyan-400 via-sky-400 to-blue-500",
    bg: "from-cyan-50 to-sky-50 dark:from-cyan-950/40 dark:to-sky-950/40"
  },
  {
    id: "dragon",
    emoji: "🐉",
    en: "Friendly Dragon",
    he: "דרקון ידידותי",
    traits: "strong, protective, warm",
    gradient: "from-emerald-400 via-green-400 to-teal-500",
    bg: "from-emerald-50 to-green-50 dark:from-emerald-950/40 dark:to-green-950/40"
  },
  {
    id: "wizard",
    emoji: "🧙",
    en: "Wizard",
    he: "קוסם",
    traits: "wise, powerful, mentoring",
    gradient: "from-violet-500 via-purple-500 to-indigo-600",
    bg: "from-violet-50 to-purple-50 dark:from-violet-950/40 dark:to-purple-950/40"
  },
];

const SURPRISE_CHARACTERS = {
  en: ["Tiny Talking Mouse", "Invisible Friend", "Cloud Surfer", "Time-Traveling Kid", "Moon Princess"],
  he: ["עכבר מדבר קטנטן", "חבר בלתי נראה", "גולש ענן", "ילד נוסע בזמן", "נסיכת הירח"]
};


const cardVariants = {
  hidden: { opacity: 0, scale: 0.85, y: 16 },
  visible: (i) => ({
    opacity: 1,
    scale: 1,
    y: 0,
    transition: { delay: i * 0.04, duration: 0.3, ease: "easeOut" }
  })
};

/**
 * CharacterPicker - Unified character selection with visual gradient cards.
 * "Surprise Me" button, My Characters, Quick Templates, and Add Custom.
 */
export default function CharacterPicker({
  selectedCharacters,
  onCharactersChange,
  ownerId,
  bookStyle,
  isRTL,
  language
}) {
  const { t } = useI18n();
  const isHebrew = language === "hebrew";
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
  const updateSelection = (next) => { selectedRef.current = next; onCharactersChange(next); };

  const toggleCharacter = (charSelection) => {
    const current = selectedRef.current;
    updateSelection(current.some((c) => c.id === charSelection.id)
      ? current.filter((c) => c.id !== charSelection.id)
      : [...current, charSelection]);
  };

  const toggleTemplate = (template) => {
    const charSelection = {
      id: template.id,
      name: isHebrew ? template.he : template.en,
      traits: template.traits,
      emoji: template.emoji,
      avatar: null,
      isTemplate: true,
      isEntity: false,
    };
    toggleCharacter(charSelection);
  };

  const toggleEntity = (entity) => {
    const charSelection = entityToSelection(entity);
    toggleCharacter(charSelection);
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
      emoji: "🧑",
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
    const available = ids.map((id, index) => ({ id, index })).filter(({ id }) => !selectedRef.current.some((c) => c.id === id));
    if (!available.length) return;
    const { id, index } = available[Math.floor(Math.random() * available.length)];
    const names = isHebrew ? SURPRISE_CHARACTERS.he : SURPRISE_CHARACTERS.en;
    updateSelection([...selectedRef.current, { id, name: names[index], traits: "mysterious, magical, surprising", emoji: null, avatar: `/images/spx/characters/${id}.webp`, isTemplate: false, isEntity: false }]);
  };

  const hasSavedCharacters = savedCharacters.length > 0;

  return (
    <div className="space-y-6" dir={isRTL ? "rtl" : "ltr"}>
      {/* Header */}
      <div className="text-center mb-2">
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
        >
          <h2 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white mb-2">
            {t("characterPicker.title")}
          </h2>
        </motion.div>
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.15 }}
        >
          <p className="text-gray-500 dark:text-gray-400 text-base">
            {t("characterPicker.subtitle")}
          </p>
        </motion.div>
      </div>

      <BookPhotoCharacter key={ownerId} ownerId={ownerId} bookStyle={bookStyle} onSaved={entity => {
        const selection = entityToSelection(entity);
        if (!selectedRef.current.some(character => character.id === selection.id)) {
          updateSelection([...selectedRef.current, selection]);
        }
        void reload();
      }} />

      {/* Surprise Me! */}
      <div className="flex flex-wrap justify-center gap-3">
        <motion.button
          onClick={handleSurpriseMe}
          whileHover={{ scale: 1.06, y: -2 }}
          whileTap={{ scale: 0.95 }}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          aria-label={t("characterPicker.surpriseLabel")}
          className="
            relative flex items-center gap-3 px-7 py-3 rounded-2xl font-bold text-base
            bg-gradient-to-r from-violet-500 via-purple-500 to-fuchsia-500
            text-white shadow-lg shadow-purple-300/50
            hover:shadow-xl hover:shadow-purple-400/50
            transition-shadow duration-200 overflow-hidden
          "
        >
          <Shuffle className="h-5 w-5 relative z-10" aria-hidden="true" />
          <span className="relative z-10">{t("characterPicker.surpriseButton")}</span>
          <Wand2 className="h-5 w-5 relative z-10" aria-hidden="true" />
        </motion.button>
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
          className="min-h-11 gap-2 rounded-2xl"
        >
          <UserPlus aria-hidden="true" />
          {t("characterPicker.addCustomButton")}
        </Button>
      </div>
      <div id={formId} hidden={!showCustomInput}>
        {showCustomInput && <form onSubmit={addCustomCharacter} onChange={() => setCustomError("")}
          aria-label={t("characterPicker.addCustomButton")}
          className="space-y-4 rounded-2xl bg-purple-50 p-4 dark:bg-purple-950/30">
          <p className="text-sm text-gray-700 dark:text-gray-300">{t("characterPicker.customHint")}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="min-w-0 space-y-2">
              <Label htmlFor={`${formId}-name`}>{t("characterPicker.charNameLabel")}</Label>
              <Input ref={nameInput} id={`${formId}-name`} value={customCharacterName}
                onChange={(event) => setCustomCharacterName(event.target.value)} dir="auto"
                placeholder={t("wizard.characters.namePlaceholder")} maxLength={50} required className="min-h-11" />
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor={`${formId}-traits`}>{t("characterPicker.customTraits")}</Label>
              <Input id={`${formId}-traits`} value={customTraits} onChange={(event) => setCustomTraits(event.target.value)}
                dir="auto" placeholder={t("characterEditor.personalityPlaceholder")} maxLength={160} className="min-h-11" />
            </div>
          </div>
          {customError && <p role="alert" className="text-sm font-semibold text-red-800 dark:text-red-300">{customError}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={!customCharacterName.trim()} className="min-h-11 rounded-xl bg-purple-700 text-white hover:bg-purple-800">
              <Plus aria-hidden="true" />{t("characterPicker.addButton")}
            </Button>
            <Button type="button" variant="ghost" className="min-h-11" onClick={closeCustomInput}>
              {t("characterPicker.cancelButton")}
            </Button>
          </div>
        </form>}
      </div>
      <span role="status" className="sr-only">{addedName && t("characterPicker.customAdded", { name: addedName })}</span>

      {/* Selected characters display */}
      {selectedCharacters.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-4 bg-gradient-to-br from-purple-50 to-indigo-50 dark:from-purple-950/30 dark:to-indigo-950/30 rounded-2xl border border-purple-100 dark:border-purple-900/50"
        >
          <p className="text-sm font-semibold mb-3 text-purple-700 dark:text-purple-300">
            {t("characterPicker.selectedCount", { count: selectedCharacters.length })}
          </p>
          <div className="flex flex-wrap gap-2">
            <AnimatePresence>
              {selectedCharacters.map((char) => (
                <motion.div
                  key={char.id}
                  initial={{ opacity: 0, scale: 0.7 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.7 }}
                  transition={{ type: "spring", stiffness: 400, damping: 20 }}
                  className={`flex min-w-0 max-w-full items-center gap-2 px-3 py-2 rounded-xl shadow-sm ${
                    char.isChildSelf
                      ? "bg-gradient-to-r from-yellow-100 to-amber-100 dark:from-yellow-900/40 dark:to-amber-900/40 ring-2 ring-yellow-400"
                      : "bg-white dark:bg-gray-800 ring-1 ring-purple-200 dark:ring-purple-800"
                  }`}
                >
                  {char.isChildSelf ? (
                    <Star className="h-3.5 w-3.5 text-yellow-500 fill-yellow-400" aria-hidden="true" />
                  ) : char.avatar ? (
                    <Avatar className="h-5 w-5">
                      <AvatarImage src={char.avatar} alt={char.name} />
                      <AvatarFallback className="text-[10px]"><User className="h-3 w-3" /></AvatarFallback>
                    </Avatar>
                  ) : char.emoji ? (
                    <span className="text-base leading-none" aria-hidden="true">{char.emoji}</span>
                  ) : (
                    <User className="h-3.5 w-3.5 text-purple-600" />
                  )}
                  <span className={`min-w-0 break-words text-sm font-semibold ${char.isChildSelf ? "text-yellow-800 dark:text-yellow-200" : "text-gray-800 dark:text-gray-200"}`}>
                    {char.name}
                  </span>
                  {char.isChildSelf && (
                    <span className="text-xs text-yellow-600 dark:text-yellow-400 font-medium">
                      {char.label}
                    </span>
                  )}
                  <button
                    onClick={() => removeCharacter(char.id)}
                    type="button"
                    className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30"
                    aria-label={t("characterPicker.removeChar", { name: char.name })}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </motion.div>
      )}

      {/* My Characters section */}
      {isLoading ? (
        <div>
          <p className="text-sm font-semibold mb-3 text-purple-700 dark:text-purple-300">
            {t("characterPicker.myCharacters")}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {Array(4).fill(0).map((_, i) => (
              <Skeleton key={i} className="h-28 rounded-2xl" />
            ))}
          </div>
        </div>
      ) : hasSavedCharacters ? (
        <div>
          <p className="text-sm font-semibold mb-3 text-purple-700 dark:text-purple-300 flex items-center gap-1.5">
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            {t("characterPicker.myCharacters")}
          </p>
          <div
            className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3"
            role="group"
            aria-label={t("characterPicker.myCharacters")}
          >
            {savedCharacters.map((entity, index) => {
              const selectionId = `entity_${entity.id}`;
              const isSelected = selectedCharacters.some((c) => c.id === selectionId);
              return (
                <motion.button
                  key={entity.id}
                  custom={index}
                  variants={cardVariants}
                  initial="hidden"
                  animate="visible"
                  whileHover={{ scale: 1.05, y: -3 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => toggleEntity(entity)}
                  aria-pressed={isSelected}
                  aria-label={entity.name}
                  className={`
                    relative flex flex-col items-center p-4 rounded-2xl transition-all duration-200 cursor-pointer overflow-hidden
                    ${isSelected
                      ? "bg-gradient-to-br from-purple-100 to-indigo-100 dark:from-purple-900/50 dark:to-indigo-900/50 ring-2 ring-purple-500 shadow-lg shadow-purple-200/50"
                      : "bg-gradient-to-br from-gray-50 to-slate-50 dark:from-gray-800 dark:to-slate-800 hover:shadow-md border border-gray-200 dark:border-gray-700"
                    }
                  `}
                >
                  {isSelected && (
                    <motion.div
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      className="absolute top-2 right-2 w-5 h-5 bg-purple-600 rounded-full flex items-center justify-center shadow-sm"
                      aria-hidden="true"
                    >
                      <Check className="h-3 w-3 text-white" />
                    </motion.div>
                  )}
                  <Avatar className="h-14 w-14 mb-2.5 border-2 border-purple-200 dark:border-purple-800 shadow-sm">
                    <AvatarImage src={entity.primary_image_url} alt={entity.name} />
                    <AvatarFallback className="bg-gradient-to-br from-purple-100 to-indigo-100 dark:from-purple-900 dark:to-indigo-900 text-purple-600 dark:text-purple-300">
                      <User className="h-6 w-6" />
                    </AvatarFallback>
                  </Avatar>
                  <span className="text-xs font-semibold text-gray-800 dark:text-gray-200 text-center line-clamp-1">
                    {entity.name}
                  </span>
                </motion.button>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Quick Templates */}
      <div>
        <p className="text-sm font-semibold mb-3 text-gray-600 dark:text-gray-400">
          {t("characterPicker.quickTemplates")}
        </p>
        <div
          className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3"
          role="group"
          aria-label={t("characterPicker.templateLabel")}
        >
          {CHARACTER_TEMPLATES.map((template, index) => {
            const isSelected = selectedCharacters.some((c) => c.id === template.id);
            return (
              <motion.button
                key={template.id}
                custom={index}
                variants={cardVariants}
                initial="hidden"
                animate="visible"
                whileHover={{ scale: 1.05, y: -3 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => toggleTemplate(template)}
                aria-pressed={isSelected}
                aria-label={isHebrew ? template.he : template.en}
                className={`
                  relative flex flex-col items-center p-4 rounded-2xl transition-all duration-200 cursor-pointer overflow-hidden
                  bg-gradient-to-br ${template.bg}
                  ${isSelected
                    ? "ring-2 ring-purple-500 shadow-lg shadow-purple-200/50"
                    : "hover:shadow-md border border-transparent hover:border-gray-200 dark:hover:border-gray-600 shadow-sm"
                  }
                `}
              >
                {isSelected && (
                  <motion.div
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    className="absolute top-2 right-2 w-5 h-5 bg-purple-600 rounded-full flex items-center justify-center shadow-sm z-10"
                    aria-hidden="true"
                  >
                    <Check className="h-3 w-3 text-white" />
                  </motion.div>
                )}
                <img src={`/images/spx/characters/${template.id}.webp`} alt="" aria-hidden="true" className="w-full h-32 sm:h-40 rounded-xl object-cover mb-2.5" />
                <span className="text-xs md:text-sm font-semibold text-gray-800 dark:text-gray-200 text-center line-clamp-2 w-full">
                  {isHebrew ? template.he : template.en}
                </span>
              </motion.button>
            );
          })}
        </div>
      </div>

    </div>
  );
}

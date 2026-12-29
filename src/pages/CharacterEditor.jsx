import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { createPageUrl } from '@/utils';
import { useI18n } from '@/components/i18n/i18nProvider';
import BookPhotoCharacter from '@/components/characters/BookPhotoCharacter';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { Character } from '@/entities/Character';
import useGamification from '@/hooks/useGamification';
import { GenerateImage, InvokeLLM } from '@/integrations/Core';
import { buildSafetyPromptPrefix } from '@/utils/content-moderation';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/components/ui/use-toast';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Loader2, Sparkles, Wand2, User, Save, ArrowLeft, Trash2, Camera, Eye, Palette, Star } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import '@/styles/sp-tokens.css';
import '@/styles/sp-fonts.css';
import '@/styles/storybook-banner.css';

const fadeUp = {
  hidden: { opacity: 0, y: 18 },
  visible: (i = 0) => ({
    opacity: 1,
    y: 0,
    transition: { delay: i * 0.08, duration: 0.35, ease: "easeOut" }
  })
};

export default function CharacterEditor() {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const { toast } = useToast();
    const { t, isRTL } = useI18n();
    const prefersReduced = useReducedMotion();
    const { user } = useCurrentUser();
    const [photoOpen, setPhotoOpen] = useState(false);
    const gamification = useGamification();

    const [character, setCharacter] = useState({
        id: null,
        name: '',
        gender: 'neutral',
        age: 5,
        personality: '',
        appearance: '',
        art_style: 'cartoon',
        primary_image_url: ''
    });
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);
    const [isGeneratingImage, setIsGeneratingImage] = useState(false);
    const [isGeneratingDetails, setIsGeneratingDetails] = useState(false);

    useEffect(() => {
        const id = searchParams.get('id');
        const name = searchParams.get('name');
        const data = searchParams.get('data');

        const loadCharacter = async (characterId) => {
            try {
                const fetchedCharacter = await Character.get(characterId);
                setCharacter(fetchedCharacter);
            } catch (error) {
                toast({
                    title: t("characterEditor.errorLoad"),
                    variant: "destructive",
                });
                // Redirect to Characters list — don't show blank create form
                navigate(createPageUrl("Characters"));
                return;
            } finally {
                setIsLoading(false);
            }
        };

        if (id) {
            loadCharacter(id);
        } else if (data) {
            try {
                const parsedData = JSON.parse(decodeURIComponent(data));
                setCharacter(prev => ({ ...prev, ...parsedData }));
            } catch (error) {
                // silently handled
            } finally {
                setIsLoading(false);
            }
        } else if (name) {
            setCharacter(prev => ({ ...prev, name: decodeURIComponent(name) }));
            setIsLoading(false);
        } else {
            setIsLoading(false);
        }
    }, [searchParams]);

    const handleInputChange = (field, value) => {
        setCharacter(prev => ({ ...prev, [field]: value }));
    };

    const generateCharacterImage = useCallback(async () => {
        setIsGeneratingImage(true);
        try {
            const safetyPrefix = buildSafetyPromptPrefix('5-10');
            const prompt = safetyPrefix + `A ${character.gender === 'boy' ? 'boy' : character.gender === 'girl' ? 'girl' : 'child'} character named ${character.name}, age ${character.age}, with ${character.appearance}. Style: ${character.art_style}. Child-friendly, wholesome illustration.`;
            const response = await GenerateImage({
                prompt: prompt,
                quality: 'standard',
                size: '1024x1024'
            });
            const imageUrl = typeof response === 'string' ? response : response.url;
            setCharacter(prev => ({ ...prev, primary_image_url: imageUrl }));
            toast({
                title: t("characterEditor.imageGenerated"),
                description: t("characterEditor.imageGeneratedDesc"),
            });
        } catch (error) {
            toast({
                variant: "destructive",
                title: t("characterEditor.imageGenerateFailed"),
                description: t("characterEditor.tryAgain"),
            });
        } finally {
            setIsGeneratingImage(false);
        }
    }, [character]);

    const generateCharacterDetails = useCallback(async () => {
        setIsGeneratingDetails(true);
        try {
            const safetyPrefix = buildSafetyPromptPrefix('5-10');
            const prompt = safetyPrefix + `Generate a name, age (a number between 4 and 10), gender (boy/girl/neutral), personality, and appearance for a fictional child character. Focus on positive, child-friendly traits. Provide the output as a JSON object with keys: "name", "age", "gender", "personality", "appearance". Example: {"name": "Lily", "age": 7, "gender": "girl", "personality": "Brave and adventurous, loves to explore.", "appearance": "Long brown hair, big blue eyes, wears a red dress."}`;

            const parsedDetails = await InvokeLLM({
                prompt: prompt,
                temperature: 0.7,
                max_tokens: 500,
                response_json_schema: {
                    type: "object",
                    properties: {
                        name: { type: "string" },
                        age: { type: "number" },
                        gender: { type: "string" },
                        personality: { type: "string" },
                        appearance: { type: "string" }
                    }
                }
            });
            setCharacter(prev => ({
                ...prev,
                name: parsedDetails.name || prev.name,
                age: parsedDetails.age || prev.age,
                gender: parsedDetails.gender || prev.gender,
                personality: parsedDetails.personality || prev.personality,
                appearance: parsedDetails.appearance || prev.appearance,
            }));
            toast({
                title: t("characterEditor.detailsGenerated"),
                description: t("characterEditor.detailsGeneratedDesc"),
            });
        } catch (error) {
            toast({
                variant: "destructive",
                title: t("characterEditor.detailsGenerateFailed"),
                description: t("characterEditor.tryAgain"),
            });
        } finally {
            setIsGeneratingDetails(false);
        }
    }, []);

    const handleSave = async () => {
        if (!character.name || !character.personality || !character.appearance) {
             toast({
                 variant: "destructive",
                 title: t("characterEditor.missingInfo"),
                 description: t("characterEditor.missingFields")
             });
             return;
        }

        setIsSaving(true);
        try {
            const isNewCharacter = character.id === null;
            if (isNewCharacter) {
                const newCharacter = await Character.create(character);
                toast({ title: t("characterEditor.successCreate") });
                gamification.awardXP("character_created");
                gamification.incrementStat("totalCharacters");
                setCharacter(prev => ({ ...prev, id: newCharacter.id }));
                navigate(`${createPageUrl('CharacterEditor')}?id=${newCharacter.id}`);
            } else {
                await Character.update(character.id, character);
                toast({ title: t("characterEditor.successUpdate") });
            }
        } catch (error) {
            toast({
                variant: "destructive",
                title: (character.id === null) ? t("characterEditor.errorCreate") : t("characterEditor.errorUpdate")
            });
        } finally {
            setIsSaving(false);
        }
    };

    const handleDelete = async () => {
        setIsDeleting(true);
        try {
            await Character.delete(character.id);
            toast({ title: t("characterEditor.successDelete") });
            navigate(createPageUrl('Characters'));
        } catch (error) {
            toast({
                variant: "destructive",
                title: t("characterEditor.errorDelete")
            });
        } finally {
            setIsDeleting(false);
        }
    };

    const isNew = character.id === null;

    if (isLoading) {
        return (
            <div className="sp-shell flex justify-center items-center h-dvh bg-[#f8f1e3]/55 dark:bg-sp-night-900" role="status">
                <Loader2 className="h-10 w-10 animate-spin text-[#151a39] dark:text-[#f5d5a2]" aria-hidden="true" />
                <span className="sr-only">{t("characters.loadingAria")}</span>
            </div>
        );
    }

    const fieldClass = "min-h-11 rounded-sp-sm bg-sp-paper dark:bg-sp-night-900/60 border-[#d9c6a7] dark:border-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36]";
    const cardClass = "rounded-sp-md shadow-sp-1 border border-[#e6dac4] dark:border-white/10 bg-sp-card dark:bg-sp-night-800";
    const iconBadgeClass = "flex items-center justify-center w-8 h-8 rounded-lg bg-[#f8f1e3] dark:bg-[#f5d5a2]/15 text-[#151a39] dark:text-[#f5d5a2] border border-[#e6dac4] dark:border-[#f5d5a2]/25 shrink-0";

    return (
        <div className="sp-shell min-h-dvh bg-[#f8f1e3]/55 dark:bg-sp-night-900 font-sp-body text-sp-ink-900 dark:text-sp-on-night" dir={isRTL ? "rtl" : "ltr"}>
            <div className="max-w-5xl mx-auto py-4 md:py-6">

                <motion.div
                    initial={prefersReduced ? false : { opacity: 0, y: -12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: prefersReduced ? 0 : 0.35 }}
                    className="storybook-banner storybook-banner--characters mx-4 md:mx-6 mb-6 rounded-sp-lg px-5 py-6 md:mb-8 md:px-8 border border-[#f5d5a2]/20 shadow-sp-1"
                >
                    <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                            <button
                                type="button"
                                onClick={() => navigate(createPageUrl('Characters'))}
                                className="flex items-center justify-center size-11 shrink-0 rounded-sp-sm bg-white/15 hover:bg-white/25 text-[#fff7e6] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sp-gold-400 motion-safe:transition-colors"
                                aria-label={t("characterEditor.back")}
                            >
                                <ArrowLeft className="h-5 w-5 rtl:rotate-180" aria-hidden="true" />
                            </button>
                            <div className="text-start">
                                <h1 className="font-sp-display text-2xl md:text-3xl font-bold text-[#fff7e6]">
                                    {isNew ? t("characterEditor.createNew") : t("characterEditor.editCharacter")}
                                </h1>
                                {!isNew && character.name && (
                                    <p className="text-[#fff0d5] mt-0.5 text-sm">{character.name}</p>
                                )}
                            </div>
                        </div>

                        <Button
                            type="button"
                            onClick={generateCharacterDetails}
                            disabled={isGeneratingDetails || photoOpen}
                            className="min-h-11 bg-[#f5d5a2] hover:bg-[#ffebc6] text-[#151a39] shadow-sp-1 rounded-sp-sm font-semibold gap-2 shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sp-gold-400"
                        >
                            {isGeneratingDetails
                                ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                : <Sparkles className="h-4 w-4" aria-hidden="true" />
                            }
                            {t("characterEditor.generateDetails")}
                        </Button>
                    </div>
                </motion.div>

                <div className="px-4 md:px-6 mb-5">
                    <BookPhotoCharacter key={user?.id} ownerId={user?.id} draft={character} onOpenChange={setPhotoOpen}
                        disabled={isSaving || isDeleting || isGeneratingImage || isGeneratingDetails}
                        onSaved={saved => setCharacter(previous => ({ ...previous, ...saved }))} />
                </div>

                <div hidden={photoOpen}>
                <div className="px-4 md:px-6 pb-8 grid grid-cols-1 md:grid-cols-3 gap-6">

                    <div className="md:col-span-2 space-y-5">
                        <motion.div custom={0} variants={fadeUp} initial={prefersReduced ? false : "hidden"} animate="visible">
                            <Card className={cardClass}>
                                <CardHeader className="pb-3 text-start">
                                    <CardTitle className="font-sp-display text-base flex items-center gap-2.5 text-sp-ink-900 dark:text-[#fff7e6]">
                                        <span className={iconBadgeClass}>
                                            <User className="h-4 w-4" aria-hidden="true" />
                                        </span>
                                        {t("characterEditor.basicInfo")}
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="space-y-4 text-start">
                                    <div>
                                        <Label htmlFor="name" className="text-sm font-medium mb-1.5 block text-start text-sp-ink-900 dark:text-[#fff0d5]">
                                            {t("characterEditor.name")}
                                        </Label>
                                        <Input
                                            id="name"
                                            value={character.name}
                                            onChange={(e) => handleInputChange('name', e.target.value)}
                                            className={fieldClass}
                                            dir={isRTL ? "rtl" : "ltr"}
                                        />
                                    </div>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div>
                                            <Label htmlFor="age" className="text-sm font-medium mb-1.5 block text-start text-sp-ink-900 dark:text-[#fff0d5]">
                                                {t("characterEditor.age")}
                                            </Label>
                                            <Input
                                                id="age"
                                                type="number"
                                                inputMode="numeric"
                                                dir="ltr"
                                                value={character.age}
                                                onChange={(e) => handleInputChange('age', e.target.valueAsNumber || '')}
                                                className={fieldClass}
                                            />
                                        </div>
                                        <div>
                                            <Label htmlFor="gender" className="text-sm font-medium mb-1.5 block text-start text-sp-ink-900 dark:text-[#fff0d5]">
                                                {t("characterEditor.gender")}
                                            </Label>
                                            <Select dir={isRTL ? "rtl" : "ltr"} value={character.gender} onValueChange={(val) => handleInputChange('gender', val)}>
                                                <SelectTrigger id="gender" className={fieldClass}><SelectValue /></SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="boy">{t("characterEditor.boy")}</SelectItem>
                                                    <SelectItem value="girl">{t("characterEditor.girl")}</SelectItem>
                                                    <SelectItem value="neutral">{t("characterEditor.neutral")}</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    </div>
                                </CardContent>
                            </Card>
                        </motion.div>

                        <motion.div custom={1} variants={fadeUp} initial={prefersReduced ? false : "hidden"} animate="visible">
                            <Card className={cardClass}>
                                <CardHeader className="pb-3 text-start">
                                    <CardTitle className="font-sp-display text-base flex items-center gap-2.5 text-sp-ink-900 dark:text-[#fff7e6]">
                                        <span className={iconBadgeClass}>
                                            <Star className="h-4 w-4" aria-hidden="true" />
                                        </span>
                                        {t("characterEditor.personalityAppearance")}
                                    </CardTitle>
                                    <CardDescription className="text-start text-sp-ink-600 dark:text-sp-on-night-muted">
                                        {t("characterEditor.personalityDesc")}
                                    </CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-4 text-start">
                                    <div>
                                        <Label htmlFor="personality" className="text-sm font-medium mb-1.5 block text-start text-sp-ink-900 dark:text-[#fff0d5]">
                                            {t("characterEditor.personality")}
                                        </Label>
                                        <Textarea
                                            id="personality"
                                            placeholder={t("characterEditor.personalityPlaceholder")}
                                            value={character.personality}
                                            onChange={(e) => handleInputChange('personality', e.target.value)}
                                            rows={4}
                                            className="rounded-sp-sm resize-none bg-sp-paper dark:bg-sp-night-900/60 border-[#d9c6a7] dark:border-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36]"
                                            dir={isRTL ? "rtl" : "ltr"}
                                        />
                                    </div>
                                    <div>
                                        <Label htmlFor="appearance" className="text-sm font-medium mb-1.5 block text-start text-sp-ink-900 dark:text-[#fff0d5]">
                                            {t("characterEditor.appearance")}
                                        </Label>
                                        <Textarea
                                            id="appearance"
                                            placeholder={t("characterEditor.appearancePlaceholder")}
                                            value={character.appearance}
                                            onChange={(e) => handleInputChange('appearance', e.target.value)}
                                            rows={4}
                                            className="rounded-sp-sm resize-none bg-sp-paper dark:bg-sp-night-900/60 border-[#d9c6a7] dark:border-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36]"
                                            dir={isRTL ? "rtl" : "ltr"}
                                        />
                                    </div>
                                </CardContent>
                            </Card>
                        </motion.div>
                    </div>

                    <div className="space-y-5">
                        <motion.div custom={2} variants={fadeUp} initial={prefersReduced ? false : "hidden"} animate="visible">
                            <Card className={`${cardClass} overflow-hidden`}>
                                <CardHeader className="pb-3 text-start">
                                    <CardTitle className="font-sp-display text-base flex items-center gap-2.5 text-sp-ink-900 dark:text-[#fff7e6]">
                                        <span className={iconBadgeClass}>
                                            <Palette className="h-4 w-4" aria-hidden="true" />
                                        </span>
                                        {t("characterEditor.visuals")}
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="space-y-4">
                                    <div className="text-start">
                                        <Label htmlFor="art_style" className="text-sm font-medium mb-1.5 block text-start text-sp-ink-900 dark:text-[#fff0d5]">
                                            {t("characterEditor.artStyle")}
                                        </Label>
                                        <Select dir={isRTL ? "rtl" : "ltr"} value={character.art_style} onValueChange={(val) => handleInputChange('art_style', val)}>
                                            <SelectTrigger id="art_style" className={fieldClass}><SelectValue /></SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="cartoon">{t("characterEditor.styleCartoon")}</SelectItem>
                                                <SelectItem value="disney">{t("characterEditor.styleDisney")}</SelectItem>
                                                <SelectItem value="pixar">{t("characterEditor.stylePixar")}</SelectItem>
                                                <SelectItem value="watercolor">{t("characterEditor.styleWatercolor")}</SelectItem>
                                                <SelectItem value="sketch">{t("characterEditor.styleSketch")}</SelectItem>
                                                <SelectItem value="realistic">{t("characterEditor.styleRealistic")}</SelectItem>
                                                <SelectItem value="anime">{t("characterEditor.styleAnime")}</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>

                                    <div className="flex flex-col items-center gap-3">
                                        <div className="relative w-full aspect-square max-w-[260px] rounded-sp-md overflow-hidden border-2 border-[#e6dac4] dark:border-[#f5d5a2]/30 shadow-sp-1 bg-[#151a39]">
                                            {character.primary_image_url ? (
                                                <img
                                                    src={character.primary_image_url}
                                                    alt={character.name || t("characterEditor.preview")}
                                                    className="w-full h-full object-cover object-top"
                                                />
                                            ) : (
                                                <div className="relative w-full h-full">
                                                    <img
                                                        src="/images/character-workshop.jpg"
                                                        alt=""
                                                        aria-hidden="true"
                                                        className="w-full h-full object-cover opacity-35"
                                                    />
                                                    <div className="absolute inset-0 flex items-center justify-center bg-[#151a39]/40">
                                                        <User className="h-16 w-16 text-[#f5d5a2]/80" aria-hidden="true" />
                                                    </div>
                                                </div>
                                            )}
                                            {isGeneratingImage && (
                                                <div className="absolute inset-0 bg-[#151a39]/45 flex items-center justify-center">
                                                    <Loader2 className="h-8 w-8 animate-spin text-[#f5d5a2]" aria-hidden="true" />
                                                </div>
                                            )}
                                        </div>

                                        {character.name && (
                                            <div className="text-center">
                                                <p className="font-sp-display font-semibold text-sp-ink-900 dark:text-[#fff7e6]">{character.name}</p>
                                                {character.age > 0 && (
                                                    <p className="text-xs text-sp-ink-600 dark:text-sp-on-night-muted">
                                                        {character.age} · {character.gender && t(`characterEditor.${character.gender}`)}
                                                    </p>
                                                )}
                                            </div>
                                        )}

                                        <Input
                                            aria-label={t("characterEditor.imageUrlPlaceholder")}
                                            placeholder={t("characterEditor.imageUrlPlaceholder")}
                                            value={character.primary_image_url}
                                            onChange={(e) => handleInputChange('primary_image_url', e.target.value)}
                                            className={`${fieldClass} text-xs`}
                                            dir="ltr"
                                        />

                                        <Button
                                            type="button"
                                            onClick={generateCharacterImage}
                                            disabled={isGeneratingImage || !character.name || !character.appearance}
                                            className="w-full min-h-11 rounded-sp-sm bg-[#f5d5a2] hover:bg-[#ffebc6] text-[#151a39] font-semibold shadow-sp-1 gap-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36] motion-safe:transition-colors"
                                        >
                                            {isGeneratingImage
                                                ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                                : <Wand2 className="h-4 w-4" aria-hidden="true" />
                                            }
                                            {isGeneratingImage
                                                ? t("characterEditor.generating")
                                                : t("characterEditor.generateImage")
                                            }
                                        </Button>

                                        {character.primary_image_url && (
                                            <Button
                                                type="button"
                                                variant="outline"
                                                className="w-full min-h-11 rounded-sp-sm border-[#d9c6a7] text-sp-ink-900 hover:bg-[#f8f1e3] dark:border-white/20 dark:text-[#fff7e6] dark:hover:bg-sp-night-700 gap-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36]"
                                                onClick={() => window.open(character.primary_image_url, '_blank', 'noopener,noreferrer')}
                                            >
                                                <Eye className="h-4 w-4" aria-hidden="true" />
                                                {t("characterEditor.viewImage")}
                                            </Button>
                                        )}
                                    </div>
                                </CardContent>
                            </Card>
                        </motion.div>

                        <motion.div custom={3} variants={fadeUp} initial={prefersReduced ? false : "hidden"} animate="visible" className="space-y-3">
                            <Button
                                type="button"
                                onClick={handleSave}
                                disabled={isSaving}
                                className="w-full min-h-12 rounded-sp-sm bg-[#151a39] hover:bg-[#1f2752] text-[#fff7e6] dark:bg-[#f5d5a2] dark:hover:bg-[#ffebc6] dark:text-[#151a39] font-semibold shadow-sp-1 gap-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36] motion-safe:transition-colors"
                            >
                                {isSaving
                                    ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                    : <Save className="h-4 w-4" aria-hidden="true" />
                                }
                                {isNew ? t("characterEditor.createCharacter") : t("characterEditor.saveChanges")}
                            </Button>

                            {!isNew && (
                                <AlertDialog>
                                    <AlertDialogTrigger asChild>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            disabled={isDeleting}
                                            className="w-full min-h-11 rounded-sp-sm border-sp-danger/35 text-sp-danger hover:bg-sp-danger-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950/30 gap-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sp-danger"
                                        >
                                            {isDeleting
                                                ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                                : <Trash2 className="h-4 w-4" aria-hidden="true" />
                                            }
                                            {t("characterEditor.deleteCharacter")}
                                        </Button>
                                    </AlertDialogTrigger>
                                    <AlertDialogContent className="rounded-sp-md">
                                        <AlertDialogHeader>
                                            <AlertDialogTitle>{t("characterEditor.deleteCharacter")}</AlertDialogTitle>
                                            <AlertDialogDescription>
                                                {t("characterEditor.deleteConfirm")}
                                            </AlertDialogDescription>
                                        </AlertDialogHeader>
                                        <AlertDialogFooter>
                                            <AlertDialogCancel className="min-h-11 rounded-sp-sm">{t("characterEditor.cancelBtn")}</AlertDialogCancel>
                                            <AlertDialogAction
                                                className="min-h-11 bg-destructive text-destructive-foreground hover:bg-destructive/90 rounded-sp-sm"
                                                onClick={handleDelete}
                                            >
                                                {t("characterEditor.deleteCharacter")}
                                            </AlertDialogAction>
                                        </AlertDialogFooter>
                                    </AlertDialogContent>
                                </AlertDialog>
                            )}
                        </motion.div>
                    </div>
                </div>
                </div>
            </div>
        </div>
    );
}

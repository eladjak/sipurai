
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useI18n } from "@/components/i18n/i18nProvider";
import { StoryIdea } from "@/entities/StoryIdea";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import {
  InvokeLLM
} from "@/integrations/Core";
import { createPageUrl } from "@/utils";
import { moderateInput, buildSafetyPromptPrefix } from "@/utils/content-moderation";
import {
  Lightbulb,
  Sparkles,
  BookOpen,
  Save,
  RefreshCw,
  Star
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/use-toast";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

// Import components
import IdeaGenerator from "../components/storyIdeas/IdeaGenerator";
import SavedIdeas from "../components/storyIdeas/SavedIdeas";
import DailyPrompt from "../components/storyIdeas/DailyPrompt";
import StorybookArt from "@/components/storybook/StorybookArt";
import "@/styles/sp-tokens.css";
import "@/styles/sp-fonts.css";

// Session key used to hand an idea off to the BookWizard for prefill.
const PENDING_IDEA_KEY = "sipurai_pending_idea";

export default function StoryIdeas() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const { t, language, isRTL } = useI18n();
  const { user: hookUser } = useCurrentUser();
  // currentLanguage: the AI generation language (from user profile, may differ from UI language)
  const [currentLanguage, setCurrentLanguage] = useState("english");
  const [savedIdeas, setSavedIdeas] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("generate");

  // Edit-in-place dialog state for a saved idea
  const [editingIdea, setEditingIdea] = useState(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  // Delete confirmation state
  const [deletingId, setDeletingId] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Daily prompt tab state
  const [dailyPrompt, setDailyPrompt] = useState(null);
  const [isDailyLoading, setIsDailyLoading] = useState(false);

  // New state for idea generation within this page
  const [ideaParams, setIdeaParams] = useState({
    childNames: [],
    childAge: "5-7",
    genres: [],
    themes: [],
    characters: [],
    setting: [],
    additionalDetails: ""
  });
  const [generatedIdea, setGeneratedIdea] = useState(null);
  const [isGenerating, setIsGenerating] = useState(false);

  useEffect(() => {
    const loadUserSettings = async () => {
      try {
        // currentLanguage is the AI generation language from user profile
        const storedLanguage = hookUser?.language || localStorage.getItem("language") || "english";
        setCurrentLanguage(storedLanguage);

        // Load saved ideas
        const ideas = await StoryIdea.list("-created_date", 20);
        setSavedIdeas(ideas);

      } catch (error) {
        toast({ variant: "destructive", description: t("common.loadError") });
      } finally {
        setIsLoading(false);
      }
    };

    loadUserSettings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hookUser]);

  const handleIdeaSaved = async () => {
    // Reload saved ideas
    try {
      const ideas = await StoryIdea.list("-created_date", 20);
      setSavedIdeas(ideas);
    } catch (error) {
      // silently handled
    }
  };
  
  const constructPromptForIdea = (params, targetLanguage) => {
    // Moderate free-text user input
    const moderatedDetails = params.additionalDetails
      ? moderateInput(params.additionalDetails, 'additionalDetails')
      : null;

    if (moderatedDetails && moderatedDetails.blocked) {
      toast({ variant: "destructive", description: t("storyIdeas.inappropriateInput") });
      return null;
    }

    const languageInstruction = targetLanguage === "hebrew" ?
      "יש ליצור את כל התוכן בעברית בלבד. " :
      targetLanguage === "yiddish" ?
      "Create all content in Yiddish only. " :
      "Create all content in English only. ";

    const safetyPrefix = buildSafetyPromptPrefix(params.childAge || '5-10');

    let prompt = `${safetyPrefix}${languageInstruction}Create a detailed children's story idea with the following parameters:\n\n`;

    if (params.childNames && params.childNames.length > 0) {
      prompt += `Main characters: ${params.childNames.join(', ')}\n`;
    }

    if (params.childAge) {
      prompt += `Target age: ${params.childAge} years old\n`;
    }

    if (params.genres && params.genres.length > 0) {
      prompt += `Genre: ${params.genres.join(', ')}\n`;
    }

    if (params.themes && params.themes.length > 0) {
      prompt += `Themes: ${params.themes.join(', ')}\n`;
    }

    if (params.characters && params.characters.length > 0) {
      prompt += `Additional characters: ${params.characters.join(', ')}\n`;
    }

    if (params.setting && params.setting.length > 0) {
      prompt += `Setting: ${params.setting.join(', ')}\n`;
    }

    if (moderatedDetails?.sanitized) {
      prompt += `Additional details: ${moderatedDetails.sanitized}\n`;
    }

    prompt += `\nPlease provide:\n1. A catchy, age-appropriate title\n2. A brief but engaging description (2-3 sentences)\n3. 3-5 key plot points that create a complete story arc\n4. Character development opportunities\n5. A clear moral lesson or educational value\n\nMake sure everything is appropriate for children and engaging for the target age group.`;

    return prompt;
  };
  
  const generateIdea = async () => {
    try {
      setIsGenerating(true);
      setGeneratedIdea(null); // Clear previous idea
      const targetLanguage = currentLanguage;
      const prompt = constructPromptForIdea(ideaParams, targetLanguage);

      // Content moderation blocked the input
      if (!prompt) {
        setIsGenerating(false);
        return;
      }

      const result = await InvokeLLM({
        bookKey: "",
        prompt: prompt,
        response_json_schema: {
          type: "object",
          properties: {
            title: { type: "string" },
            description: { type: "string" },
            plot_points: { type: "array", items: { type: "string" } },
            character_development: { type: "string" },
            moral_lesson: { type: "string" }
          },
          required: ["title", "description", "plot_points", "moral_lesson"]
        }
      });

      if (result) {
        setGeneratedIdea({
            ...result,
            language: targetLanguage,
            parameters: JSON.stringify(ideaParams)
        });
      }
    } catch (error) {
      toast({ variant: "destructive", description: t("storyIdeas.generateError") });
    } finally {
      setIsGenerating(false);
    }
  };
  
  const saveGeneratedIdea = async () => {
      if (!generatedIdea) return;
      try {
          await StoryIdea.create(generatedIdea);
          toast({ description: t("storyIdeas.saveSuccess") });
          handleIdeaSaved(); // Reload saved ideas
          setGeneratedIdea(null); // Clear generated idea after saving
      } catch (error) {
          toast({ variant: "destructive", description: t("storyIdeas.saveFailed") });
      }
  };

  // --- Saved-idea actions (previously dead — now wired end-to-end) ---

  // "Use idea": stash the idea and jump into the book wizard, which prefills
  // the topic/title/description on mount.
  const handleUseIdea = (idea) => {
    if (!idea || !hookUser?.id) return;
    try {
      sessionStorage.setItem(
        PENDING_IDEA_KEY,
        JSON.stringify({
          ownerId: hookUser.id,
          title: idea.title || "",
          description: idea.description || "",
          moral: idea.moral_lesson || "",
          language: idea.language || currentLanguage,
        })
      );
    } catch {
      // sessionStorage unavailable (private mode) — navigate anyway.
    }
    navigate(createPageUrl("BookWizard"));
  };

  const handleEditIdea = (idea) => {
    setEditingIdea({ ...idea });
  };

  const handleSaveEdit = async () => {
    if (!editingIdea?.id) return;
    if (!editingIdea.title?.trim()) {
      toast({ variant: "destructive", description: t("savedIdeas.titleRequired") });
      return;
    }
    try {
      setIsSavingEdit(true);
      await StoryIdea.update(editingIdea.id, {
        title: editingIdea.title.trim(),
        description: editingIdea.description?.trim() || "",
      });
      toast({ description: t("savedIdeas.updateSuccess") });
      setEditingIdea(null);
      await handleIdeaSaved();
    } catch (error) {
      toast({ variant: "destructive", description: t("savedIdeas.updateFailed") });
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingId) return;
    try {
      setIsDeleting(true);
      await StoryIdea.delete(deletingId);
      toast({ description: t("savedIdeas.deleteSuccess") });
      setDeletingId(null);
      await handleIdeaSaved();
    } catch (error) {
      toast({ variant: "destructive", description: t("savedIdeas.deleteFailed") });
    } finally {
      setIsDeleting(false);
    }
  };

  // --- Daily prompt (previously a blank tab — DailyPrompt never received data) ---
  const generateDailyPrompt = async ({ force = false } = {}) => {
    try {
      setIsDailyLoading(true);
      const today = new Date().toDateString();
      if (!force) {
        const cached = localStorage.getItem("dailyPrompt");
        const cacheDate = localStorage.getItem("dailyPromptDate");
        if (cached && cacheDate === today) {
          setDailyPrompt(JSON.parse(cached));
          setIsDailyLoading(false);
          return;
        }
      }

      const safetyPrefix = buildSafetyPromptPrefix("5-10");
      const lang = currentLanguage;
      const languagePrompt =
        lang === "hebrew"
          ? "צור רעיון קצר לסיפור ילדים בעברית לגילאי 5-10. הרעיון צריך להיות מעורר דמיון ומהנה. כלול כותרת קצרה ותיאור קצר (1-2 משפטים). החזר כ-JSON עם השדות title ו-description."
          : lang === "yiddish"
          ? "שרייב אַ קורצן, קינד-פֿרײַנדלעכן פּראָמפּט פֿאַר אַ קינדערגעשיכטע פֿאַר קינדער פֿון 5-10 יאָר. כלל אַ קורצן טיטל און אַ קורצע (1-2 זאַץ) באַשרייַבונג. שיק אַלס JSON מיט טיטל און באַשרייַבונג פֿעלדער."
          : "Generate a creative, child-friendly, short story prompt for children aged 5-10. Include a story title and a brief (1-2 sentence) description. Return as JSON with title and description fields.";

      const result = await InvokeLLM({
        bookKey: "",
        prompt: safetyPrefix + languagePrompt,
        response_json_schema: {
          type: "object",
          properties: {
            title: { type: "string" },
            description: { type: "string" },
          },
        },
      });

      if (result) {
        setDailyPrompt(result);
        localStorage.setItem("dailyPrompt", JSON.stringify(result));
        localStorage.setItem("dailyPromptDate", today);
      }
    } catch (error) {
      toast({ variant: "destructive", description: t("storyIdeas.generateError") });
    } finally {
      setIsDailyLoading(false);
    }
  };

  // Lazily generate the daily prompt the first time the Daily tab is opened.
  useEffect(() => {
    if (activeTab === "daily" && !dailyPrompt && !isDailyLoading) {
      generateDailyPrompt();
    }
  }, [activeTab]);

  const handleSaveDailyPrompt = async () => {
    if (!dailyPrompt) return;
    try {
      await StoryIdea.create({
        title: dailyPrompt.title,
        description: dailyPrompt.description,
        language: currentLanguage,
      });
      toast({ description: t("storyIdeas.saveSuccess") });
      await handleIdeaSaved();
    } catch (error) {
      toast({ variant: "destructive", description: t("storyIdeas.saveFailed") });
    }
  };


  return (
    <div className="sp-shell max-w-6xl mx-auto py-4 md:py-6 font-sp-body text-sp-ink-900 dark:text-sp-on-night" dir={isRTL ? "rtl" : "ltr"}>
      <header className="storybook-surface mb-6">
        <div className="storybook-surface__copy text-start">
          <h1 className="font-sp-display text-2xl font-semibold sm:text-3xl text-[#fff7e6]">{t("storyIdeas.title")}</h1>
          <p className="mt-1 text-sm text-[#fff0d5] sm:text-base">{t("storyIdeas.subtitle")}</p>
        </div>
        <StorybookArt scene="wizard" />
      </header>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <TabsList className="grid w-full grid-cols-3 h-auto p-1.5 rounded-2xl bg-[#f2e8d5] dark:bg-[#151a39] border border-[#e6dac4] dark:border-white/10 gap-1">
          <TabsTrigger value="generate" className="min-h-11 rounded-xl flex items-center justify-center gap-2 px-2 py-2 text-sm font-medium text-[#784b0f] dark:text-[#fff7e6] data-[state=active]:bg-[#151a39] data-[state=active]:text-[#fff7e6] dark:data-[state=active]:bg-[#e7b249] dark:data-[state=active]:text-[#151a39] data-[state=active]:shadow-sm">
            <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t("storyIdeas.generate")}
          </TabsTrigger>
          <TabsTrigger value="saved" className="min-h-11 rounded-xl flex items-center justify-center gap-2 px-2 py-2 text-sm font-medium text-[#784b0f] dark:text-[#fff7e6] data-[state=active]:bg-[#151a39] data-[state=active]:text-[#fff7e6] dark:data-[state=active]:bg-[#e7b249] dark:data-[state=active]:text-[#151a39] data-[state=active]:shadow-sm">
            <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t("storyIdeas.saved")}
            {savedIdeas.length > 0 && (
              <Badge variant="secondary" className="ms-1 bg-[#fff7e6] text-[#151a39] dark:bg-[#1d234a] dark:text-[#fff7e6]">{savedIdeas.length}</Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="daily" className="min-h-11 rounded-xl flex items-center justify-center gap-2 px-2 py-2 text-sm font-medium text-[#784b0f] dark:text-[#fff7e6] data-[state=active]:bg-[#151a39] data-[state=active]:text-[#fff7e6] dark:data-[state=active]:bg-[#e7b249] dark:data-[state=active]:text-[#151a39] data-[state=active]:shadow-sm">
            <Lightbulb className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t("storyIdeas.daily")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="generate">
          <div className="space-y-6">
            <IdeaGenerator 
              ideaParams={ideaParams}
              onInputChange={(field, value) => setIdeaParams(prev => ({...prev, [field]: value}))}
              onGenerate={generateIdea}
              currentLanguage={currentLanguage}
              isRTL={isRTL}
              isGenerating={isGenerating} // Pass isGenerating to disable button in child
            />
            {generatedIdea && (
                <Card className="border border-[#e6dac4] dark:border-white/10 shadow-md bg-[#fffbf0] dark:bg-[#151a39] rounded-2xl overflow-hidden">
                    {/* Accent bar */}
                    <div className="h-1 bg-[#e7b249]" />
                    <CardHeader className="pb-2">
                        <CardTitle className="flex items-center gap-2 text-xl">
                            <div className="p-2 rounded-xl bg-[#151a39] dark:bg-[#e7b249] shadow-sm">
                                <Sparkles className="h-5 w-5 text-[#fff7e6] dark:text-[#151a39]" aria-hidden="true" />
                            </div>
                            <span className="text-[#151a39] dark:text-[#fff7e6]">
                                {t("storyIdeas.generatedIdeaTitle")}
                            </span>
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div className="p-4 rounded-xl bg-[#fff7e6] dark:bg-[#1d234a] border border-[#e6dac4] dark:border-white/10">
                            <p className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-1">
                                {generatedIdea.title}
                            </p>
                            <p className="text-gray-600 dark:text-gray-300 leading-relaxed">
                                {generatedIdea.description}
                            </p>
                        </div>
                        {generatedIdea.plot_points && generatedIdea.plot_points.length > 0 && (
                            <div className="space-y-2">
                                <p className="text-sm font-semibold text-[#784b0f] dark:text-[#e7b249] uppercase tracking-wide">
                                    {t("storyIdeas.plotPointsLabel")}
                                </p>
                                <ul className="space-y-1.5">
                                    {generatedIdea.plot_points.slice(0, 3).map((point, i) => (
                                        <li key={i} className="flex items-start gap-2 text-sm text-gray-600 dark:text-gray-300">
                                            <span className="mt-0.5 flex-shrink-0 h-5 w-5 rounded-full bg-[#f2e8d5] dark:bg-[#2b3158] text-[#784b0f] dark:text-[#e7b249] text-xs font-bold flex items-center justify-center">
                                                {i + 1}
                                            </span>
                                            {point}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                        {generatedIdea.moral_lesson && (
                            <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700/30">
                                <Star className="h-4 w-4 text-amber-500 flex-shrink-0 mt-0.5" />
                                <p className="text-sm text-amber-800 dark:text-amber-200">
                                    <strong>{t("storyIdeas.moralLabel")}:</strong> {generatedIdea.moral_lesson}
                                </p>
                            </div>
                        )}
                        <div className="flex flex-wrap gap-2 pt-2">
                            <Button
                                onClick={saveGeneratedIdea}
                                className="min-h-11 bg-[#e7b249] hover:bg-[#d99b26] text-[#151a39] font-semibold border border-[#c9922b] shadow-sm rounded-xl"
                            >
                                                                <Save className={`relative h-4 w-4 ${isRTL ? 'ms-2' : 'me-2'}`} />
                                <span className="relative">{t("storyIdeas.saveButton")}</span>
                            </Button>
                            <Button
                                variant="outline"
                                onClick={generateIdea}
                                disabled={isGenerating}
                                className="min-h-11 border-[#d9c6a7] dark:border-white/15 text-[#784b0f] dark:text-[#fff7e6] hover:bg-[#fff7e6] dark:hover:bg-[#1d234a] rounded-xl"
                            >
                                <RefreshCw className={`h-4 w-4 ${isRTL ? 'ms-2' : 'me-2'} ${isGenerating ? 'animate-spin' : ''}`} />
                                {t("storyIdeas.regenerateButton")}
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            )}
          </div>
        </TabsContent>

        <TabsContent value="saved">
          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" dir={isRTL ? "rtl" : "ltr"}>
              {Array.from({ length: 6 }).map((_, i) => (
                <Card key={i} className="overflow-hidden">
                  <CardHeader className="pb-2">
                    <Skeleton className="h-5 w-3/4" />
                  </CardHeader>
                  <CardContent className="space-y-2">
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-5/6" />
                    <Skeleton className="h-6 w-20 rounded-full" />
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <SavedIdeas
              ideas={savedIdeas}
              currentLanguage={currentLanguage}
              isRTL={isRTL}
              onUseIdea={handleUseIdea}
              onEditIdea={handleEditIdea}
              onDeleteIdea={(id) => setDeletingId(id)}
              onGenerateNew={() => setActiveTab("generate")}
            />
          )}
        </TabsContent>

        <TabsContent value="daily">
          {isDailyLoading ? (
            <Card className="bg-amber-50 border-amber-200 dark:bg-amber-900/20 dark:border-amber-700 mb-6">
              <CardHeader className="space-y-2">
                <Skeleton className="h-5 w-1/3" />
                <Skeleton className="h-4 w-1/2" />
              </CardHeader>
              <CardContent className="space-y-3">
                <Skeleton className="h-5 w-2/5" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-10 w-40 rounded-md" />
              </CardContent>
            </Card>
          ) : (
            <DailyPrompt
              prompt={dailyPrompt}
              isRTL={isRTL}
              onUse={() => handleUseIdea(dailyPrompt)}
              onRefresh={() => generateDailyPrompt({ force: true })}
              onDismiss={handleSaveDailyPrompt}
            />
          )}
        </TabsContent>
      </Tabs>

      {/* Edit saved idea dialog */}
      <Dialog open={!!editingIdea} onOpenChange={(open) => !open && setEditingIdea(null)}>
        <DialogContent dir={isRTL ? "rtl" : "ltr"}>
          <DialogHeader>
            <DialogTitle className={isRTL ? "text-right" : "text-left"}>
              {t("savedIdeas.editTitle")}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-sm font-medium" htmlFor="edit-idea-title">
                {t("savedIdeas.titleLabel")}
              </label>
              <Input
                id="edit-idea-title"
                value={editingIdea?.title || ""}
                onChange={(e) => setEditingIdea((prev) => ({ ...prev, title: e.target.value }))}
                dir={isRTL ? "rtl" : "ltr"}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium" htmlFor="edit-idea-desc">
                {t("savedIdeas.descLabel")}
              </label>
              <Textarea
                id="edit-idea-desc"
                rows={4}
                value={editingIdea?.description || ""}
                onChange={(e) => setEditingIdea((prev) => ({ ...prev, description: e.target.value }))}
                dir={isRTL ? "rtl" : "ltr"}
              />
            </div>
          </div>
          <DialogFooter className={isRTL ? "sm:flex-row-reverse sm:justify-start gap-2" : "gap-2"}>
            <Button variant="outline" onClick={() => setEditingIdea(null)} disabled={isSavingEdit} className="min-h-11 border-[#d9c6a7] dark:border-white/15">
              {t("common.cancel")}
            </Button>
            <Button onClick={handleSaveEdit} disabled={isSavingEdit} className="min-h-11 bg-[#151a39] hover:bg-[#1f2752] text-[#fff7e6] dark:bg-[#e7b249] dark:hover:bg-[#d99b26] dark:text-[#151a39]">
              {isSavingEdit && <RefreshCw className={`h-4 w-4 animate-spin ${isRTL ? "ms-2" : "me-2"}`} />}
              {t("common.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <AlertDialog open={!!deletingId} onOpenChange={(open) => !open && setDeletingId(null)}>
        <AlertDialogContent dir={isRTL ? "rtl" : "ltr"}>
          <AlertDialogHeader>
            <AlertDialogTitle className={isRTL ? "text-right" : "text-left"}>
              {t("savedIdeas.deleteTitle")}
            </AlertDialogTitle>
            <AlertDialogDescription className={isRTL ? "text-right" : "text-left"}>
              {t("savedIdeas.deleteConfirm")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className={isRTL ? "sm:flex-row-reverse sm:justify-start gap-2" : "gap-2"}>
            <AlertDialogCancel disabled={isDeleting} className="min-h-11">{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); handleConfirmDelete(); }}
              disabled={isDeleting}
              className="min-h-11 bg-red-600 hover:bg-red-700 text-white"
            >
              {isDeleting && <RefreshCw className={`h-4 w-4 animate-spin ${isRTL ? "ms-2" : "me-2"}`} />}
              {t("savedIdeas.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

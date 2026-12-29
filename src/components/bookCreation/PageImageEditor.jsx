import React, { useState } from "react";
import { Image, RefreshCw, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

/**
 * Accordion-based editor for page image prompt and regeneration.
 * Includes simple mode (input) and advanced mode (textarea).
 */
const IMAGE_PROMPT_TAGS = [
  { key: "character", en: "Character", he: "דמות" },
  { key: "setting", en: "Setting", he: "רקע" },
  { key: "action", en: "Action", he: "פעולה" },
  { key: "emotion", en: "Emotion", he: "רגש" },
];

export default function PageImageEditor({
  currentPageImagePrompt,
  onPromptChange,
  onRegenerateImage,
  isGenerating,
  isRTL,
  t
}) {
  const [isEditingPrompt, setIsEditingPrompt] = useState(false);

  return (
    <Accordion
      type="single"
      collapsible
      className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700"
    >
      <AccordionItem value="image">
        <AccordionTrigger className="px-4" dir={isRTL ? "rtl" : "ltr"}>
          <div className="flex items-center">
            <Image className="h-5 w-5 text-purple-500 me-2" aria-hidden="true" />
            <span>{t("book.editPageImage")}</span>
          </div>
        </AccordionTrigger>
        <AccordionContent className="px-4 pb-4" dir={isRTL ? "rtl" : "ltr"}>
          <div className="space-y-4">
            <div className="flex items-center justify-between mb-2">
              <Label htmlFor="imagePrompt">{t("book.imagePrompt")}</Label>
              <Button
                variant="ghost"
                size="sm"
                className="min-h-11 px-3 text-xs"
                onClick={() => setIsEditingPrompt(!isEditingPrompt)}
              >
                {isEditingPrompt ? t("book.simpleMode") : t("book.editFullPrompt")}
              </Button>
            </div>

            {isEditingPrompt ? (
              <Textarea
                id="imagePrompt"
                value={currentPageImagePrompt}
                onChange={(e) => onPromptChange(e.target.value)}
                className="min-h-[150px]"
                placeholder={t("book.imagePromptPlaceholder")}
                dir={isRTL ? "rtl" : "ltr"}
              />
            ) : (
              <div className="space-y-3">
                <Input
                  value={currentPageImagePrompt}
                  onChange={(e) => onPromptChange(e.target.value)}
                  placeholder={t("book.imageSimplePlaceholder")}
                  dir={isRTL ? "rtl" : "ltr"}
                />
                <div className="flex flex-wrap gap-2">
                  {IMAGE_PROMPT_TAGS.map((tag) => {
                    const label = isRTL ? tag.he : tag.en;
                    return (
                      <Button
                        key={tag.key}
                        variant="outline"
                        size="sm"
                        className="text-xs min-h-11 px-3"
                        onClick={() =>
                          onPromptChange(
                            currentPageImagePrompt +
                              (currentPageImagePrompt ? ", " : "") +
                              label +
                              ": "
                          )
                        }
                      >
                        +{label}
                      </Button>
                    );
                  })}
                </div>
              </div>
            )}

            <Button
              onClick={onRegenerateImage}
              disabled={isGenerating || !currentPageImagePrompt}
              className="w-full"
            >
              {isGenerating ? (
                <>
                  <RotateCw className="h-4 w-4 motion-safe:animate-spin me-2" aria-hidden="true" />
                  {t("book.generating")}
                </>
              ) : (
                <>
                  <RefreshCw className="h-4 w-4 me-2" aria-hidden="true" />
                  {t("book.regenerateImage")}
                </>
              )}
            </Button>
          </div>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}

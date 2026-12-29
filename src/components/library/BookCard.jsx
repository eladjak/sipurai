import React, { useState } from "react";
import { Link } from "react-router-dom";
import { createPageUrl } from "@/utils";
import LazyImage from "@/components/shared/LazyImage";
import {
  Card,
  CardFooter,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  BookOpen,
  Eye,
  Clock,
  CheckCircle,
  RotateCw,
  Edit,
  MessageSquare,
  Share2,
  Copy,
  Loader2,
  AlertTriangle,
} from "lucide-react";
import { motion } from "framer-motion";
import { useI18n } from "@/components/i18n/i18nProvider";
import BookControls from "@/components/bookControls/BookControls";

function BookCard({ book, viewType = "grid", onDuplicate, isDuplicating, copyDisabled, onChanged, onDeleteBook }) {
  const { t, isRTL } = useI18n();
  const [isHovered, setIsHovered] = useState(false);
  const draft = book.status === "draft";
  const primaryUrl = `${createPageUrl(draft ? "BookCreation" : "BookView")}?id=${encodeURIComponent(book.id)}`;
  const actionLabels = {
    draft: t("bookCard.edit"),
    complete: t("shelf.read"),
    generating: t("libraryLegacy.openProgress"),
    partial: t("libraryLegacy.readAvailable"),
    failed: t("libraryLegacy.openRecovery"),
  };
  const primaryLabel = Object.hasOwn(actionLabels, book.status) ? actionLabels[book.status] : t("spxRecovery.openBook");
  const copyLabel = isDuplicating ? t("libraryLegacy.copying") : t("bookCard.duplicate");
  const duplicateAction = onDuplicate && (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={() => onDuplicate(book.id)}
      disabled={copyDisabled}
      className="min-h-11 h-11 min-w-11 gap-1 border-[#d9c6a7] dark:border-white/15 text-[#784b0f] dark:text-[#fff7e6] hover:bg-[#fff7e6] dark:hover:bg-white/5"
    >
      {isDuplicating ? (
        <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" aria-hidden="true" />
      ) : (
        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      <span>{copyLabel}</span>
    </Button>
  );

  // Every value `books.status` can hold must appear in all three maps. A status
  // with no entry renders as a card with no badge at all — which is how a book
  // that failed to build looked exactly like one that succeeded.
  const statusIcons = {
    draft: <Clock className="h-4 w-4 text-yellow-500" aria-hidden="true" />,
    generating: <RotateCw className="h-4 w-4 text-[#784b0f] motion-safe:animate-spin" aria-hidden="true" />,
    partial: <RotateCw className="h-4 w-4 text-amber-500" aria-hidden="true" />,
    failed: <AlertTriangle className="h-4 w-4 text-red-500" aria-hidden="true" />,
    complete: <CheckCircle className="h-4 w-4 text-green-500" aria-hidden="true" />
  };

  const statusStyles = {
    draft: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300 border-yellow-200 dark:border-yellow-800",
    generating: "bg-[#f5ead6] text-[#784b0f] dark:bg-[#252b52] dark:text-[#f5ead6] border-[#e6dac4] dark:border-[#4a5078]",
    partial: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300 border-amber-200 dark:border-amber-800",
    failed: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300 border-red-200 dark:border-red-800",
    complete: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300 border-green-200 dark:border-green-800"
  };

  const formatGenre = (genre) => {
    if (!genre) return '';
    const translated = t(`community.genreTags.${genre}`);
    return translated !== `community.genreTags.${genre}` ? translated : genre.replace(/_/g, ' ');
  };
  
  const statusLabels = {
    draft: t("bookCard.draft"),
    generating: t("bookCard.generating"),
    partial: t("bookCard.partial"),
    failed: t("bookCard.failed"),
    complete: t("bookCard.complete")
  };

  const statusLabel = Object.hasOwn(statusLabels, book.status) ? statusLabels[book.status] : t("libraryLegacy.unknownStatus");
  const statusIcon = Object.hasOwn(statusIcons, book.status) ? statusIcons[book.status] : null;
  const statusStyle = Object.hasOwn(statusStyles, book.status) ? statusStyles[book.status] : "bg-gray-100 text-gray-800";

  if (viewType === "grid") {
    return (
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95 }}
        transition={{ duration: 0.3 }}
        whileHover={{ scale: 1.02, y: -4 }}
        dir={isRTL ? "rtl" : "ltr"}
      >
        <Card
          className="group overflow-hidden transition-all duration-200 shadow-md hover:shadow-2xl border-[#e6dac4] dark:border-white/10 hover:border-[#d99b26] dark:hover:border-[#e7b249]/60"
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
        >
          <Link to={primaryUrl} aria-label={`${primaryLabel} · ${book.title || t("libraryLegacy.untitledBook")}`} className="block focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-[#d99b26]">
            <div className="aspect-[3/4] relative overflow-hidden bg-[#fff7e6] dark:bg-[#151a39]">
              {book.cover_image ? (
                <>
                  <LazyImage
                    src={book.cover_image}
                    alt={book.title}
                    className="w-full h-full motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-[1.03]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-transparent pointer-events-none" />
                </>
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center bg-[#f2e8d5] dark:bg-[#151a39]">
                  <div className="rounded-full bg-white/60 dark:bg-gray-800/60 p-4 mb-3 shadow-inner">
                    <BookOpen className="h-12 w-12 text-[#784b0f] dark:text-[#e7b249]" />
                  </div>
                  <p className="font-medium text-[#784b0f] dark:text-[#fff7e6] text-sm">{book.title || t("libraryLegacy.untitledBook")}</p>
                </div>
              )}
              <Badge className={`absolute top-2 end-2 shadow-md ${statusStyle}`}>
                <span className="flex items-center gap-1">
                  {statusIcon}
                  {statusLabel}
                </span>
              </Badge>
              
              {isHovered && (
                <motion.div 
                  className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex items-end justify-center p-4"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                >
                  <div className="w-full">
                    <p className="text-white font-bold truncate mb-1">{book.title}</p>
                    <p className="text-white/80 text-sm">{t("bookCard.for")} {book.child_name}</p>
                  </div>
                </motion.div>
              )}
            </div>
          </Link>
          <CardFooter className="p-4 flex-col items-start">
            <div className="space-y-1 mb-3 w-full">
              <h3 className="font-semibold text-gray-900 dark:text-white truncate">
                {book.title}
              </h3>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                {t("bookCard.for")} {book.child_name}, {book.child_age} {t("bookCard.years")}
              </p>
              <div className="flex flex-wrap gap-2 mt-1">
                <Badge variant="outline" className="text-xs border-[#d9c6a7] dark:border-white/15 text-[#784b0f] dark:text-[#e7b249] bg-[#fff7e6] dark:bg-[#151a39]">
                  {formatGenre(book.genre)}
                </Badge>
                {book.language && book.language !== "english" && (
                  <Badge variant="outline" className="text-xs border-[#e6dac4] dark:border-white/15 text-[#151a39] dark:text-[#fff7e6] bg-[#fffbf0] dark:bg-white/5">
                    {t(`common.languageNames.${book.language}`) || book.language}
                  </Badge>
                )}
              </div>
            </div>
            
            <div className="flex flex-wrap items-stretch gap-2 w-full">
              <Button asChild variant="outline" size="sm" className="min-h-11 h-11 flex-1 gap-1 border-[#d9c6a7] dark:border-white/15 text-[#151a39] dark:text-[#fff7e6] hover:bg-[#fff7e6] dark:hover:bg-white/5">
                <Link to={primaryUrl}><Eye className="h-3.5 w-3.5" aria-hidden="true" />{primaryLabel}</Link>
              </Button>

              {!draft && book.status !== "generating" && (
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="min-h-11 h-11 flex-1 gap-1 border-[#d9c6a7] dark:border-white/15 text-[#784b0f] dark:text-[#fff7e6] hover:bg-[#fff7e6] dark:hover:bg-white/5"
                >
                  <Link to={`${createPageUrl("BookCreation")}?id=${book.id}`}>
                    <Edit className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t("bookCard.edit")}</span>
                  </Link>
                </Button>
              )}

              {duplicateAction}
            </div>
            {book.id && onChanged && <BookControls book={book} onChanged={onChanged} onDeleteBook={onDeleteBook} compact className="mt-2 w-full" />}
          </CardFooter>
        </Card>
      </motion.div>
    );
  }
  
  // List view
  return (
    <motion.div
      initial={{ opacity: 0, x: isRTL ? 20 : -20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
      dir={isRTL ? "rtl" : "ltr"}
    >
      <Card className="group mb-4 overflow-hidden hover:shadow-md transition-all duration-200 border-[#e6dac4] dark:border-white/10 hover:border-[#d99b26] dark:hover:border-[#e7b249]/60">
        <div className="flex flex-col sm:flex-row">
          <div className="sm:w-36 md:w-48 aspect-[4/3] overflow-hidden bg-[#fff7e6] dark:bg-[#151a39]">
            {book.cover_image ? (
              <LazyImage
                src={book.cover_image}
                alt={book.title}
                className="w-full h-full motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-[1.03]"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <BookOpen className="h-12 w-12 text-[#784b0f] dark:text-[#e7b249]" />
              </div>
            )}
          </div>
          
          <div className="min-w-0 flex-1 p-4">
            <div className="flex flex-wrap justify-between items-start gap-2 mb-2">
              <div>
                <h3 className="break-words font-semibold text-lg text-gray-900 dark:text-white">
                  {book.title}
                </h3>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  {t("bookCard.for")} {book.child_name}, {book.child_age} {t("bookCard.years")}
                </p>
              </div>
              <Badge className={`${statusStyle}`}>
                <span className="flex items-center gap-1">
                  {statusIcon}
                  {statusLabel}
                </span>
              </Badge>
            </div>
            
            <div className="flex flex-wrap gap-2 my-3">
              <Badge variant="outline" className="text-xs border-[#d9c6a7] dark:border-white/15 text-[#784b0f] dark:text-[#e7b249] bg-[#fff7e6] dark:bg-[#151a39]">
                {formatGenre(book.genre)}
              </Badge>
              {book.art_style && (
                <Badge variant="outline" className="text-xs border-[#d9c6a7] dark:border-white/15 text-[#784b0f] dark:text-[#e7b249] bg-[#fffbf0] dark:bg-[#151a39]">
                  {book.art_style}
                </Badge>
              )}
              {book.language && book.language !== "english" && (
                <Badge variant="outline" className="text-xs border-[#e6dac4] dark:border-white/15 text-[#151a39] dark:text-[#fff7e6] bg-[#fffbf0] dark:bg-white/5">
                  {t(`common.languageNames.${book.language}`) || book.language}
                </Badge>
              )}
            </div>
            
            <div className="flex flex-wrap items-stretch gap-2 mt-4">
              <Button asChild size="sm" className="min-h-11 h-11 gap-1 bg-[#151a39] text-[#fff7e6] hover:bg-[#1f2752] dark:bg-[#e7b249] dark:text-[#151a39] dark:hover:bg-[#d99b26]">
                <Link to={primaryUrl}><Eye className="h-3.5 w-3.5" aria-hidden="true" />{primaryLabel}</Link>
              </Button>

              {!draft && book.status !== "generating" && (
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="min-h-11 h-11 gap-1 border-[#d9c6a7] dark:border-white/15 text-[#784b0f] dark:text-[#fff7e6] hover:bg-[#fff7e6] dark:hover:bg-white/5"
                >
                  <Link to={`${createPageUrl("BookCreation")}?id=${book.id}`}>
                    <Edit className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t("bookCard.edit")}</span>
                  </Link>
                </Button>
              )}

              <Button
                asChild
                variant="outline"
                size="sm"
                className="min-h-11 h-11 gap-1 border-[#d9c6a7] dark:border-white/15 text-[#784b0f] dark:text-[#fff7e6] hover:bg-[#fff7e6] dark:hover:bg-white/5"
              >
                <Link to={`${createPageUrl("Feedback")}?id=${book.id}`}>
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t("bookCard.feedback")}</span>
                </Link>
              </Button>

              {book.status === "complete" && (
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-11 h-11 gap-1 border-[#d9c6a7] dark:border-white/15 text-[#784b0f] dark:text-[#fff7e6] hover:bg-[#fff7e6] dark:hover:bg-white/5"
                >
                  <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t("bookCard.share")}</span>
                </Button>
              )}

              {duplicateAction}
            </div>
            {book.id && onChanged && <BookControls book={book} onChanged={onChanged} onDeleteBook={onDeleteBook} compact className="mt-3 sm:max-w-sm" />}
          </div>
        </div>
      </Card>
    </motion.div>
  );
}

export default React.memo(BookCard);

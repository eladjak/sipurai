import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Book } from "@/entities/Book";
import { isUnifiedBookEditor } from "@/lib/flags";
import { Page } from "@/entities/Page";
import { PublicBook, PublicPage } from "@/entities/PublicBook";
import { createPageUrl } from "@/utils";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { LANGUAGES, useI18n } from "@/components/i18n/i18nProvider";
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Home,
  Download,
  Maximize,
  Minimize,
  Moon,
  Sun,
  ZoomIn,
  ZoomOut,
  Loader2,
  PenTool,
  SlidersHorizontal,
  Printer,
  BookOpen,
  Share2,
  Plus,
  LogIn,
  Volume2,
  VolumeX
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/use-toast";
import "@/styles/story-reader.css";
import "@/styles/sp-tokens.css";
import "@/styles/sp-fonts.css";
import { Wordmark } from "@/components/brand/Wordmark";
import ReaderIllustration from "@/components/bookReader/ReaderIllustration";
import PageFlip from "@/components/bookReader/PageFlip";
import GenerationWaiting from "@/components/bookReader/GenerationWaiting";
import GiftEditionCTA from "@/components/bookReader/GiftEditionCTA";
import { exportBookToPDF } from "@/utils/pdfExporter";
import useGamification from "@/hooks/useGamification";
import { updateMeta, resetMeta } from "@/lib/seo";
import { useAuth } from "@/lib/AuthContext";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { readablePages, summarizeBook, viewState, isResumable } from "@/lib/bookProgress";
import { readReaderPosition, writeReaderPosition } from "@/lib/readerPosition";
import { isRunLive } from "@/lib/generationLock";
import { generateBookIncremental } from "@/lib/bookGeneration";
import { reserveBookSlot, clearActiveBookKey, QuotaError } from "@/lib/bookQuota";
import { buildRecipe } from "@/lib/bookRecipe";
import { InvokeLLM, GenerateImage } from "@/integrations/Core";
import { editionLabels } from "@/screens/print-edition/labels";
import { printEditionUrl } from "@/lib/printEdition/model";
import { OrderBookButton } from "@/components/checkout/OrderBookButton";

function claimAutomaticRecovery(key) {
  try {
    if (localStorage.getItem(key) !== null) return false;
    localStorage.setItem(key, "1");
    return true;
  } catch {
    return false;
  }
}

export default function BookView() {
  const { user } = useCurrentUser();
  const [searchParams] = useSearchParams();
  const bookId = searchParams.get("id");
  return <BookReader key={JSON.stringify([bookId, user?.id])} bookId={bookId} user={user} />;
}

function BookReader({ bookId, user }) {
  const { t, language: interfaceLanguage, isRTL } = useI18n();
  const { navigateToLogin } = useAuth();
  const [book, setBook] = useState(null);
  const [isOwner, setIsOwner] = useState(false);
  // Every page row the book has, including skeleton rows a run has not filled
  // in yet. `pages` below is what the reader may actually show — see
  // src/lib/bookProgress.js. Keeping both means the reader can say "3 of 10"
  // instead of silently pretending three was the plan.
  const [allPages, setAllPages] = useState([]);
  const [pageNumber, setPageNumber] = useState(undefined);
  const [resuming, setResuming] = useState(null);
  const resumeInFlight = useRef(false);
  const isResuming = resuming !== null;
  const [resumeError, setResumeError] = useState(null);
  const [legacyConfirmation, setLegacyConfirmation] = useState(false);
  const [failedArt, setFailedArt] = useState(/** @type {Record<string, boolean>} */ ({}));
  // Re-read on a timer while a run is heartbeating, so pages appear as they land.
  const [liveTick, setLiveTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [direction, setDirection] = useState(1);
  const reduceMotion = useReducedMotion();

  // Enhanced reader state
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [nightMode, setNightMode] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [isExportingPDF, setIsExportingPDF] = useState(false);
  const [pdfProgress, setPdfProgress] = useState(0);
  // Wave-14: Optional background music toggle
  const [musicOn, setMusicOn] = useState(false);
  const [musicError, setMusicError] = useState(false);
  const musicRef = useRef(null);

  const { toast } = useToast();
  const containerRef = useRef(null);
  const fullscreenTrigger = useRef(null);
  const touchStartRef = useRef(null);
  const verifiedOwnerRef = useRef(false);
  const positionRestoredRef = useRef(false);
  const bookReadAwardedRef = useRef(false);

  const gamification = useGamification();

  const bookLocale = LANGUAGES[book?.language];
  const bookIsRTL = bookLocale ? bookLocale.direction === "rtl" : isRTL;
  const isGuest = !user;

  useEffect(() => {
    if (!bookId) {
      setLoading(false);
    }
  }, [bookId]);

  useEffect(() => {
    if (!bookId) return;

    // `liveTick` re-runs this while a generation run is alive. A refresh must
    // not throw the reader back into a full-page spinner mid-story, so only the
    // first pass shows one.
    const isRefresh = liveTick > 0;
    let current = true;

    const loadBook = async () => {
      try {
        if (!isRefresh) setLoading(true);

        // A successful empty result confirms absence under RLS. A rejected
        // query leaves the last verified reader snapshot intact.
        const ownerRows = user?.id ? await Book.filter({ id: bookId, created_by: user.id }) : [];
        if (!current) return;
        const ownedBook = ownerRows.find(row => row.id === bookId && row.created_by === user?.id);
        const ownerLoaded = Boolean(ownedBook);
        if (verifiedOwnerRef.current && !ownerLoaded) {
          setBook(null);
          setAllPages([]);
          setIsOwner(false);
          resetMeta();
        }
        verifiedOwnerRef.current = ownerLoaded;

        // Public views contain only sanitized rows and pages for public books.
        const bookData = ownedBook ?? (await PublicBook.filter({ id: bookId }))[0] ?? null;
        if (!current) return;
        let pagesData = [];

        try {
          if (bookData) {
            pagesData = await (ownerLoaded ? Page : PublicPage).filter({ book_id: bookId }, "page_number");
          }
        } catch {
          if (!current) return;
          setBook(bookData);
          setIsOwner(ownerLoaded);
          setLoadError(true);
          return;
        }
        pagesData = Array.isArray(pagesData) ? pagesData : [];

        if (!current) return;
        setBook(bookData);
        setIsOwner(ownerLoaded);
        setAllPages(pagesData);
        setLoadError(false);

        const readable = readablePages(pagesData);
        if (readable.length && !positionRestoredRef.current) {
          positionRestoredRef.current = true;
          let savedPosition = readable[0].page_number;
          try {
            savedPosition = readReaderPosition(localStorage, bookId, readable);
          } catch {
            // Reading is available even when browser storage is blocked.
          }
          setPageNumber(savedPosition);
        }

        if (bookData) {
          updateMeta({
            title: bookData.title,
            description: bookData.description || t("bookView.defaultDescription"),
            image: bookData.cover_image,
            type: 'article',
          });
        } else {
          resetMeta();
        }
      } catch {
        if (current) setLoadError(true);
      } finally {
        if (current) setLoading(false);
      }
    };

    loadBook();
    return () => { current = false; };
  }, [bookId, liveTick, user?.id]);

  // Pages a reader may be shown, in order. Skeleton rows written to persist the
  // outline are excluded until they have words.
  const pages = useMemo(() => readablePages(allPages), [allPages]);
  const anchoredIndex = pageNumber === undefined ? -1 : pages.findIndex(page => page.page_number === pageNumber);
  const currentPageIndex = Math.max(0, anchoredIndex);
  const currentPage = pages[currentPageIndex];
  const pageLabel = page => page.page_number === 0
    ? t("demoBookViewer.cover")
    : t("bookView.pageAlt", { number: page.page_number });
  const isCoverPage = currentPage?.page_number === 0;
  const coverImage = book?.cover_image || (isCoverPage ? currentPage?.image_url : null);
  const progress = summarizeBook(book, allPages);
  const brokenPageNumbers = Object.keys(failedArt).filter(key => key !== 'cover').map(Number);
  const fullyIllustrated = book?.status !== 'partial' && progress.isComplete && !progress.missingImage.length &&
    !Object.keys(failedArt).length && !!book?.cover_image;
  const missingArtCount = new Set([...progress.missingImage, ...brokenPageNumbers]).size +
    (failedArt.cover || (book && !book.cover_image) ? 1 : 0);
  function recordArtFailure(key, failed) {
    setFailedArt(previous => {
      if (!!previous[key] === failed) return previous;
      const next = { ...previous };
      if (failed) next[key] = true;
      else delete next[key];
      return next;
    });
  }
  const runLive = isRunLive(bookId) || isResuming;
  const state = viewState(book, allPages, runLive);
  const canResume = isOwner && (isResumable(book, allPages) || !fullyIllustrated);

  const generationMessage = resuming === "automatic-checking" ? t("spxReader.automaticChecking")
    : resuming === "automatic" ? t("spxReader.automaticDrawing")
    : runLive && progress.isComplete ? t("spxWizard.waiting.artComing")
    : runLive ? t("spxWizard.waiting.storyComing")
    : progress.isComplete && missingArtCount === 1 ? t("spxReader.oneMissingIllustration")
    : progress.isComplete && missingArtCount > 1 ? t("spxReader.missingIllustrations", { count: missingArtCount })
    : t("spxReader.generationPaused");

  // While something is building this book, re-read it every few seconds so each
  // page appears as it lands. The poll stops the moment the run stops
  // heartbeating — a closed tab therefore leaves a still reader offering to
  // continue, not one spinning forever against nothing.
  useEffect(() => {
    if (!bookId || !runLive || fullyIllustrated) return undefined;
    const timer = setInterval(() => setLiveTick((n) => n + 1), 4000);
    return () => clearInterval(timer);
  }, [bookId, runLive, fullyIllustrated]);

  const refresh = useCallback(() => setLiveTick(tick => tick + 1), []);

  useEffect(() => {
    if (!bookId) return;
    window.addEventListener("online", refresh);
    return () => window.removeEventListener("online", refresh);
  }, [bookId, refresh]);

  /**
   * The characters a book was built with, as stored on the row. `jsonb` returns
   * whatever was written, so this never assumes it got an array.
   */
  const asCharacterList = (value) => {
    if (Array.isArray(value)) return value.filter((c) => c && c.name);
    if (typeof value === "string") {
      try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? parsed.filter((c) => c && c.name) : [];
      } catch {
        return [];
      }
    }
    return [];
  };

  /**
   * Finish an interrupted book from the reader.
   *
   * The prompts are rebuilt from the persisted row, and the generator only does
   * what is missing — so this never rewrites a page the parent has already read
   * and recovers the original rhyme, scenes and artwork from the private checkpoint.
   */
  const handleResume = async (confirmLegacy = false, automatic = false) => {
    if (!canResume || !book?.id || resumeInFlight.current) return;
    if (automatic && (!Book.generationStore || book.is_public !== false || !user?.id)) return;
    resumeInFlight.current = true;
    setResuming(automatic ? "automatic-checking" : "manual");
    setResumeError(null);
    try {
      if (!Book.generationStore) await reserveBookSlot(book.id);
      const result = await generateBookIncremental({
        entities: { Book, Page },
        ai: { InvokeLLM, GenerateImage },
        recipe: buildRecipe({
          bookData: book,
          // The entity layer maps `selected_characters` → `selectedCharacters`
          // on read (src/lib/supabaseEntity.js), so the camel name is the one
          // that exists here. Both are accepted in case a row arrives raw.
          characters: asCharacterList(book.selectedCharacters ?? book.selected_characters),
          pageCount: progress.total || undefined,
        }),
        bookId: book.id,
        ...(automatic ? { automaticRecoveryOwnerId: user.id } : {
          allowLegacyReservation: confirmLegacy === true,
          repairPages: brokenPageNumbers,
          repairCover: !!failedArt.cover || !book.cover_image,
        }),
        onEvent: (event) => {
          if (automatic && event.type === "resumed") setResuming("automatic");
          if (event.type === 'cover') {
            recordArtFailure('cover', false);
            setLiveTick((n) => n + 1);
          }
          if (event.type === "page-text" || event.type === "page-image") {
            if (event.type === 'page-image') recordArtFailure(event.index, false);
            setLiveTick((n) => n + 1);
          }
        },
      });
      if (automatic && result.status !== "complete") setResumeError(t("spxReader.automaticStopped"));
      setLegacyConfirmation(false);
    } catch (err) {
      if (automatic) {
        if (!['automatic_recovery_unavailable', 'provenance_missing', 'lease_busy', 'book_not_owned'].includes(err?.code)) {
          setResumeError(t("spxReader.automaticStopped"));
        }
        return;
      }
      if (err?.code === 'provenance_missing') {
        setLegacyConfirmation(true);
        setResumeError(t('spxReader.legacyAllowance'));
        return;
      }
      if (err?.code === 'legacy_count_unknown') {
        setLegacyConfirmation(false);
        setResumeError(t('spxReader.unknownPageCount'));
        return;
      }
      setResumeError(err instanceof QuotaError ? err.message : ['lease_busy', 'lease_lost'].includes(err?.code)
        ? t('spxWizard.leaseBusy') : t('bookView.resumeFailed'));
    } finally {
      if (!automatic) clearActiveBookKey();
      resumeInFlight.current = false;
      setResuming(null);
      setLiveTick((n) => n + 1);
    }
  };

  useEffect(() => {
    if (import.meta.env.VITE_READER_AUTO_RECOVERY !== "true" || loading || !canResume || runLive ||
        !Book.generationStore || !user?.id || book?.created_by !== user.id || book.is_public !== false ||
        !Number.isInteger(book.total_pages) || book.total_pages < 1 || pages.length !== book.total_pages ||
        pages.some((page, index) => page.page_number !== index) ||
        (!progress.missingImage.length && book.cover_image?.trim())) return;
    const key = `book_${book.id}_automatic_recovery_attempted`;
    let cancelled = false;
    function start() {
      if (cancelled || resumeInFlight.current || isRunLive(book.id)) return;
      if (claimAutomaticRecovery(key)) void handleResume(false, true);
    }
    // Serialize the durable browser marker across tabs when available. The
    // database fence still protects the run across browsers and devices.
    if (navigator.locks) void navigator.locks.request(key, start).catch(() => {});
    else start();
    return () => { cancelled = true; };
  }, [book, canResume, loading, pages, progress.missingImage.length, runLive, user?.id]);

  useEffect(() => {
    return () => resetMeta();
  }, []);

  useEffect(() => {
    if (!bookId || anchoredIndex < 0) return;
    try {
      writeReaderPosition(localStorage, bookId, pageNumber, anchoredIndex);
    } catch {
      // Reading is available even when browser storage is blocked.
    }
  }, [bookId, pageNumber, anchoredIndex]);

  useEffect(() => {
    if (
      !isGuest && fullyIllustrated &&
      pages.length > 1 &&
      currentPageIndex === pages.length - 1 &&
      !bookReadAwardedRef.current
    ) {
      bookReadAwardedRef.current = true;
      gamification.awardXP("book_read");

    }
  }, [currentPageIndex, pages.length, fullyIllustrated, isGuest]);

  const goToPage = useCallback((index) => {
    if (!pages[index] || pages[index].page_number === pageNumber) return;
    setDirection(index > currentPageIndex ? 1 : -1);
    setPageNumber(pages[index].page_number);
  }, [pages, pageNumber, currentPageIndex]);

  const goToNextPage = useCallback(() => {
    goToPage(currentPageIndex + 1);
  }, [goToPage, currentPageIndex]);

  const goToPreviousPage = useCallback(() => {
    goToPage(currentPageIndex - 1);
  }, [goToPage, currentPageIndex]);

  const toggleFullscreen = useCallback(async (event) => {
    try {
      if (document.fullscreenElement === containerRef.current) {
        await document.exitFullscreen();
      } else {
        const trigger = event?.currentTarget;
        await containerRef.current?.requestFullscreen?.();
        if (document.fullscreenElement === containerRef.current) fullscreenTrigger.current = trigger;
      }
    } catch {
      // The reader can still be used if fullscreen is denied.
    }
  }, []);

  useEffect(() => {
    const handleFullscreenChange = () => {
      const active = document.fullscreenElement === containerRef.current;
      setIsFullscreen(active);
      if (!active) {
        fullscreenTrigger.current?.focus();
        fullscreenTrigger.current = null;
      }
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          event.target.closest?.("input, textarea, select, [contenteditable=true]")) return;

      switch (event.key) {
        case "ArrowRight":
          bookIsRTL ? goToPreviousPage() : goToNextPage();
          break;
        case "ArrowLeft":
          bookIsRTL ? goToNextPage() : goToPreviousPage();
          break;
        case "Escape":
          if (isFullscreen) void toggleFullscreen();
          break;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [goToNextPage, goToPreviousPage, bookIsRTL, isFullscreen, toggleFullscreen]);

  const handleTouchStart = (event) => {
    const touch = event.touches[0];
    touchStartRef.current = event.touches.length === 1
      ? { identifier: touch.identifier, x: touch.clientX, y: touch.clientY }
      : null;
  };

  const handleTouchEnd = (event) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start) return;
    const touch = Array.from(event.changedTouches).find(item => item.identifier === start.identifier);
    if (!touch) return;
    const x = touch.clientX - start.x;
    const y = touch.clientY - start.y;
    if (Math.abs(x) < 50 || Math.abs(x) <= Math.abs(y)) return;
    if ((x > 0) === bookIsRTL) goToNextPage();
    else goToPreviousPage();
  };

  const zoomIn = () => setZoomLevel((prev) => Math.min(prev + 0.25, 2));
  const zoomOut = () => setZoomLevel((prev) => Math.max(prev - 0.25, 0.75));

  const handleExportPDF = async () => {
    if (!book || pages.length === 0) return;
    try {
      setIsExportingPDF(true);
      setPdfProgress(0);
      await exportBookToPDF(book, pages, {
        format: "a4",
        onProgress: (progress) => setPdfProgress(progress)
      });
      toast({
        title: t('bookView.downloadComplete'),
        description: t('bookView.downloadCompleteDesc'),
        className: "bg-green-100 text-green-900 dark:bg-green-900/50 dark:text-green-100"
      });
    } catch {
      toast({
        variant: "destructive",
        description: t('bookView.pdfExportError')
      });
    } finally {
      setIsExportingPDF(false);
      setPdfProgress(0);
    }
  };

  // Map art styles to child-friendly font families
  const getBookFontFamily = () => {
    const style = book?.art_style;
    // For Hebrew books, use Fredoka (playful, supports Hebrew) for all styles
    // For English, vary by art style
    if (bookIsRTL) {
      return "'SP Rubik', Rubik, sans-serif";
    }
    switch (style) {
      case "storybook":
      case "vintage":
        return "'Fredoka', Georgia, serif";
      case "comic":
      case "popArt":
        return "'Fredoka', 'Comic Sans MS', cursive";
      case "minimalist":
        return "'Nunito', sans-serif";
      default:
        return "'Fredoka', 'Nunito', sans-serif";
    }
  };

  // Night mode color helpers — consistent throughout
  const nightBg       = nightMode ? "bg-[#11152c]" : "bg-[#eee3cd] dark:bg-sp-night-900";
  const nightCard     = nightMode ? "bg-[#1c2242] text-[#fff7e6]" : "bg-sp-card dark:bg-sp-night-800 text-sp-ink-900 dark:text-[#fff7e6]";
  const nightHeader   = nightMode
    ? "bg-[#151a39]/95 border-[#2b3158] text-[#fff7e6]"
    : "bg-[#fffbf0]/95 border-[#e6dac4] text-sp-ink-900 dark:bg-[#151a39]/95 dark:border-white/10 dark:text-[#fff7e6]";
  const nightToolbar  = nightMode
    ? "text-[#fff7e6] hover:bg-white/10 aria-pressed:bg-[#f5d5a2]/20 aria-pressed:text-[#f5d5a2]"
    : "text-sp-ink-900 hover:bg-[#f2e8d5] aria-pressed:bg-[#fef3c7] aria-pressed:text-[#784b0f] dark:text-[#fff7e6] dark:hover:bg-white/10 dark:aria-pressed:bg-[#f5d5a2]/20 dark:aria-pressed:text-[#f5d5a2]";
  const barFocus      = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36] dark:focus-visible:outline-[#f5d5a2]";
  const barBtn        = `inline-flex min-h-11 items-center justify-center gap-1.5 rounded-sp-sm px-2.5 text-xs font-medium whitespace-nowrap motion-safe:transition-colors disabled:opacity-35 ${nightToolbar} ${barFocus}`;

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center" role="status" aria-live="polite">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#b88635] mx-auto" aria-hidden="true" />
          <p className="mt-4 text-gray-600 dark:text-gray-300">
            {t('bookView.loading')}
          </p>
        </div>
      </div>
    );
  }

  const BackIcon = isRTL ? ArrowRight : ArrowLeft;
  const backLink = (
    <Button asChild variant="outline" className="min-h-11 gap-2">
      <Link to={createPageUrl(isGuest ? "Home" : "Library")}>
        <BackIcon aria-hidden="true" />
        {isGuest ? t("pageNotFound.goHome") : t("bookView.backToLibrary")}
      </Link>
    </Button>
  );
  const readerError = loadError && (
    <div className="flex flex-wrap items-center justify-center gap-3 px-4 py-3 text-center text-sm" dir={isRTL ? "rtl" : "ltr"}>
      <p role="status">{t("bookView.loadError")}</p>
      <Button variant="outline" className="min-h-11" onClick={refresh}>{t("common.retry")}</Button>
    </div>
  );
  const wordmarkLang = interfaceLanguage === "english" || interfaceLanguage === "en" ? "en" : "he";
  const actionBase = "inline-flex min-h-12 items-center justify-center gap-2 rounded-sp-sm px-6 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sp-gold-400 motion-safe:transition-colors";
  if (loadError && pages.length === 0) {
    return (
      <main
        className="sp-shell flex min-h-dvh flex-col items-center justify-center bg-[#151a39] px-6 py-12 text-center font-sp-body text-[#fff7e6]"
        dir={isRTL ? "rtl" : "ltr"}
      >
        <Wordmark language={wordmarkLang} size="lg" tone="dark" />
        <div
          aria-hidden="true"
          className="mt-10 flex h-24 w-24 items-center justify-center rounded-full border border-[#f5d5a2]/30 bg-[#f5d5a2]/10"
        >
          <BookOpen className="h-12 w-12 text-[#f5d5a2]" strokeWidth={1.4} />
        </div>
        <p role="status" className="mt-6 max-w-md font-sp-display text-sp-xl font-semibold text-[#fff7e6]">
          {t("bookView.loadError")}
        </p>
        <div className="mt-8 flex w-full max-w-sm flex-col gap-3 sm:flex-row sm:justify-center">
          <button type="button" onClick={refresh} className={`${actionBase} bg-[#f5d5a2] text-[#151a39] hover:bg-[#ffebc6]`}>
            {t("common.retry")}
          </button>
          <Link
            to={createPageUrl(isGuest ? "Home" : "Library")}
            className={`${actionBase} border border-[#f5d5a2]/60 text-[#fff7e6] hover:bg-white/10`}
          >
            <BackIcon className="h-4 w-4" aria-hidden="true" />
            {isGuest ? t("pageNotFound.goHome") : t("bookView.backToLibrary")}
          </Link>
        </div>
      </main>
    );
  }

  // A book that exists but has no readable page yet is NOT "not found". Creation
  // writes the book row, then its outline, then each page — so there is a real
  // window in which a real book has nothing to show. Telling the owner it does
  // not exist sends them looking for their own mistake.
  //
  // Two states, and the difference between them is whether anything is working
  // on it right now — which the status column cannot answer, because a closed
  // tab leaves `generating` behind forever. `viewState` answers it from the run
  // heartbeat instead.
  if (book && pages.length === 0 && (state === "starting" || state === "empty")) {
    const starting = state === "starting";
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center px-4 py-10 text-center bg-[#eee4d4] bg-[radial-gradient(ellipse_at_top,#fff9ed,transparent_75%)] dark:bg-[#171e2b] dark:bg-none" dir={isRTL ? "rtl" : "ltr"}>
        <h1 className="mb-5 max-w-lg break-words text-2xl font-bold font-heading text-[#26394b] dark:text-[#fff1d8] sm:text-4xl">{book.title}</h1>
        <div className="mb-6 flex w-full justify-center">
          <GenerationWaiting
            t={t}
            message={starting ? t("spxWizard.waiting.firstWords") : t("bookView.building.stopped")}
            active={starting}
          />
        </div>

        {resumeError && (
          <p className="text-sm text-red-600 dark:text-red-400 mb-4 max-w-md">{resumeError}</p>
        )}

        <div className="flex flex-wrap gap-3 justify-center">
          {canResume && !starting && (
            <Button
              onClick={() => handleResume(legacyConfirmation)}
              disabled={isResuming}
              className="min-h-11 gap-2 bg-[#151a39] text-[#fff7e6] hover:bg-[#2b3158]"
            >
              {isResuming
                ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                : <PenTool className="h-4 w-4" aria-hidden="true" />}
              {legacyConfirmation ? t("spxReader.confirmAllowance") : t("bookView.building.continue")}
            </Button>
          )}
          {backLink}
        </div>
      </div>
    );
  }

  // No book found after loading — genuinely missing or not visible to this user
  if (!book) {
    return (
      <main
        className="sp-shell flex min-h-dvh flex-col items-center justify-center bg-[#151a39] px-6 py-12 text-center font-sp-body text-[#fff7e6]"
        dir={isRTL ? "rtl" : "ltr"}
      >
        <Wordmark language={wordmarkLang} size="lg" tone="dark" />
        <div
          aria-hidden="true"
          className="mt-10 flex h-24 w-24 items-center justify-center rounded-full border border-[#f5d5a2]/30 bg-[#f5d5a2]/10"
        >
          <BookOpen className="h-12 w-12 text-[#f5d5a2]" strokeWidth={1.4} />
        </div>
        <h1 className="mt-6 max-w-md font-sp-display text-sp-2xl font-semibold text-[#fff7e6]">
          {t('bookView.noBook.title')}
        </h1>
        <p className="mt-3 max-w-md text-base leading-relaxed text-[#fff0d5]">
          {t('bookView.noBook.description')}
        </p>
        <div className="mt-8 flex w-full max-w-sm flex-col gap-3 sm:flex-row sm:justify-center">
          <Link
            to={createPageUrl(isGuest ? "Home" : "Library")}
            className={`${actionBase} bg-[#f5d5a2] text-[#151a39] hover:bg-[#ffebc6]`}
          >
            <BackIcon className="h-4 w-4" aria-hidden="true" />
            {isGuest ? t("pageNotFound.goHome") : t("bookView.backToLibrary")}
          </Link>
          <Link
            to="/samples/demo-dragons-garden"
            className={`${actionBase} border border-[#f5d5a2]/60 text-[#fff7e6] hover:bg-white/10`}
          >
            {t('bookView.noBook.sampleStory')}
          </Link>
        </div>
      </main>
    );
  }

  return (
    <div
      ref={containerRef}
      data-night={nightMode}
      className={`family-reader min-h-dvh flex flex-col ${nightBg} transition-colors motion-safe:duration-300`}
      dir={isRTL ? "rtl" : "ltr"}
    >
      {/* Guest sign-in banner */}
      {isGuest && book && (
        <div className="bg-[#151a39] text-[#fff7e6] border-b border-[#2b3158] px-4 py-2 flex items-center justify-between gap-3 text-sm">
          <span className={isRTL ? "text-right" : ""}>
            {t('reader.guestBanner')}
          </span>
          <button
            onClick={() => navigateToLogin()}
            className="shrink-0 inline-flex min-h-9 items-center gap-1.5 bg-[#e7b249] text-[#151a39] hover:bg-[#d99b26] transition-colors px-3.5 py-1 rounded-full font-semibold"
          >
            <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
            {t('bookView.signIn')}
          </button>
        </div>
      )}

      {progress.isReadable && !fullyIllustrated && (
        <div className={`px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${runLive
          ? "bg-[#fff8e9] dark:bg-[#151a39] text-[#151a39] dark:text-[#fff7e6]"
          : "bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-100"}`}>
          <GenerationWaiting t={t} message={generationMessage} counts={progress} compact active={runLive} />

          {canResume && !runLive && (
            <button
              type="button"
              onClick={() => handleResume(legacyConfirmation)}
              className="min-h-11 flex items-center gap-2 rounded-full bg-amber-700 px-4 py-2 text-sm font-medium text-white hover:bg-amber-800"
            >
              <PenTool className="h-4 w-4" aria-hidden="true" />
              {legacyConfirmation ? t('spxReader.confirmAllowance') : progress.isComplete
                ? t("bookView.building.retryArt")
                : t("bookView.building.continue")}
            </button>
          )}
        </div>
      )}

      {readerError}

      {resumeError && (
        <div className="px-4 py-2 text-sm bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200" role="alert">
          {resumeError}
        </div>
      )}

      {/* Quiet warm reader bar: 44px controls, icons with a short word, night mode, RTL-correct arrows */}
      <header className={`sp-shell font-sp-body sticky top-0 z-30 backdrop-blur-sm border-b transition-colors motion-safe:duration-300 ${nightHeader}`}>
        <div className="reader-toolbar max-w-7xl mx-auto px-2.5 sm:px-4 py-1.5 flex flex-wrap justify-between items-center gap-2">
          {/* Start: Back to Library + Title + Page Jump + RTL-correct Prev/Next */}
          <div className="flex items-center gap-2 min-w-0">
            <Link
              to={createPageUrl(isGuest ? "Home" : "Library")}
              aria-label={isGuest ? t("pageNotFound.goHome") : t('bookView.backToLibrary')}
              className={barBtn}
            >
              {isRTL ? <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" /> : <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />}
              <span className="hidden md:inline">{t('reader.bar.back')}</span>
            </Link>

            {book && (
              <div className="min-w-0 flex items-center gap-2">
                <h1 className={`font-sp-display text-sm sm:text-base font-semibold truncate leading-tight ${nightMode ? "text-[#fff7e6]" : "text-sp-ink-900 dark:text-[#fff7e6]"}`}>
                  {book.title}
                </h1>
                {pages.length > 0 && (
                  <div className="flex items-center gap-0.5 shrink-0" dir={bookIsRTL ? "rtl" : "ltr"}>
                    <button
                      type="button"
                      onClick={goToPreviousPage}
                      disabled={currentPageIndex <= 0}
                      className={`reader-bar-turn ${barBtn}`}
                      aria-label={t("bookView.navigation.previous")}
                      title={t("bookView.navigation.previous")}
                    >
                      {bookIsRTL
                        ? <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                        : <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />}
                      <span className="hidden md:inline">{t('reader.bar.prevPage')}</span>
                    </button>
                    <select
                      className={`reader-page-picker rounded-sp-sm border border-[#e6dac4] dark:border-white/15 ${nightMode ? "border-[#2b3158] text-[#fff7e6]" : ""}`}
                      aria-label={t("reader.jumpToPage")}
                      value={currentPageIndex}
                      onChange={event => goToPage(Number(event.target.value))}
                    >
                      {pages.map((page, index) => (
                        <option key={page.id ?? page.page_number} value={index}>
                          {pageLabel(page)}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={goToNextPage}
                      disabled={currentPageIndex >= pages.length - 1}
                      className={`reader-bar-turn ${barBtn}`}
                      aria-label={t("bookView.navigation.next")}
                      title={t("bookView.navigation.next")}
                    >
                      <span className="hidden md:inline">{t('reader.bar.nextPage')}</span>
                      {bookIsRTL
                        ? <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                        : <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* End: quiet reader controls, 44px touch targets, icon + short word */}
          <button
            type="button"
            className={`reader-more ${barBtn}`}
            aria-expanded={toolsOpen}
            aria-controls="reader-tools"
            onClick={() => setToolsOpen(open => !open)}
          >
            <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{toolsOpen ? t('reader.bar.less') : t('reader.bar.more')}</span>
          </button>
          <div id="reader-tools" data-open={toolsOpen} className="reader-tools flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={zoomOut}
              disabled={zoomLevel <= 0.75}
              className={barBtn}
              aria-label={t('reader.zoomOut')}
            >
              <ZoomOut className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t('reader.bar.smaller')}</span>
            </button>

            <button
              type="button"
              onClick={zoomIn}
              disabled={zoomLevel >= 2}
              className={barBtn}
              aria-label={t('reader.zoomIn')}
            >
              <ZoomIn className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t('reader.bar.larger')}</span>
            </button>

            <button
              type="button"
              onClick={() => setNightMode(!nightMode)}
              aria-pressed={nightMode}
              className={barBtn}
              aria-label={t('bookView.nightMode')}
            >
              {nightMode
                ? <Sun className="h-4 w-4 shrink-0 text-[#f5d5a2]" aria-hidden="true" />
                : <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />}
              <span>{nightMode ? t('reader.bar.day') : t('reader.bar.night')}</span>
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              className={`hidden sm:inline-flex ${barBtn}`}
              aria-label={t('bookView.fullscreen')}
              aria-pressed={isFullscreen}
            >
              {isFullscreen
                ? <Minimize className="h-4 w-4 shrink-0" aria-hidden="true" />
                : <Maximize className="h-4 w-4 shrink-0" aria-hidden="true" />}
              <span>{isFullscreen ? t('reader.bar.exitFullscreen') : t('reader.bar.fullscreen')}</span>
            </button>

            <button
              type="button"
              onClick={handleExportPDF}
              disabled={isExportingPDF}
              className={barBtn}
              aria-label={t('reader.pdfDownload')}
              title={t('reader.pdfTitle')}
            >
              {isExportingPDF
                ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                : <Download className="h-4 w-4 shrink-0" aria-hidden="true" />}
              <span>{t('reader.bar.pdf')}</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className={`hidden sm:inline-flex ${barBtn}`}
              aria-label={t('reader.print')}
              title={t('reader.print')}
            >
              <Printer className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t('reader.bar.print')}</span>
            </button>

            <button
              type="button"
              className={barBtn}
              aria-pressed={musicOn}
              aria-label={t('reader.music')}
              onClick={() => {
                const audio = musicRef.current;
                if (!audio) return;
                if (!audio.paused) {
                  audio.pause();
                  return;
                }
                setMusicError(false);
                audio.volume = 0.25;
                void audio.play().catch(error => {
                  if (error?.name !== 'AbortError') setMusicError(true);
                });
              }}
            >
              {musicOn
                ? <Volume2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                : <VolumeX className="h-4 w-4 shrink-0" aria-hidden="true" />}
              <span>{t('reader.music')}</span>
            </button>
            <audio
              ref={musicRef}
              src="https://cdn.pixabay.com/audio/2022/05/27/audio_1808fbf07a.mp3"
              preload="none"
              loop
              onPlaying={() => { setMusicOn(true); setMusicError(false); }}
              onPause={() => setMusicOn(false)}
              onError={() => { setMusicOn(false); setMusicError(true); }}
              hidden
            />

            {book && !isGuest && book.created_by === user?.id && (
              <Link
                to={`${createPageUrl("BookCreation")}?id=${book.id}`}
                aria-label={t('bookView.editAdvanced')}
                className={`${isUnifiedBookEditor() ? "inline-flex" : "hidden md:inline-flex"} ${barBtn}`}
              >
                <PenTool className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t('reader.bar.edit')}</span>
              </Link>
            )}

            {isOwner && (
              <Link
                className={barBtn}
                to={isUnifiedBookEditor() && book.status === "complete" ? `${createPageUrl("BookCreation")}?id=${encodeURIComponent(book.id)}&tab=print` : printEditionUrl(book.id)}
              >
                <Printer aria-hidden="true" className="h-4 w-4 shrink-0" />
                <span>{editionLabels(isRTL).bookEntry}</span>
              </Link>
            )}

            {isOwner && !book.printEdition && book.print_size !== 'landscape-210x170' && fullyIllustrated && <OrderBookButton bookId={book.id} />}
          </div>
          {musicError && <p className="w-full text-xs text-center text-sp-ink-600 dark:text-sp-on-night-muted" role="status">{t('reader.musicUnavailable')}</p>}
        </div>

        {/* PDF progress bar */}
        {isExportingPDF && (
          <div className="px-3 pb-1 max-w-7xl mx-auto">
            <div
              className="w-full bg-[#efe4ce] dark:bg-sp-night-800 rounded-full h-1"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pdfProgress}
              aria-label={t('bookView.exportingPdf') || 'Exporting PDF'}
            >
              <div
                className="bg-[#d99b26] dark:bg-[#f5d5a2] h-1 rounded-full transition-all motion-safe:duration-300"
                style={{ width: `${pdfProgress}%` }}
                aria-hidden="true"
              />
            </div>
          </div>
        )}
      </header>

      {/* Reading progress bar */}
      <div
        className="h-1 bg-[#e6dac4] dark:bg-[#23294d]"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={pages.length > 1 ? pages.length - 1 : 0}
        aria-valuenow={currentPageIndex}
        aria-valuetext={currentPage ? pageLabel(currentPage) : undefined}
        aria-label={t('bookView.readingProgress') || 'Reading progress'}
      >
        <motion.div
          className="h-1 bg-[#d99b26] dark:bg-[#f5d5a2]"
          initial={false}
          animate={{
            width: pages.length > 1
              ? `${(currentPageIndex / (pages.length - 1)) * 100}%`
              : "0%"
          }}
          transition={{ duration: reduceMotion ? 0 : 0.3 }}
          aria-hidden="true"
        />
      </div>

      <p className="sr-only" role="status">{currentPage ? pageLabel(currentPage) : ""}</p>

      {/* Book content */}
      <main className="flex-1 flex flex-col">
        {book && pages.length > 0 ? (
          <div className="flex-1 flex flex-col">
            {/* Book viewer */}
            <div className={`flex-1 flex flex-col items-center justify-start p-4 md:justify-center md:p-8 ${nightMode ? nightBg : ""}`}>
              <div
                className="reader-desk w-full max-w-4xl"
                onTouchStart={handleTouchStart}
                onTouchEnd={handleTouchEnd}
                onTouchCancel={() => { touchStartRef.current = null; }}
                style={/** @type {React.CSSProperties} */ ({ "--reading-scale": zoomLevel })}
              >
                <PageFlip
                  pageKey={currentPage.page_number}
                  direction={direction}
                  isRTL={bookIsRTL}
                  onPrev={goToPreviousPage}
                  onNext={goToNextPage}
                  canGoPrev={currentPageIndex > 0}
                  canGoNext={currentPageIndex < pages.length - 1}
                >
                  <div className={`${nightCard} rounded-2xl shadow-xl overflow-hidden ring-1 ${nightMode ? "ring-gray-700" : "ring-black/5 dark:ring-white/10"} transition-colors motion-safe:duration-300`}>
                    {isCoverPage ? (
                      /* Cover page */
                      <div className="reader-cover relative" lang={bookLocale?.code} dir={bookIsRTL ? "rtl" : "ltr"}>
                        {coverImage ? (
                          <ReaderIllustration onAvailability={failed => recordArtFailure("cover", failed)} key={coverImage}
                            src={coverImage}
                            alt={book.title}
                            className="reader-cover-art object-contain"
                          />
                        ) : (
                          <div className="w-full h-full bg-[#151a39] flex items-center justify-center">
                            <div className="text-center p-8">
                              <div className="text-6xl mb-4">📖</div>
                              <h2
                                className="text-3xl md:text-4xl font-bold text-white mb-4 drop-shadow-sm"
                                style={{ fontFamily: getBookFontFamily() }}
                              >
                                {book.title}
                              </h2>
                              {book.child_name && (
                                <p className="text-xl text-white/80">
                                  {t('bookView.storyFor', { name: book.child_name })}
                                </p>
                              )}
                            </div>
                          </div>
                        )}
                        {/* Cover overlay with title when image exists */}
                        {coverImage && (
                          <div className="reader-cover-title text-center p-4">
                            <h2
                              className="text-xl md:text-2xl font-bold text-white drop-shadow-sm"
                              style={{ fontFamily: getBookFontFamily() }}
                            >
                              {book.title}
                            </h2>
                          </div>
                        )}
                        {currentPage?.text_content && currentPage.text_content.trim() !== book.title && (
                          <div className="reader-intro" dir="auto"><p className="reader-prose" style={{ fontFamily: getBookFontFamily() }}>{currentPage.text_content}</p></div>
                        )}
                      </div>
                    ) : (
                      <figure className="reader-leaf" lang={bookLocale?.code} data-layout={currentPage?.layout_type} dir={bookIsRTL ? "rtl" : "ltr"}>
                        <div className="reader-art" lang={LANGUAGES[interfaceLanguage]?.code}>
                          {currentPage?.image_url ? (
                            <ReaderIllustration onAvailability={failed => recordArtFailure(currentPage.page_number, failed)} key={currentPage.image_url} className="reader-page-art" src={currentPage.image_url} alt={pageLabel(currentPage)} />
                          ) : (
                            <p className="reader-art-pending"><BookOpen aria-hidden="true" />{t('bookView.noIllustration')}</p>
                          )}
                        </div>
                        <span className="reader-folio" aria-hidden="true">{currentPage.page_number}</span>
                        <figcaption>{currentPage?.text_content && <p className="reader-prose" style={{ fontFamily: getBookFontFamily() }}>{currentPage.text_content}</p>}</figcaption>
                      </figure>
                    )}
                  </div>
                </PageFlip>
              </div>
            </div>

            {/* "The End" celebration section */}
            <AnimatePresence>
              {fullyIllustrated && currentPageIndex === pages.length - 1 && pages.length > 1 && (
                <motion.div
                  initial={reduceMotion ? false : { opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduceMotion ? undefined : { opacity: 0, y: 20 }}
                  transition={{ duration: 0.4, ease: "easeOut" }}
                  className={`px-4 pt-6 pb-2 text-center ${nightBg} transition-colors motion-safe:duration-300`}
                >
                  <div className={`max-w-2xl mx-auto rounded-2xl p-6 shadow-lg ring-1 ${
                    nightMode
                      ? "bg-gray-900 ring-gray-700"
                      : "bg-gradient-to-br from-[#fff8e9] to-[#fef3c7] dark:from-[#3a2e16] dark:to-[#282d39] ring-[#e6dac4] dark:ring-white/15"
                  }`}>
                    <img className="reader-ending-art" src="/images/spx/characters/child_self.webp" alt="" />
                    <h3 className={`text-2xl font-bold mb-1 ${nightMode ? "text-amber-100" : "text-[#784b0f] dark:text-[#f5d5a2]"}`}>
                      {t('bookView.finishedBook')}
                    </h3>
                    <p className={`text-sm mb-5 ${nightMode ? "text-gray-400" : "text-gray-500 dark:text-gray-400"}`}>
                      {t('reader.finished')}
                    </p>
                    <div className={`flex flex-wrap justify-center gap-3 ${isRTL ? "flex-row-reverse" : ""}`}>
                      <Button
                        variant="outline"
                        onClick={() => {
                          bookReadAwardedRef.current = false;
                          goToPage(0);
                        }}
                        className="flex items-center gap-2 rounded-xl"
                      >
                        <BookOpen className="h-4 w-4" />
                        {t('bookView.readAgain')}
                      </Button>

                      {isGuest ? (
                        <Button
                          onClick={() => navigateToLogin()}
                          className="bg-[#151a39] text-[#fff7e6] hover:bg-[#2b3158] flex items-center gap-2 rounded-xl shadow-md"
                        >
                          <LogIn className="h-4 w-4" />
                          {t('bookView.signInToCreate')}
                        </Button>
                      ) : (
                        <>
                          {isOwner && book.id === bookId && book.status === "complete" && (
                            <Button asChild variant="outline" className="min-h-11 flex items-center gap-2 rounded-xl">
                              <Link to={`${createPageUrl("BookCreation")}?id=${encodeURIComponent(book.id)}&tab=share`}>
                                <Share2 className="h-4 w-4" />
                                {t('bookView.share')}
                              </Link>
                            </Button>
                          )}

                          <Link to={createPageUrl("BookWizard")}>
                            <Button className="bg-[#151a39] text-[#fff7e6] hover:bg-[#2b3158] flex items-center gap-2 rounded-xl shadow-md">
                              <Plus className="h-4 w-4" />
                              {t('bookView.createNewBook')}
                            </Button>
                          </Link>
                        </>
                      )}
                    </div>

                    {/* Gift-edition demand gate (measurement only, no payment) */}
                    <GiftEditionCTA book={book} isGuest={isGuest} nightMode={nightMode} />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

          </div>
        ) : (
          /* No book state */
          <div className="flex-1 flex items-center justify-center p-8">
            <div className="text-center max-w-sm">
              <div className="text-6xl mb-4">📚</div>
              <h2 className={`text-2xl font-bold mb-4 ${nightMode ? "text-amber-50" : "text-gray-900 dark:text-white"}`}>
                {t('bookView.noBook.title')}
              </h2>
              <p className={`mb-6 ${nightMode ? "text-gray-400" : "text-gray-600 dark:text-gray-300"}`}>
                {t('bookView.noBook.description')}
              </p>
              <Link to={createPageUrl(isGuest ? "Home" : "Library")}>
                <Button className="bg-[#151a39] text-[#fff7e6] hover:bg-[#2b3158] rounded-xl shadow-md">
                  <Home className={`h-4 w-4 ${isRTL ? "ml-2" : "mr-2"}`} />
                  {isGuest ? t("pageNotFound.goHome") : t('bookView.noBook.goToLibrary')}
                </Button>
              </Link>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

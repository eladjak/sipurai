import StorybookArt from '@/components/storybook/StorybookArt';
import CharactersEntry from "@/screens/shelf/CharactersEntry";

import { useState, useEffect, useLayoutEffect, useRef, useCallback } from "react";
import { Link } from "react-router-dom";
import { createPageUrl } from "@/utils";
import { Book } from "@/entities/Book";
import { copyBook } from "@/components/library/copyBook";
import { useI18n } from "@/components/i18n/i18nProvider";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import {
  PlusCircle,
  Search,
  Filter,
  X,
  LayoutGrid,
  List,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { motion, AnimatePresence } from "framer-motion";
import BookCard from "../components/library/BookCard";
import { useDeferredBookDelete } from "@/hooks/useDeferredBookDelete";
import EmptyState from "../components/library/EmptyState";

export default function Library() {
  const { user } = useCurrentUser();
  // Recovery and pending attempts last only for this mounted Library view.
  const copyPlans = useRef(new Map());
  const pendingCopies = useRef(new Map());
  return <FamilyLibrary key={user?.id ?? ''} ownerId={user?.id} copyPlans={copyPlans.current} pendingCopies={pendingCopies.current} />;
}

function FamilyLibrary({ ownerId, copyPlans, pendingCopies }) {
  const { t, isRTL } = useI18n();
  const mounted = useRef(false);
  const request = useRef(0);
  const activeCopy = useRef(null);
  const feedbackRegion = useRef(null);
  const [copySourceId, setCopySourceId] = useState(null);
  const [copyFeedback, setCopyFeedback] = useState(null);
  const [books, setBooks] = useState([]);
  const [isLoading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [filters, setFilters] = useState({
    status: "all",
    genre: "all",
    age_range: "all",
    language: "all"
  });
  const [showFilters, setShowFilters] = useState(false);

  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const loadBooks = useCallback(async () => {
    if (!mounted.current) return;
    const active = ++request.current;
    const isCurrent = () => mounted.current && request.current === active;
    if (!ownerId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const found = await Book.filter({ created_by: ownerId }, "-created_date");
      if (isCurrent()) {
        setBooks(Array.isArray(found) ? found.filter(book => book?.created_by === ownerId) : []);
        setLoadError(false);
      }
    } catch {
      if (isCurrent()) {
        setBooks([]);
        setLoadError(true);
      }
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [ownerId]);

  useEffect(() => {
    loadBooks();
    return () => { request.current += 1; };
  }, [loadBooks]);

  useEffect(() => {
    if (copyFeedback) feedbackRegion.current?.focus();
  }, [copyFeedback]);

  const { scheduleDelete, isHidden } = useDeferredBookDelete({ onCommitted: loadBooks, onFailed: (_id, err) => { if (err?.code !== 'network') loadBooks(); } });
  const visibleBooks = books.filter(book => !isHidden(book.id));

  const filterBooks = () => {
    let results = [...visibleBooks];

    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      results = results.filter(book =>
        (book.title || '').toLowerCase().includes(query) ||
        (book.child_name || '').toLowerCase().includes(query)
      );
    }

    if (filters.status !== "all") {
      results = results.filter(book => book.status === filters.status);
    }
    if (filters.genre !== "all") {
      results = results.filter(book => book.genre === filters.genre);
    }
    if (filters.age_range !== "all") {
      results = results.filter(book => book.age_range === filters.age_range);
    }
    if (filters.language !== "all") {
      results = results.filter(book => book.language === filters.language);
    }

    results.sort((a, b) => String(b.created_date || "").localeCompare(String(a.created_date || "")));
    return results;
  };

  const filteredBooks = filterBooks();

  const handleFilterChange = (key, value) => {
    setFilters(prev => ({ ...prev, [key]: value }));
  };

  const resetFilters = () => {
    setFilters({ status: "all", genre: "all", age_range: "all", language: "all" });
    setSearchQuery("");
  };

  const duplicateBook = async (id, recovery = null) => {
    const ownerPlans = copyPlans.get(ownerId);
    recovery ??= ownerPlans?.get(id);
    const source = recovery?.source ?? books.find(book => book.id === id);
    if (!source || !ownerId || !mounted.current || activeCopy.current || pendingCopies.get(ownerId)?.has(id)) return;

    if (!pendingCopies.has(ownerId)) pendingCopies.set(ownerId, new Set());
    pendingCopies.get(ownerId).add(id);
    const operation = {};
    activeCopy.current = operation;
    setCopySourceId(id);
    setCopyFeedback(null);
    const isCurrent = () => mounted.current && activeCopy.current === operation;
    try {
      const title = `${source.title || t("libraryLegacy.untitledBook")} (${t("library.copy")})`;
      const result = await copyBook({ source, ownerId, title, isCurrent, resume: recovery, onPlan: plan => {
        if (!copyPlans.has(ownerId)) copyPlans.set(ownerId, new Map());
        copyPlans.get(ownerId).set(id, { ...plan, sourceId: id, source });
      } });
      if (result?.kind === 'resumeConflict') copyPlans.get(ownerId)?.delete(id);
      if (!isCurrent() || !result) return;
      if (['complete', 'emptyDraft'].includes(result.kind)) {
        copyPlans.get(ownerId)?.delete(id);
      }
      setCopyFeedback({ ...result, sourceId: id, source });
      if (result.kind === "createError" || result.copy) await loadBooks();
    } finally {
      pendingCopies.get(ownerId)?.delete(id);
      if (isCurrent()) {
        activeCopy.current = null;
        setCopySourceId(null);
      }
    }
  };

  const genreOptions = [
    { value: "all", label: t("library.allGenres") },
    { value: "adventure", label: t("library.genreOptions.adventure") },
    { value: "fairy_tale", label: t("library.genreOptions.fairy_tale") },
    { value: "educational", label: t("library.genreOptions.educational") },
    { value: "bedtime", label: t("library.genreOptions.bedtime") },
    { value: "fantasy", label: t("library.genreOptions.fantasy") },
    { value: "science", label: t("library.genreOptions.science") },
    { value: "animals", label: t("library.genreOptions.animals") },
    { value: "sports", label: t("library.genreOptions.sports") }
  ];

  const ageRangeOptions = [
    { value: "all", label: t("library.allAges") },
    { value: "2-4", label: t("library.ageRangeOptions.years_2_4") },
    { value: "5-7", label: t("library.ageRangeOptions.years_5_7") },
    { value: "8-10", label: t("library.ageRangeOptions.years_8_10") },
    { value: "11+", label: t("library.ageRangeOptions.years_11plus") }
  ];

  const languageOptions = [
    { value: "all", label: t("library.allLanguages") },
    { value: "english", label: t("library.languageOptions.english") },
    { value: "hebrew", label: t("library.languageOptions.hebrew") },
    { value: "yiddish", label: t("library.languageOptions.yiddish") }
  ];

  const hasActiveFilters = filters.status !== "all" || filters.genre !== "all" ||
    filters.age_range !== "all" || filters.language !== "all";

  const hasQuery = Boolean(searchQuery || hasActiveFilters);
  const feedbackText = copyFeedback && ({
    readError: () => t('libraryLegacy.readError'),
    createError: () => t('libraryLegacy.createError'),
    interrupted: () => t('libraryLegacy.interrupted'),
    resumeConflict: () => t('libraryLegacy.resumeConflict'),
    emptyDraft: () => t('libraryLegacy.emptyDraft'),
    complete: () => t('libraryLegacy.complete', { count: copyFeedback.count }),
  })[copyFeedback.kind]?.();
  const clearQuery = () => {
    setSearchQuery("");
    resetFilters();
  };
  const bookState = isLoading ? (
    <EmptyState title={t("shelf.loading")} status="status" />
  ) : loadError ? (
    <EmptyState title={t("shelf.errorTitle")} description={t("shelf.error")} status="alert"
      actionLabel={t("shelf.retry")} onAction={loadBooks} />
  ) : hasQuery ? (
    <EmptyState title={t("shelf.noMatchesTitle")} description={t("library.adjustFilters")}
      actionLabel={t("shelf.clearFilters")} onAction={clearQuery} />
  ) : (
    <EmptyState title={t("library.noBooks")} description={t("library.createFirst")}
      actionLabel={t("library.createBook")} actionLink={createPageUrl("BookWizard")} />
  );

  return (
    <div className="sp-shell max-w-6xl mx-auto pb-12" dir={isRTL ? "rtl" : "ltr"}>
      <header className="storybook-surface mb-5">
        <div className="storybook-surface__copy">
          <h1 className="font-sp-display text-2xl font-semibold sm:text-3xl">{t("library.title")}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-[#fff0d5] sm:text-base">
            <span>{t("library.subtitle")}</span>
            {books.length > 0 && <Badge variant="secondary" className="shrink-0"><bdi dir="ltr">{books.length}</bdi></Badge>}
          </div>
          <Link className="storybook-surface__action" to={createPageUrl("BookWizard")}>
            <PlusCircle size={18} className="shrink-0" aria-hidden="true" />{t("library.createNewBook")}
          </Link>
        </div>
        <StorybookArt scene="library" />
      </header>
      <CharactersEntry to="/Characters" />

      {copyFeedback && (
        <div
          ref={feedbackRegion}
          tabIndex={-1}
          role={["readError", "createError", "interrupted", "resumeConflict"].includes(copyFeedback.kind) ? "alert" : "status"}
          className="mb-5 rounded-xl border border-[#e6dac4] bg-[#fffbf0] p-4 text-[#151a39] dark:border-white/10 dark:bg-[#151a39] dark:text-[#fff7e6]"
        >
          <p>{feedbackText}</p>
          {copyFeedback.copy && <p className="break-words font-medium"><bdi>{copyFeedback.copy.title}</bdi></p>}
          {copyFeedback.kind === "readError" && books.some(book => book.id === copyFeedback.sourceId) && (
            <Button type="button" variant="outline" className="mt-2 min-h-11" onClick={() => duplicateBook(copyFeedback.sourceId)}>
              {t("shelf.retry")}
            </Button>
          )}
          {copyFeedback.kind === "interrupted" && (
            <Button type="button" variant="outline" className="mt-2 min-h-11 min-w-11" onClick={() => duplicateBook(copyFeedback.sourceId, copyFeedback)}>
              {t("libraryLegacy.resumeCopy")}
            </Button>
          )}
          {copyFeedback.kind === "emptyDraft" && (
            <Button asChild variant="outline" className="mt-2 min-h-11">
              <Link to={`${createPageUrl("BookCreation")}?id=${encodeURIComponent(copyFeedback.copy.id)}`}>{t("libraryLegacy.openCopy")}</Link>
            </Button>
          )}
        </div>
      )}

      {/* Search + filter bar */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.1 }}
        className="mb-6 space-y-3"
      >
        <div className={`flex flex-col sm:flex-row gap-3 ${isRTL ? "sm:flex-row-reverse" : ""}`}>
          <div className="relative flex-1">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 text-[#784b0f] dark:text-[#e7b249] h-4 w-4" />
            <Input
              placeholder={t("library.search")}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label={t("library.search")}
              className="ps-10 pe-12 rounded-2xl border-[#d9c6a7] dark:border-white/15 bg-[#fffbf0] dark:bg-[#151a39]/60 focus:border-[#d99b26] focus:ring-[#d99b26]/20 dark:text-[#fff7e6] min-h-11 h-11"
            />
            {searchQuery && (
              <Button
                variant="ghost"
                size="icon"
                className="absolute end-0 top-1/2 -translate-y-1/2 min-h-11 min-w-11 text-[#784b0f]/70 hover:text-[#784b0f] dark:text-[#fff7e6]/70 dark:hover:text-[#e7b249]"
                onClick={() => setSearchQuery("")}
                aria-label={t("libraryLegacy.clearSearch")}
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>
          <Button
            onClick={() => setShowFilters(!showFilters)}
            aria-expanded={showFilters}
            aria-controls="filter-panel"
            className={`min-h-11 rounded-2xl gap-2 ${
              showFilters || hasActiveFilters
                ? "bg-[#151a39] text-[#fff7e6] dark:bg-[#e7b249] dark:text-[#151a39] shadow-sm"
                : "bg-[#fffbf0] dark:bg-[#151a39]/60 text-[#784b0f] dark:text-[#fff7e6] border border-[#d9c6a7] dark:border-white/15 hover:border-[#d99b26] hover:bg-[#fff7e6] dark:hover:bg-white/5"
            }`}
          >
            <Filter className="h-4 w-4" />
            {t("library.filters")}
            {hasActiveFilters && (
              <Badge className="ms-1 bg-white/20 text-white border-0 text-xs px-1.5">
                {t("library.active")}
              </Badge>
            )}
          </Button>
        </div>

        {/* Filter panel */}
        <AnimatePresence>
          {showFilters && (
            <motion.div
              id="filter-panel"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.25 }}
              className="overflow-hidden"
            >
              <Card className="border border-[#e6dac4] dark:border-white/10 shadow-sm rounded-2xl bg-[#fffbf0] dark:bg-[#151a39]/70">
                <CardHeader className="pb-2 pt-4 px-5">
                  <div className="flex justify-between items-center">
                    <CardTitle className="text-base text-gray-800 dark:text-white">{t("library.filters")}</CardTitle>
                    <Button variant="ghost" size="sm" onClick={resetFilters} className="min-h-11 text-[#784b0f] hover:text-[#151a39] hover:bg-[#fff7e6] dark:text-[#e7b249] dark:hover:bg-white/5 text-sm">
                      {t("library.reset")}
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="px-5 pb-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                    {[
                      { key: "status", label: t("library.status"), options: [
                        { value: "all", label: t("library.allStatus") },
                        { value: "draft", label: t("library.draft") },
                        { value: "generating", label: t("library.generating") },
                        { value: "partial", label: t("library.partial") },
                        { value: "failed", label: t("library.failed") },
                        { value: "complete", label: t("library.complete") },
                      ]},
                      { key: "genre", label: t("library.genre"), options: genreOptions },
                      { key: "age_range", label: t("library.ageRange"), options: ageRangeOptions },
                      { key: "language", label: t("library.language"), options: languageOptions },
                    ].map(({ key, label, options }) => (
                      <div key={key} className="space-y-1.5">
                        <label className={`text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide ${isRTL ? "text-right block" : ""}`}>{label}</label>
                        <Select value={filters[key]} onValueChange={(value) => handleFilterChange(key, value)}>
                          <SelectTrigger className="min-h-11 rounded-xl border-[#d9c6a7] dark:border-white/15 bg-white dark:bg-[#151a39] focus:ring-[#d99b26]/20">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="dark:bg-gray-800 dark:border-gray-700">
                            {options.map(option => (
                              <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {/* View toggle + count */}
      <Tabs defaultValue="grid" dir={isRTL ? "rtl" : "ltr"} className="space-y-4">
        <div className="flex justify-between items-center">
          <div className="text-sm text-gray-500 dark:text-gray-400 font-medium" aria-live="polite">
            {!isLoading && !loadError && <>
              <bdi dir="ltr" className="font-bold text-[#784b0f] dark:text-[#e7b249]">{filteredBooks.length}</bdi>
              {" "}{filteredBooks.length === 1 ? t("library.bookFound") : t("library.booksFound")}
            </>}
          </div>
          {/* Pill-style grid/list toggle */}
          <TabsList className="bg-[#f2e8d5] dark:bg-[#151a39] border border-[#e6dac4] dark:border-white/10 p-1 rounded-2xl gap-1 h-auto">
            <TabsTrigger
              value="grid"
              className="min-h-11 min-w-11 rounded-xl text-[#784b0f] dark:text-[#fff7e6] data-[state=active]:bg-[#151a39] data-[state=active]:text-[#fff7e6] dark:data-[state=active]:bg-[#e7b249] dark:data-[state=active]:text-[#151a39] data-[state=active]:shadow-sm p-2"
              aria-label={t("libraryLegacy.gridView")}
            >
              <LayoutGrid className="h-4 w-4" />
            </TabsTrigger>
            <TabsTrigger
              value="list"
              className="min-h-11 min-w-11 rounded-xl text-[#784b0f] dark:text-[#fff7e6] data-[state=active]:bg-[#151a39] data-[state=active]:text-[#fff7e6] dark:data-[state=active]:bg-[#e7b249] dark:data-[state=active]:text-[#151a39] data-[state=active]:shadow-sm p-2"
              aria-label={t("libraryLegacy.listView")}
            >
              <List className="h-4 w-4" />
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="grid" className="mt-0">
          {!isLoading && !loadError && filteredBooks.length > 0 ? (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5"
            >
              {filteredBooks.map((book, index) => (
                <motion.div
                  key={book.id}
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: Math.min(index * 0.05, 0.4) }}
                >
                  <BookCard book={book} viewType="grid" onDuplicate={duplicateBook} isDuplicating={copySourceId === book.id} copyDisabled={copySourceId !== null} onChanged={loadBooks} onDeleteBook={scheduleDelete} />
                </motion.div>
              ))}
            </motion.div>
          ) : bookState}
        </TabsContent>

        <TabsContent value="list" className="mt-0">
          {!isLoading && !loadError && filteredBooks.length > 0 ? (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="space-y-3"
            >
              {filteredBooks.map((book, index) => (
                <motion.div
                  key={book.id}
                  initial={{ opacity: 0, x: isRTL ? 10 : -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.3, delay: Math.min(index * 0.04, 0.4) }}
                >
                  <BookCard book={book} viewType="list" onDuplicate={duplicateBook} isDuplicating={copySourceId === book.id} copyDisabled={copySourceId !== null} onChanged={loadBooks} onDeleteBook={scheduleDelete} />
                </motion.div>
              ))}
            </motion.div>
          ) : bookState}
        </TabsContent>
      </Tabs>
    </div>
  );
}

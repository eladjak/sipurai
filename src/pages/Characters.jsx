import StorybookArt from '@/components/storybook/StorybookArt';
import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '@/components/i18n/i18nProvider';
import { Character } from '@/entities/Character';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { createPageUrl } from '@/utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Users2,
  Plus,
  Search,
  Filter,
  User,
  Sparkles,
  Grid3x3,
  List
} from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import "@/styles/sp-tokens.css";
import "@/styles/sp-fonts.css";

export default function Characters() {
  const { t, isRTL } = useI18n();
  const { user } = useCurrentUser();
  const [characters, setCharacters] = useState([]);
  const [filteredCharacters, setFilteredCharacters] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState("grid");
  const [filters, setFilters] = useState({
    gender: "all",
    artStyle: "all"
  });

  useEffect(() => {
    loadCharacters();
  }, []);

  useEffect(() => {
    filterCharacters();
  }, [characters, searchQuery, filters]);

  const loadCharacters = async () => {
    try {
      setIsLoading(true);
      const data = await Character.list("-created_date");
      // Filter to only show current user's characters (privacy)
      const userChars = user?.id
        ? data.filter(c => c.created_by === user.id)
        : [];
      setCharacters(userChars);
    } catch (error) {
      setLoadError(true);
    } finally {
      setIsLoading(false);
    }
  };

  const filterCharacters = () => {
    let results = [...characters];

    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      results = results.filter(character => 
        character.name.toLowerCase().includes(query) ||
        character.personality?.toLowerCase().includes(query) ||
        character.appearance?.toLowerCase().includes(query)
      );
    }

    if (filters.gender !== "all") {
      results = results.filter(character => character.gender === filters.gender);
    }

    if (filters.artStyle !== "all") {
      results = results.filter(character => character.art_style === filters.artStyle);
    }

    setFilteredCharacters(results);
  };

  const handleFilterChange = (key, value) => {
    setFilters(prev => ({
      ...prev,
      [key]: value
    }));
  };

  const artStyleOptions = [
    { value: "all", label: t("characters.allStyles") },
    { value: "cartoon", label: t("characters.artStyles.cartoon") },
    { value: "disney", label: t("characters.artStyles.disney") },
    { value: "pixar", label: t("characters.artStyles.pixar") },
    { value: "watercolor", label: t("characters.artStyles.watercolor") },
    { value: "sketch", label: t("characters.artStyles.sketch") },
    { value: "realistic", label: t("characters.artStyles.realistic") },
    { value: "anime", label: t("characters.artStyles.anime") },
    { value: "comic", label: t("characters.artStyles.comic") },
    { value: "storybook", label: t("characters.artStyles.storybook") },
    { value: "impressionist", label: t("characters.artStyles.impressionist") },
    { value: "fantasy", label: t("characters.artStyles.fantasy") },
    { value: "pop_art", label: t("characters.artStyles.popArt") },
    { value: "crayon", label: t("characters.artStyles.crayon") },
    { value: "collage", label: t("characters.artStyles.collage") },
    { value: "gouache", label: t("characters.artStyles.gouache") },
    { value: "chibi", label: t("characters.artStyles.chibi") }
  ];

  const getArtStyleLabel = (style) =>
    artStyleOptions.find((option) => option.value === style)?.label || style;

  const getGenderLabel = (gender) => {
    if (gender === "boy") return t("characters.boy");
    if (gender === "girl") return t("characters.girl");
    if (gender === "neutral") return t("characters.neutral");
    return gender;
  };

  if (isLoading) {
    return (
      <div className="sp-shell max-w-6xl mx-auto p-4 md:p-6 font-sp-body" dir={isRTL ? "rtl" : "ltr"} aria-busy="true" role="status">
        <div className="rounded-sp-lg bg-[#151a39]/10 dark:bg-sp-night-800 p-6 mb-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-2">
            <Skeleton className="h-8 w-48" />
            <Skeleton className="h-4 w-72" />
          </div>
          <Skeleton className="h-11 w-40 rounded-sp-sm" />
        </div>
        <div className="mb-6">
          <Skeleton className="h-11 w-full max-w-sm rounded-sp-sm" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {Array(6).fill(0).map((_, index) => (
            <Card key={index} className="overflow-hidden rounded-sp-md border border-[#e6dac4] dark:border-white/10 bg-sp-card dark:bg-sp-night-800">
              <Skeleton className="aspect-[4/3] w-full rounded-none" />
              <CardContent className="p-5 space-y-3">
                <Skeleton className="h-6 w-32" />
                <div className="flex gap-2">
                  <Skeleton className="h-6 w-16 rounded-full" />
                  <Skeleton className="h-6 w-20 rounded-full" />
                </div>
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-11 w-full rounded-sp-sm" />
              </CardContent>
            </Card>
          ))}
        </div>
        <span className="sr-only">{t("characters.loadingAria")}</span>
      </div>
    );
  }

  return (
    <div className="sp-shell min-h-dvh bg-[#f8f1e3]/55 dark:bg-sp-night-900 font-sp-body text-sp-ink-900 dark:text-sp-on-night" dir={isRTL ? "rtl" : "ltr"}>
      <div className="max-w-6xl mx-auto p-4 md:p-6">
        <header className="storybook-surface mb-6">
          <div className="storybook-surface__copy text-start">
            <h1 className="font-sp-display text-2xl font-semibold sm:text-3xl text-[#fff7e6]">{t("characters.title")}</h1>
            <p className="mt-1 text-sm text-[#fff0d5] sm:text-base">{t("characters.subtitle")}</p>
            <Link className="storybook-surface__action" to={createPageUrl("CharacterEditor")}>
              <Plus size={18} className="shrink-0" aria-hidden="true" />{t("characters.createNew")}
            </Link>
          </div>
          <StorybookArt scene="characters" />
        </header>

        <div className="mb-6 rounded-sp-md border border-[#e6dac4] dark:border-white/10 bg-sp-card dark:bg-sp-night-800 p-4 shadow-sp-1 space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute start-3.5 top-1/2 -translate-y-1/2 text-sp-ink-500 dark:text-sp-on-night-muted h-4 w-4" aria-hidden="true" />
              <Input
                placeholder={t("characters.search")}
                aria-label={t("characters.search")}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="min-h-11 ps-10 rounded-sp-sm bg-sp-paper dark:bg-sp-night-900/60 border-[#d9c6a7] dark:border-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36]"
              />
            </div>

            <div className="flex flex-wrap gap-3">
              <Select dir={isRTL ? "rtl" : "ltr"} value={filters.gender} onValueChange={(value) => handleFilterChange("gender", value)}>
                <SelectTrigger className="min-h-11 w-[145px] rounded-sp-sm bg-sp-paper dark:bg-sp-night-900/60 border-[#d9c6a7] dark:border-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36]">
                  <SelectValue placeholder={t("characters.allGenders")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("characters.allGenders")}</SelectItem>
                  <SelectItem value="boy">{t("characters.boy")}</SelectItem>
                  <SelectItem value="girl">{t("characters.girl")}</SelectItem>
                  <SelectItem value="neutral">{t("characters.neutral")}</SelectItem>
                </SelectContent>
              </Select>

              <Select dir={isRTL ? "rtl" : "ltr"} value={filters.artStyle} onValueChange={(value) => handleFilterChange("artStyle", value)}>
                <SelectTrigger className="min-h-11 w-[165px] rounded-sp-sm bg-sp-paper dark:bg-sp-night-900/60 border-[#d9c6a7] dark:border-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36]">
                  <SelectValue placeholder={t("characters.allStyles")} />
                </SelectTrigger>
                <SelectContent>
                  {artStyleOptions.map(option => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex justify-between items-center pt-1">
            <p className="text-sm font-medium text-sp-ink-600 dark:text-sp-on-night-muted">
              {filteredCharacters.length} {filteredCharacters.length === 1 ? t("characters.characterFound") : t("characters.charactersFound")}
            </p>
            <div className="flex gap-1 bg-[#f2e8d5] dark:bg-sp-night-900 rounded-sp-sm p-1 border border-[#e6dac4] dark:border-white/10">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setViewMode("grid")}
                aria-pressed={viewMode === "grid"}
                className={`min-h-11 min-w-11 p-0 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36] ${
                  viewMode === "grid"
                    ? "bg-[#151a39] text-[#fff7e6] hover:bg-[#1f2752] hover:text-[#fff7e6] dark:bg-[#f5d5a2] dark:text-[#151a39]"
                    : "text-sp-ink-600 hover:bg-[#e8dcc5] dark:text-sp-on-night-muted dark:hover:bg-sp-night-700"
                }`}
                aria-label={t("libraryLegacy.gridView")}
              >
                <Grid3x3 className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setViewMode("list")}
                aria-pressed={viewMode === "list"}
                className={`min-h-11 min-w-11 p-0 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36] ${
                  viewMode === "list"
                    ? "bg-[#151a39] text-[#fff7e6] hover:bg-[#1f2752] hover:text-[#fff7e6] dark:bg-[#f5d5a2] dark:text-[#151a39]"
                    : "text-sp-ink-600 hover:bg-[#e8dcc5] dark:text-sp-on-night-muted dark:hover:bg-sp-night-700"
                }`}
                aria-label={t("libraryLegacy.listView")}
              >
                <List className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </div>

        {loadError ? (
          <Card className="rounded-sp-lg border border-sp-danger/30 bg-sp-card dark:bg-sp-night-800 shadow-sp-1">
            <CardContent className="p-10 md:p-14 text-center flex flex-col items-center">
              <div className="rounded-full bg-sp-danger-50 dark:bg-red-900/30 p-5 mb-5">
                <Users2 className="h-11 w-11 text-sp-danger dark:text-red-300" aria-hidden="true" />
              </div>
              <h2 className="font-sp-display text-2xl font-bold text-sp-ink-900 dark:text-[#fff7e6] mb-3">
                {t("common.loadError")}
              </h2>
              <p className="text-sp-ink-600 dark:text-sp-on-night-muted mb-7 max-w-md mx-auto text-base leading-relaxed">
                {t("common.tryAgain")}
              </p>
              <Button
                size="lg"
                onClick={() => { setLoadError(false); loadCharacters(); }}
                className="min-h-12 px-8 rounded-sp-sm bg-[#151a39] hover:bg-[#1f2752] text-[#fff7e6] dark:bg-[#f5d5a2] dark:hover:bg-[#ffebc6] dark:text-[#151a39] font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36]"
              >
                {t("common.retry")}
              </Button>
            </CardContent>
          </Card>
        ) : filteredCharacters.length === 0 ? (
          <Card className="rounded-sp-lg border border-[#e6dac4] dark:border-white/10 bg-sp-card dark:bg-sp-night-800 shadow-sp-1 overflow-hidden">
            <CardContent className="p-8 md:p-12 text-center flex flex-col items-center">
              <div className="w-full max-w-md aspect-[16/10] rounded-sp-md overflow-hidden border border-[#e6dac4] dark:border-[#f5d5a2]/25 shadow-sp-1 mb-6 bg-[#151a39]">
                <img
                  src="/images/character-workshop.jpg"
                  alt=""
                  aria-hidden="true"
                  className="w-full h-full object-cover"
                  loading="lazy"
                />
              </div>
              <h2 className="font-sp-display text-2xl font-bold text-sp-ink-900 dark:text-[#fff7e6] mb-2">
                {characters.length === 0 ? t("characters.noCharacters") : t("characters.noResults")}
              </h2>
              <p className="text-sp-ink-600 dark:text-sp-on-night-muted mb-7 max-w-md mx-auto text-base leading-relaxed">
                {characters.length === 0 ? t("characters.createFirst") : t("characters.adjustFilters")}
              </p>
              <Link
                to={createPageUrl("CharacterEditor")}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-sp-sm bg-[#151a39] hover:bg-[#1f2752] text-[#fff7e6] dark:bg-[#f5d5a2] dark:hover:bg-[#ffebc6] dark:text-[#151a39] px-8 py-3 text-base font-semibold shadow-sp-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36] motion-safe:transition-colors"
              >
                <Sparkles className="h-5 w-5" aria-hidden="true" />
                {t("characters.createNew")}
              </Link>
            </CardContent>
          </Card>
        ) : viewMode === "grid" ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredCharacters.map((character) => (
              <Card
                key={character.id}
                className="group overflow-hidden rounded-sp-md border border-[#e6dac4] dark:border-white/10 bg-sp-card dark:bg-sp-night-800 shadow-sp-1 hover:shadow-sp-2 hover:border-[#c9ad7c] dark:hover:border-[#f5d5a2]/40 motion-safe:transition-all motion-safe:duration-200 motion-safe:hover:-translate-y-1 flex flex-col"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#151a39]">
                  {character.primary_image_url ? (
                    <img
                      src={character.primary_image_url}
                      alt={character.name}
                      className="h-full w-full object-cover object-top motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.03]"
                      loading="lazy"
                    />
                  ) : (
                    <div className="relative h-full w-full">
                      <img
                        src="/images/spx/storybook/characters.webp"
                        alt=""
                        aria-hidden="true"
                        className="h-full w-full object-cover opacity-45"
                        loading="lazy"
                      />
                      <div className="absolute inset-0 flex items-center justify-center bg-[#151a39]/40">
                        <span
                          aria-hidden="true"
                          className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-[#f5d5a2]/60 bg-[#151a39]/80 font-sp-display text-3xl font-bold text-[#f5d5a2]"
                        >
                          {character.name?.trim().charAt(0) || <User className="h-9 w-9" />}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                <CardContent className="p-5 flex-1 flex flex-col text-start">
                  <h2 className="font-sp-display text-xl font-bold text-sp-ink-900 dark:text-[#fff7e6] mb-2 truncate">
                    {character.name}
                  </h2>

                  <div className="flex flex-wrap gap-1.5 mb-3">
                    {character.age && (
                      <Badge variant="outline" className="text-xs rounded-sp-pill bg-[#f8f1e3] text-[#3a2e20] border-[#e6dac4] dark:bg-sp-night-700 dark:text-[#fff0d5] dark:border-white/10">
                        {character.age} {t("characters.years")}
                      </Badge>
                    )}
                    {character.gender && (
                      <Badge variant="outline" className="text-xs rounded-sp-pill bg-[#f8f1e3] text-[#3a2e20] border-[#e6dac4] dark:bg-sp-night-700 dark:text-[#fff0d5] dark:border-white/10">
                        {getGenderLabel(character.gender)}
                      </Badge>
                    )}
                    {character.art_style && (
                      <Badge variant="outline" className="text-xs rounded-sp-pill bg-[#fff9eb] text-[#6d491c] border-[#e8d5b0] dark:bg-[#f5d5a2]/15 dark:text-[#f5d5a2] dark:border-[#f5d5a2]/30">
                        {getArtStyleLabel(character.art_style)}
                      </Badge>
                    )}
                  </div>

                  {character.personality && (
                    <p className="text-sm text-sp-ink-600 dark:text-sp-on-night-muted mb-4 line-clamp-2 flex-1">
                      {character.personality}
                    </p>
                  )}

                  <Link
                    to={`${createPageUrl("CharacterEditor")}?id=${character.id}`}
                    className="mt-auto inline-flex min-h-11 w-full items-center justify-center rounded-sp-sm bg-[#151a39] hover:bg-[#1f2752] text-[#fff7e6] dark:bg-[#f5d5a2] dark:hover:bg-[#ffebc6] dark:text-[#151a39] px-4 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36] motion-safe:transition-colors"
                  >
                    {t("characters.edit")}
                  </Link>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            {filteredCharacters.map((character) => (
              <Card
                key={character.id}
                className="overflow-hidden rounded-sp-md border border-[#e6dac4] dark:border-white/10 bg-sp-card dark:bg-sp-night-800 shadow-sp-1 hover:shadow-sp-2 hover:border-[#c9ad7c] motion-safe:transition-all"
              >
                <CardContent className="p-4 sm:p-5">
                  <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 text-start">
                    <div className="h-24 w-24 sm:h-28 sm:w-28 shrink-0 overflow-hidden rounded-sp-sm border border-[#e6dac4] dark:border-white/15 bg-[#151a39]">
                      {character.primary_image_url ? (
                        <img
                          src={character.primary_image_url}
                          alt={character.name}
                          className="h-full w-full object-cover object-top"
                          loading="lazy"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-[#151a39] font-sp-display text-2xl font-bold text-[#f5d5a2]">
                          {character.name?.trim().charAt(0) || <User className="h-8 w-8" aria-hidden="true" />}
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                        <div className="min-w-0 flex-1">
                          <h2 className="font-sp-display font-bold text-xl text-sp-ink-900 dark:text-[#fff7e6] mb-1.5">{character.name}</h2>
                          <div className="flex flex-wrap gap-1.5 mb-2">
                            {character.age && (
                              <Badge variant="outline" className="text-xs rounded-sp-pill bg-[#f8f1e3] text-[#3a2e20] border-[#e6dac4] dark:bg-sp-night-700 dark:text-[#fff0d5] dark:border-white/10">
                                {character.age} {t("characters.years")}
                              </Badge>
                            )}
                            {character.gender && (
                              <Badge variant="outline" className="text-xs rounded-sp-pill bg-[#f8f1e3] text-[#3a2e20] border-[#e6dac4] dark:bg-sp-night-700 dark:text-[#fff0d5] dark:border-white/10">
                                {getGenderLabel(character.gender)}
                              </Badge>
                            )}
                            {character.art_style && (
                              <Badge variant="outline" className="text-xs rounded-sp-pill bg-[#fff9eb] text-[#6d491c] border-[#e8d5b0] dark:bg-[#f5d5a2]/15 dark:text-[#f5d5a2] dark:border-[#f5d5a2]/30">
                                {getArtStyleLabel(character.art_style)}
                              </Badge>
                            )}
                          </div>

                          {character.personality && (
                            <p className="text-sm text-sp-ink-600 dark:text-sp-on-night-muted mb-1.5 line-clamp-2">
                              <span className="font-semibold text-sp-ink-900 dark:text-[#fff7e6]">{t("characters.personality")}:</span> {character.personality}
                            </p>
                          )}

                          {character.appearance && (
                            <p className="text-sm text-sp-ink-600 dark:text-sp-on-night-muted line-clamp-2">
                              <span className="font-semibold text-sp-ink-900 dark:text-[#fff7e6]">{t("characters.appearance")}:</span> {character.appearance}
                            </p>
                          )}
                        </div>

                        <Link
                          to={`${createPageUrl("CharacterEditor")}?id=${character.id}`}
                          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-sp-sm bg-[#151a39] hover:bg-[#1f2752] text-[#fff7e6] dark:bg-[#f5d5a2] dark:hover:bg-[#ffebc6] dark:text-[#151a39] px-5 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36] motion-safe:transition-colors"
                        >
                          {t("characters.edit")}
                        </Link>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

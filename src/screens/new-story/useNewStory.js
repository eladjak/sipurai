import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Book } from "@/entities/Book";
import { Page } from "@/entities/Page";
import { InvokeLLM, GenerateImage } from "@/integrations/Core";
import { generateBookIncremental } from "@/lib/bookGeneration";
import { buildRecipe, pageCountFor } from "@/lib/bookRecipe";
import {
  reserveBookSlot,
  clearActiveBookKey,
  newBookKey,
  QuotaError,
} from "@/lib/bookQuota";
import { initialEditionFields } from "@/lib/printEdition/model";
import { moderateInput } from "@/utils/content-moderation";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { canCreateBook, recordBookCreation } from "@/utils/bookRateLimit";
import { getBookTranslation } from "@/utils/book-translations";

export function newStoryStorageKey(ownerId) {
  const encoded = encodeURIComponent(ownerId);
  return `sipurai_new_story_v2_${encoded.length}_${encoded}`;
}

function waitingUpdate(event, previous) {
  let stage;
  switch (event.type) {
    case "phase":
      if (event.phase !== "editing" && event.phase !== "outline") return previous;
      stage = event.phase;
      break;
    case "book-created":
    case "resumed":
    case "plan-saved":
      stage = "pages";
      break;
    case "page-text":
      stage = Number.isInteger(event.total) && event.total > 0 && event.ready === event.total
        ? "storyWritten"
        : "writing";
      break;
    case "page-image":
      stage = "drawing";
      break;
    default:
      return previous;
  }
  const { ready, illustrated, total } = event;
  const counts = Number.isInteger(total) && total > 0 &&
    Number.isInteger(ready) && ready >= 0 && ready <= total &&
    Number.isInteger(illustrated) && illustrated >= 0 && illustrated <= ready
    ? { ready, illustrated, total }
    : previous?.counts;
  return { stage, counts };
}

export function useNewStory(language, leaveMessage) {
  const { user } = useCurrentUser();
  const ownerId = user?.id || null;
  const ownerRef = useRef(ownerId);
  ownerRef.current = ownerId;
  const [loadedOwner, setLoadedOwner] = useState(null);
  const [step, setStep] = useState(0),
    [hero, setHero] = useState(null),
    [topic, setTopic] = useState("");
  const [length, setLength] = useState("medium"),
    [style, setStyle] = useState("disney");
  const [printEdition, setPrintEdition] = useState(null),
    [printSize, setPrintSize] = useState("square-220");
  const [quotaError, setQuotaError] = useState(null);
  const [inFlight, setInFlight] = useState(false);
  const [waiting, setWaiting] = useState(null);
  const [state, setState] = useState(null),
    [bookId, setBookId] = useState(null),
    [invalid, setInvalid] = useState(false);
  const lock = useRef(false),
    key = useRef(null),
    savedBook = useRef(null);
  useLayoutEffect(() => {
    key.current = null;
    savedBook.current = null;
    setState(null);
    setWaiting(null);
    setBookId(null);
    setStep(0);
    setHero(null);
    setTopic("");
    setLength("medium");
    setStyle("disney");
    setPrintEdition(null);
    setPrintSize("square-220");
    if (!ownerId) {
      setLoadedOwner(null);
      return;
    }
    try {
      const raw = localStorage.getItem(newStoryStorageKey(ownerId));
      if (raw) {
        const draft = JSON.parse(raw);
        setStep(
          Number.isInteger(draft.step) && draft.step >= 0 && draft.step <= 2
            ? draft.step
            : 0,
        );
        setHero(draft.hero || null);
        setTopic(typeof draft.topic === "string" ? draft.topic : "");
        setLength(draft.length || "medium");
        setStyle(draft.style || "disney");
        setPrintEdition(draft.printEdition || null);
        setPrintSize(draft.printSize || "square-220");
        key.current = draft.attemptId || null;
      }
    } catch {
      /* Invalid storage is never used as another account's draft. */
    }
    setLoadedOwner(ownerId);
  }, [ownerId]);
  const writeDraft = (attemptId = key.current) => {
    if (!ownerId || loadedOwner !== ownerId || ownerRef.current !== ownerId)
      return false;
    try {
      localStorage.setItem(
        newStoryStorageKey(ownerId),
        JSON.stringify({
          step,
          hero,
          topic,
          length,
          style,
          printEdition,
          printSize,
          attemptId: attemptId || null,
        }),
      );
      return true;
    } catch {
      return false;
    }
  };
  useEffect(() => {
    if (ownerId && loadedOwner === ownerId && !state && (hero || topic))
      writeDraft();
  }, [
    ownerId,
    loadedOwner,
    step,
    hero,
    topic,
    length,
    style,
    printEdition,
    printSize,
    state,
  ]);
  useEffect(() => {
    const offline = () => {
      if (lock.current) setState("disconnected");
    };
    // The request still runs: back to waiting. Once it has failed, the retry button stays.
    const online = () => {
      if (lock.current) setState((s) => (s === "disconnected" ? "queued" : s));
    };
    window.addEventListener("offline", offline);
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", online);
    };
  }, []);
  useEffect(() => {
    if (!(hero || topic) || state) return;
    const before = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", before);
    const click = (e) => {
      const a = e.target.closest?.("a[href]");
      if (a && !window.confirm(leaveMessage)) e.preventDefault();
    };
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", before);
      document.removeEventListener("click", click, true);
    };
  }, [hero, topic, state, leaveMessage]);
  const start = async () => {
    if (lock.current) return;
    if (moderateInput(topic, "description").blocked) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    lock.current = true;
    setInFlight(true);
    setWaiting(null);
    setState("queued");
    const previousKey = key.current || savedBook.current;
    let activeRunKey = previousKey || null;
    const timer = setTimeout(
      () => setState((s) => (s === "queued" ? "slow" : s)),
      30000,
    );
    try {
      if (previousKey && !savedBook.current && Book.generationStore) {
        const matches = await Book.filter({ id: previousKey });
        savedBook.current = matches.some(
          (book) => book.id === previousKey && book.created_by === ownerId,
        )
          ? previousKey
          : null;
      }
      if (ownerRef.current !== ownerId) throw new Error("account_changed");
      const isNewBook = !savedBook.current;
      let counted = false;
      const countNewBook = () => {
        if (!user || !isNewBook || counted) return;
        counted = true;
        recordBookCreation(user);
      };
      if (user && isNewBook) {
        const rateCheck = canCreateBook(user);
        if (!rateCheck.allowed) {
          const bookT = getBookTranslation(language);
          throw new QuotaError({
            code: "parental_daily_limit",
            message_he: bookT("book.rateLimit", { limit: rateCheck.limit }),
            canUpgrade: false,
          });
        }
      }
      key.current ||= newBookKey();
      activeRunKey = key.current;
      if (!writeDraft(key.current)) throw new Error("draft_unavailable");
      if (!savedBook.current || !Book.generationStore) {
        const reservation = await reserveBookSlot(key.current);
        if (Book.generationStore && reservation?.skipped)
          throw new Error("reservation_missing");
      }
      if (ownerRef.current !== ownerId) throw new Error("account_changed");
      const characters = [hero];
      const persistedCharacters = characters.map((c) => ({
        id: c.id,
        name: c.name,
        appearance: c.appearance || "",
        description: c.description || "",
        traits: c.traits || c.personality || "",
        ...(["boy", "girl"].includes(c.gender) && { gender: c.gender }),
      }));
      const bookData = {
        title: topic,
        description: topic,
        moral: "",
        art_style: style,
        length,
        genre: "adventure",
        age_range: user?.preferred_age_range || "5-7",
        language: language === "hebrew" || language === "yiddish" ? language : "english",
        child_name: hero.name,
        child_age: hero.age || 5,
        child_gender: ["boy", "girl"].includes(hero?.gender) ? hero.gender : "neutral",
        tone: "exciting",
        interests: "",
        family_members: "",
        status: "draft",
        cover_image: "",
        print_size: printSize,
        selectedCharacters: persistedCharacters,
        ...initialEditionFields(printEdition),
      };
      const recipe = buildRecipe({
        bookData,
        characters,
        scenes: [],
        topic,
        useRhyming: false,
        rhymeSettings: { pattern: "aabb", meter: "free", complexity: "simple" },
        storyBible: null,
        pageCount: pageCountFor(length),
        defaultAgeRange: user?.preferred_age_range || "5-10",
      });
      const result = await generateBookIncremental({
        entities: { Book, Page },
        ai: { InvokeLLM, GenerateImage },
        recipe,
        newBookId: key.current,
        bookId: savedBook.current,
        onEvent: (event) => {
          if (ownerRef.current !== ownerId) return;
          setWaiting((previous) => waitingUpdate(event, previous));
          if (
            (event.type === "book-created" || event.type === "resumed") &&
            event.bookId
          ) {
            savedBook.current = event.bookId;
            setBookId(event.bookId);
            // Counted when the book is saved: a refresh later continues it and must not skip the count.
            countNewBook();
          }
        },
      });
      if (ownerRef.current !== ownerId) return;
      if (result.bookId) {
        savedBook.current = result.bookId;
        setBookId(result.bookId);
      }
      if (result.status === "failed" || !result.bookId)
        throw new Error("Story not readable");
      countNewBook();
      if (result.status === "complete") {
        key.current = null;
        savedBook.current = null;
        writeDraft(null);
      }
      setState(result.status === "partial" ? "partial" : "success");
    } catch (err) {
      if (ownerRef.current !== ownerId) return;
      if (err instanceof QuotaError) {
        setQuotaError(err);
        setState("limited");
      } else {
        if (err?.bookId) {
          savedBook.current = err.bookId;
          setBookId(err.bookId);
        }
        setState(navigator.onLine ? "failed" : "disconnected");
      }
    } finally {
      clearTimeout(timer);
      if (activeRunKey) clearActiveBookKey(activeRunKey);
      lock.current = false;
      setInFlight(false);
    }
  };
  return {
    inFlight,
    step,
    setStep,
    hero,
    setHero,
    topic,
    setTopic,
    length,
    setLength,
    style,
    setStyle,
    printEdition,
    setPrintEdition,
    printSize,
    setPrintSize,
    state,
    waiting,
    bookId,
    start,
    invalid,
    quotaError,
  };
}

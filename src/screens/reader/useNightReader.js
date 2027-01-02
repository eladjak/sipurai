import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Book } from '@/entities/Book';
import { Page } from '@/entities/Page';
import { readablePages, viewState } from '@/lib/bookProgress';
import { isRunLive } from '@/lib/generationLock';

export function useNightReader(id) {
  const [book, setBook] = useState(null), [rows, setRows] = useState([]);
  const [loadedId, setLoadedId] = useState(null);
  const [loading, setLoading] = useState(true), [failed, setFailed] = useState(false);
  const [index, setIndex] = useState(0);
  const pendingBookmarkRef = useRef(null);

  const setPageIndex = useCallback((next) => {
    pendingBookmarkRef.current = null;
    setIndex(next);
  }, []);

  useEffect(() => {
    let active = true, timer;
    let wasLive = isRunLive(id);
    let started = 0, applied = 0;
    let savedBookmark = null;
    try {
      const raw = localStorage.getItem(`book_${id}_page`);
      if (raw !== null && /^\d+$/.test(raw)) savedBookmark = Number(raw);
    } catch { /* storage unavailable */ }
    pendingBookmarkRef.current = savedBookmark;
    setBook(null); setRows([]); setLoadedId(null); setIndex(0); setLoading(true); setFailed(false);
    async function load(first) {
      const turn = ++started;
      const liveBeforeFetch = isRunLive(id);
      if (liveBeforeFetch) wasLive = true;
      try {
        const b = await Book.get(id);
        const p = await Page.filter({ book_id: id }, 'page_number');
        // A slower, older request must not overwrite a newer page list.
        if (!active || turn < applied) return;
        applied = turn;
        const list = Array.isArray(p) ? p : [];
        const readableCount = readablePages(list).length;
        setBook(b); setRows(list); setLoadedId(id); setFailed(!b);
        if (pendingBookmarkRef.current !== null) {
          if (pendingBookmarkRef.current < readableCount) {
            setIndex(pendingBookmarkRef.current);
            pendingBookmarkRef.current = null;
          } else if (!liveBeforeFetch && !isRunLive(id)) {
            setIndex(0);
            pendingBookmarkRef.current = null;
          }
        }
      } catch { if (active && first && !applied) setFailed(true); }
      finally { if (active) setLoading(false); }
    }
    load(true);
    timer = setInterval(() => {
      const live = isRunLive(id);
      if (live) {
        wasLive = true;
        load(false);
      } else if (wasLive) {
        wasLive = false;
        load(false);
      }
    }, 4000);
    return () => { active = false; clearInterval(timer); };
  }, [id]);
  const pages = useMemo(() => readablePages(rows), [rows]);
  useEffect(() => { if (pages.length && index >= pages.length) setIndex(pages.length - 1); }, [pages.length, index]);
  useEffect(() => {
    if (loadedId === id && pages.length && pendingBookmarkRef.current === null) {
      try { localStorage.setItem(`book_${id}_page`, String(index)); } catch { /* storage unavailable */ }
    }
  }, [id, loadedId, index, pages.length]);
  const state = loading ? 'loading' : failed ? 'failed' : viewState(book, rows, isRunLive(id));
  return { book, pages, index, setIndex: setPageIndex, state };
}

import { useEffect, useMemo, useState } from 'react';
import { Book } from '@/entities/Book';
import { Page } from '@/entities/Page';
import { readablePages, viewState } from '@/lib/bookProgress';
import { isRunLive } from '@/lib/generationLock';

export function useNightReader(id) {
  const [book, setBook] = useState(null), [rows, setRows] = useState([]);
  const [loadedId, setLoadedId] = useState(null);
  const [loading, setLoading] = useState(true), [failed, setFailed] = useState(false);
  const [index, setIndex] = useState(0);
  useEffect(() => {
    let active = true, timer;
    setBook(null); setRows([]); setLoadedId(null); setIndex(0); setLoading(true); setFailed(false);
    async function load(first) {
      try {
        const b = await Book.get(id);
        const p = await Page.filter({ book_id: id }, 'page_number');
        if (!active) return;
        const list = Array.isArray(p) ? p : [];
        setBook(b); setRows(list); setLoadedId(id); setFailed(!b);
        if (first) {
          let nextIndex = 0;
          try {
            const raw = localStorage.getItem(`book_${id}_page`);
            const saved = raw !== null && /^\d+$/.test(raw) ? Number(raw) : 0;
            if (Number.isInteger(saved) && saved >= 0 && saved < readablePages(list).length) nextIndex = saved;
          } catch { /* storage unavailable */ }
          setIndex(nextIndex);
        }
      } catch { if (active && first) setFailed(true); }
      finally { if (active) setLoading(false); }
    }
    load(true); timer = setInterval(() => { if (isRunLive(id)) load(false); }, 4000);
    return () => { active = false; clearInterval(timer); };
  }, [id]);
  const pages = useMemo(() => readablePages(rows), [rows]);
  useEffect(() => { if (pages.length && index >= pages.length) setIndex(pages.length - 1); }, [pages.length, index]);
  useEffect(() => {
    if (loadedId === id && pages.length) {
      try { localStorage.setItem(`book_${id}_page`, String(index)); } catch { /* storage unavailable */ }
    }
  }, [id, loadedId, index, pages.length]);
  const state = loading ? 'loading' : failed ? 'failed' : viewState(book, rows, isRunLive(id));
  return { book, pages, index, setIndex, state };
}

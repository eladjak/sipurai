import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  getBook: vi.fn(),
  filterPages: vi.fn(),
  isLive: vi.fn(() => false),
}));
vi.mock('@/entities/Book', () => ({ Book: { get: mocks.getBook } }));
vi.mock('@/entities/Page', () => ({ Page: { filter: mocks.filterPages } }));
vi.mock('@/lib/generationLock', () => ({ isRunLive: (...args) => mocks.isLive(...args) }));

import { useNightReader } from '../useNightReader';

describe('useNightReader switching books', () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.getBook.mockReset();
    mocks.filterPages.mockReset();
    mocks.isLive.mockReset().mockReturnValue(false);
  });

  it('does not overwrite book B saved reading page with book A current page when switching', async () => {
    const pagesA = [0, 1, 2, 3, 4].map((n) => ({ id: `a-${n}`, page_number: n, text_content: `A page ${n}` }));
    const pagesB = [0, 1, 2, 3, 4].map((n) => ({ id: `b-${n}`, page_number: n, text_content: `B page ${n}` }));
    localStorage.setItem('book_book-b_page', '1');

    mocks.getBook.mockImplementation(async (id) => ({ id, title: id, status: 'complete' }));
    mocks.filterPages.mockImplementation(async ({ book_id }) => (book_id === 'book-a' ? pagesA : pagesB));

    const { result, rerender } = renderHook(({ id }) => useNightReader(id), {
      initialProps: { id: 'book-a' },
    });

    await waitFor(() => expect(result.current.pages).toHaveLength(5));
    act(() => result.current.setIndex(4));
    await waitFor(() => expect(result.current.index).toBe(4));

    rerender({ id: 'book-b' });
    await waitFor(() => expect(result.current.book?.id).toBe('book-b'));

    expect(localStorage.getItem('book_book-b_page')).toBe('1');
    expect(result.current.index).toBe(1);
  });
  it("preserves a bookmarked page absent on first fetch and restores it once polling delivers it", async () => {
    vi.useFakeTimers();
    try {
      localStorage.setItem("book_book-live_page", "3");
      mocks.isLive.mockReturnValue(true);
      const initialPages = [0, 1].map((n) => ({ id: `p-${n}`, page_number: n, text_content: `Page ${n}` }));
      const fullPages = [0, 1, 2, 3].map((n) => ({ id: `p-${n}`, page_number: n, text_content: `Page ${n}` }));
      let callCount = 0;
      mocks.getBook.mockResolvedValue({ id: "book-live", title: "Live", status: "generating" });
      mocks.filterPages.mockImplementation(async () => {
        callCount += 1;
        return callCount === 1 ? initialPages : fullPages;
      });

      const { result } = renderHook(() => useNightReader("book-live"));
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(result.current.pages).toHaveLength(2);
      expect(localStorage.getItem("book_book-live_page")).toBe("3");

      await act(async () => {
        await vi.advanceTimersByTimeAsync(4000);
      });

      expect(result.current.pages).toHaveLength(4);
      expect(result.current.index).toBe(3);
      expect(localStorage.getItem("book_book-live_page")).toBe("3");
    } finally {
      vi.useRealTimers();
    }
  });

  it("ignores a slower, older page list that arrives after the final one", async () => {
    vi.useFakeTimers();
    try {
      localStorage.setItem("book_book-slow_page", "3");
      const make = (k) => Array.from({ length: k }, (_, n) => ({ id: `p-${n}`, page_number: n, text_content: `Page ${n}` }));
      mocks.isLive.mockReturnValue(true);
      mocks.getBook.mockResolvedValue({ id: "book-slow", title: "Slow", status: "generating" });
      let releaseOld;
      let call = 0;
      mocks.filterPages.mockImplementation(() => {
        call += 1;
        return call === 1 ? new Promise((r) => { releaseOld = () => r(make(2)); }) : Promise.resolve(make(4));
      });
      const { result } = renderHook(() => useNightReader("book-slow"));
      await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
      expect(result.current.index).toBe(3);
      await act(async () => { releaseOld(); await vi.advanceTimersByTimeAsync(0); });
      expect(result.current.pages).toHaveLength(4);
      expect(result.current.index).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("performs one final load and restores the bookmarked page when generation finishes between two polls", async () => {
    vi.useFakeTimers();
    try {
      localStorage.setItem("book_book-finishing_page", "3");
      mocks.isLive.mockReturnValue(true);
      const initialPages = [0, 1].map((n) => ({ id: `p-${n}`, page_number: n, text_content: `Page ${n}` }));
      const fullPages = [0, 1, 2, 3].map((n) => ({ id: `p-${n}`, page_number: n, text_content: `Page ${n}` }));
      let callCount = 0;
      mocks.getBook.mockImplementation(async () => ({
        id: "book-finishing",
        title: "Finishing",
        status: callCount <= 1 ? "generating" : "complete",
      }));
      mocks.filterPages.mockImplementation(async () => {
        callCount += 1;
        return callCount === 1 ? initialPages : fullPages;
      });

      const { result } = renderHook(() => useNightReader("book-finishing"));
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(result.current.pages).toHaveLength(2);
      expect(result.current.index).toBe(0);

      // Generation finishes between poll 1 and poll 2
      mocks.isLive.mockReturnValue(false);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(4000);
      });

      expect(result.current.pages).toHaveLength(4);
      expect(result.current.index).toBe(3);
      expect(mocks.filterPages).toHaveBeenCalledTimes(2);

      // Subsequent ticks do not keep polling once finished
      await act(async () => {
        await vi.advanceTimersByTimeAsync(8000);
      });
      expect(mocks.filterPages).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

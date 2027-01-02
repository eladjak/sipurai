import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  getBook: vi.fn(),
  filterPages: vi.fn(),
}));
vi.mock('@/entities/Book', () => ({ Book: { get: mocks.getBook } }));
vi.mock('@/entities/Page', () => ({ Page: { filter: mocks.filterPages } }));
vi.mock('@/lib/generationLock', () => ({ isRunLive: () => false }));

import { useNightReader } from '../useNightReader';

describe('useNightReader switching books', () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.getBook.mockReset();
    mocks.filterPages.mockReset();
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
});

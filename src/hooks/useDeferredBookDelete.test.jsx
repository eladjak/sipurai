import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ToastProvider } from '@/components/ui/toast';
import { BOOK_DELETE_UNDO_MS, useDeferredBookDelete } from './useDeferredBookDelete';

const strings = {
  'common.close': 'סגור',
  'bookControls.delUndoTitle': 'הספר נמחק',
  'bookControls.undo': 'ביטול',
  'bookControls.delKeptOnLeave': 'יצאתם לפני שהמחיקה הסתיימה, אז הספר נשאר במדף.',
  'bookControls.delFilesLeft': 'הספר נמחק, אבל חלק מקבצי הציורים שלו עדיין לא נמחקו.',
  'bookControls.delFailedRestored': 'לא הצלחנו למחוק את הספר, אז החזרנו אותו למדף. אפשר לנסות שוב.',
  'bookControls.delOpenOrderRestored': 'יש הזמנת הדפסה פתוחה לספר הזה, אז החזרנו אותו למדף.',
  'bookControls.offlineRestored': 'אין חיבור לאינטרנט, אז החזרנו את הספר למדף.',
};

vi.mock('@/components/i18n/i18nProvider', () => ({
  useI18n: () => ({ t: (k) => strings[k] ?? k, isRTL: true }),
}));

const initialBooks = [
  { id: 'b1', title: 'דוב והירח' },
  { id: 'b2', title: 'שועל ביער' },
  { id: 'b3', title: 'צב על הגבעה' },
];

function ShelfHarness({ books = initialBooks, deleteFn, onCommitted, onFailed }) {
  const { scheduleDelete, isHidden } = useDeferredBookDelete({ deleteFn, onCommitted, onFailed });
  const visible = books.filter((b) => !isHidden(b.id));
  return (
    <ul aria-label="books">
      {visible.map((book) => (
        <li key={book.id}>
          <span>{book.title}</span>
          <button type="button" onClick={() => scheduleDelete(book)}>
            מחק {book.title}
          </button>
        </li>
      ))}
    </ul>
  );
}

function renderHarness(props) {
  return render(
    <ToastProvider>
      <ShelfHarness {...props} />
    </ToastProvider>
  );
}

const visibleTitles = () =>
  screen.queryAllByRole('listitem').map((item) => item.querySelector('span')?.textContent);

describe('useDeferredBookDelete', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('undo restores the book to its exact place and sends no delete', async () => {
    const deleteFn = vi.fn().mockResolvedValue({ ok: true });
    renderHarness({ deleteFn });

    fireEvent.click(screen.getByRole('button', { name: 'מחק שועל ביער' }));
    expect(visibleTitles()).toEqual(['דוב והירח', 'צב על הגבעה']);

    const status = screen.getByRole('status');
    expect(status.textContent).toContain('הספר נמחק');
    const undoBtn = screen.getByRole('button', { name: 'ביטול' });
    expect(undoBtn.className).toContain('min-h-11');

    fireEvent.click(undoBtn);
    expect(visibleTitles()).toEqual(['דוב והירח', 'שועל ביער', 'צב על הגבעה']);

    await act(async () => {
      vi.advanceTimersByTime(BOOK_DELETE_UNDO_MS + 2000);
    });
    expect(deleteFn).not.toHaveBeenCalled();
  });

  it('no undo sends exactly one delete after 8 seconds', async () => {
    const deleteFn = vi.fn().mockResolvedValue({ ok: true });
    const onCommitted = vi.fn();
    renderHarness({ deleteFn, onCommitted });

    fireEvent.click(screen.getByRole('button', { name: 'מחק דוב והירח' }));
    expect(visibleTitles()).toEqual(['שועל ביער', 'צב על הגבעה']);

    await act(async () => {
      vi.advanceTimersByTime(BOOK_DELETE_UNDO_MS - 1);
    });
    expect(deleteFn).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    expect(deleteFn).toHaveBeenCalledTimes(1);
    expect(deleteFn).toHaveBeenCalledWith('b1');
    expect(onCommitted).toHaveBeenCalledWith('b1', { ok: true });
  });

  it('leaving the page before 8 seconds cancels pending delete and sends none', async () => {
    const deleteFn = vi.fn().mockResolvedValue({ ok: true });
    const view = renderHarness({ deleteFn });

    fireEvent.click(screen.getByRole('button', { name: 'מחק דוב והירח' }));
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    view.unmount();

    await act(async () => {
      vi.advanceTimersByTime(BOOK_DELETE_UNDO_MS + 2000);
    });
    expect(deleteFn).not.toHaveBeenCalled();
  });

  it('a page that stays after a refused "leave?" shows the book again and says it was kept', async () => {
    const deleteFn = vi.fn().mockResolvedValue({ ok: true });
    renderHarness({ deleteFn });

    fireEvent.click(screen.getByRole('button', { name: 'מחק דוב והירח' }));
    expect(visibleTitles()).toEqual(['שועל ביער', 'צב על הגבעה']);
    act(() => {
      window.dispatchEvent(new Event('beforeunload'));
    });

    expect(visibleTitles()).toEqual(['דוב והירח', 'שועל ביער', 'צב על הגבעה']);
    expect(screen.getByText(/הספר נשאר במדף/)).toBeTruthy();
    await act(async () => {
      vi.advanceTimersByTime(BOOK_DELETE_UNDO_MS + 2000);
    });
    expect(deleteFn).not.toHaveBeenCalled();
  });

  it('server refusal restores the book to its place and shows a plain error', async () => {
    const deleteFn = vi.fn().mockRejectedValue(Object.assign(new Error('open'), { code: 'open_order' }));
    const onFailed = vi.fn();
    renderHarness({ deleteFn, onFailed });

    fireEvent.click(screen.getByRole('button', { name: 'מחק שועל ביער' }));
    expect(visibleTitles()).toEqual(['דוב והירח', 'צב על הגבעה']);
    screen.getByRole('button', { name: 'ביטול' });
    act(() => document.activeElement?.blur());
    await act(async () => {
      vi.advanceTimersByTime(400);
    });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'ביטול' }));

    await act(async () => {
      vi.advanceTimersByTime(BOOK_DELETE_UNDO_MS);
    });

    expect(deleteFn).toHaveBeenCalledWith('b2');
    expect(onFailed).toHaveBeenCalledOnce();
    expect(visibleTitles()).toEqual(['דוב והירח', 'שועל ביער', 'צב על הגבעה']);
    expect(screen.getByRole('alert').textContent).toContain('הזמנת הדפסה פתוחה');
  });

  it('a book that is already gone stays gone, any other 404 brings it back', async () => {
    const deleteFn = vi.fn()
      .mockRejectedValueOnce(Object.assign(new Error('gone'), { status: 404, code: 'not_found' }))
      .mockRejectedValueOnce(Object.assign(new Error('no route'), { status: 404, code: '' }));
    renderHarness({ deleteFn });
    fireEvent.click(screen.getByRole('button', { name: 'מחק דוב והירח' }));
    fireEvent.click(screen.getByRole('button', { name: 'מחק שועל ביער' }));
    await act(async () => {
      vi.advanceTimersByTime(BOOK_DELETE_UNDO_MS);
    });
    expect(visibleTitles()).toEqual(['שועל ביער', 'צב על הגבעה']);
  });

  it('two books deleted one after the other each have their own independent undo', async () => {
    const deleteFn = vi.fn().mockResolvedValue({ ok: true });
    renderHarness({ deleteFn });

    fireEvent.click(screen.getByRole('button', { name: 'מחק דוב והירח' }));
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    fireEvent.click(screen.getByRole('button', { name: 'מחק שועל ביער' }));

    expect(visibleTitles()).toEqual(['צב על הגבעה']);
    const undoButtons = screen.getAllByRole('button', { name: 'ביטול' });
    expect(undoButtons).toHaveLength(2);

    // Undo only the first book (דוב והירח)
    fireEvent.click(undoButtons[0]);
    expect(visibleTitles()).toEqual(['דוב והירח', 'צב על הגבעה']);

    // Advance past both timers: only b2 is sent to the server
    await act(async () => {
      vi.advanceTimersByTime(BOOK_DELETE_UNDO_MS + 1000);
    });
    expect(deleteFn).toHaveBeenCalledTimes(1);
    expect(deleteFn).toHaveBeenCalledWith('b2');
    expect(visibleTitles()).toEqual(['דוב והירח', 'צב על הגבעה']);
  });
});

export const BOOK_DELETE_UNDO_MS = 8000;

/**
 * @param {{ delayMs?: number, setTimer?: (fn: () => void, ms: number) => any, clearTimer?: (id: any) => void, deleteFn: (id: any) => Promise<any>, [key: string]: any }} options
 * Pure controller for deferred book deletion with per-book undo timers.
 * Keeps no React dependency so it can be unit-tested directly as well as via React hooks.
 */
export function createDeferredDeleteController({
  delayMs = BOOK_DELETE_UNDO_MS,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
  deleteFn,
  onShowUndoToast,
  onDismissToast,
  onShowFilesLeftToast,
  onShowErrorToast,
  onKeptOnLeave,
  onFailed,
  onCommitted,
  onStateChange,
}) {
  const pendingIds = new Set();
  const committedIds = new Set();
  const entries = new Map();
  let disposed = false;

  const notify = () => {
    onStateChange?.({
      pendingIds: new Set(pendingIds),
      committedIds: new Set(committedIds),
    });
  };

  const undo = (bookId) => {
    const entry = entries.get(bookId);
    if (!entry) return false;
    clearTimer(entry.timerId);
    entries.delete(bookId);
    if (entry.toastId != null) onDismissToast?.(entry.toastId);
    pendingIds.delete(bookId);
    notify();
    return true;
  };

  const schedule = (book) => {
    const bookId = book?.id;
    if (!bookId || disposed || entries.has(bookId)) return false;

    pendingIds.add(bookId);
    notify();

    const toastId = onShowUndoToast?.(book, () => undo(bookId));

    const timerId = setTimer(async () => {
      const entry = entries.get(bookId);
      if (!entry || disposed) return;
      entries.delete(bookId);
      if (entry.toastId != null) onDismissToast?.(entry.toastId);

      try {
        const result = await deleteFn(bookId).catch((err) => {
          // 404: the book is already gone (an earlier answer was lost), which is what was asked for.
          if (err?.status === 404 && err.code === 'not_found') return null;
          throw err;
        });
        if (disposed) return;
        committedIds.add(bookId);
        pendingIds.delete(bookId);
        notify();
        if (result?.warning === 'files_left') {
          onShowFilesLeftToast?.(book, result);
        }
        onCommitted?.(bookId, result);
      } catch (err) {
        if (disposed) return;
        pendingIds.delete(bookId);
        notify();
        onShowErrorToast?.(book, err);
        // The answer may have been lost after the server already deleted: load the true list.
        onFailed?.(bookId, err);
      }
    }, delayMs);

    entries.set(bookId, { timerId, toastId, book });
    return true;
  };

  const cancelAll = () => {
    for (const entry of entries.values()) {
      clearTimer(entry.timerId);
      if (entry.toastId != null) onDismissToast?.(entry.toastId);
    }
    if (!entries.size) return;
    // Nothing was deleted, so the books are shown again: the page may stay (a refused "leave?") or come back (back button).
    for (const bookId of entries.keys()) pendingIds.delete(bookId);
    entries.clear();
    onKeptOnLeave?.();
    if (!disposed) notify();
  };

  const activate = () => {
    disposed = false;
  };

  const dispose = () => {
    disposed = true;
    cancelAll();
  };

  const isHidden = (bookId) => pendingIds.has(bookId) || committedIds.has(bookId);

  return { schedule, undo, cancelAll, activate, dispose, isHidden };
}

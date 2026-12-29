export const BOOK_DELETE_UNDO_MS = 8000;

/**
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
        const result = await deleteFn(bookId);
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
    entries.clear();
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

import { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '@/components/i18n/i18nProvider';
import { useDsToast } from '@/components/ds/Toast';
import { deleteBook } from '@/lib/ownerApi';
import { BOOK_DELETE_UNDO_MS, createDeferredDeleteController } from './deferredDeleteController';

export { BOOK_DELETE_UNDO_MS };

/**
 * Defers book deletion for BOOK_DELETE_UNDO_MS (8 s) with a per-book undo toast.
 * Leaving or closing the page before the timer fires cancels all pending deletions
 * so no book is ever lost silently, and a plain message says the book was kept.
 * Server refusal restores the book to its place.
 * @param {{ deleteFn?: (bookId: any) => Promise<any>, onCommitted?: (bookId: any, result: any) => void, onFailed?: (bookId: any, error: any) => void }} [options]
 */
export function useDeferredBookDelete({ deleteFn = deleteBook, onCommitted, onFailed } = {}) {
  const { t } = useI18n();
  const { toast, dismiss } = useDsToast();
  const [hiddenState, setHiddenState] = useState(() => ({
    pendingIds: new Set(),
    committedIds: new Set(),
  }));

  const refs = useRef({ deleteFn, onCommitted, onFailed, toast, dismiss, t });
  refs.current = { deleteFn, onCommitted, onFailed, toast, dismiss, t };

  const controllerRef = useRef(null);
  if (!controllerRef.current) {
    controllerRef.current = createDeferredDeleteController({
      delayMs: BOOK_DELETE_UNDO_MS,
      setTimer: (fn, ms) => window.setTimeout(fn, ms),
      clearTimer: (id) => window.clearTimeout(id),
      deleteFn: (bookId) => refs.current.deleteFn(bookId),
      onShowUndoToast: (book, onUndo) =>
        refs.current.toast({
          title: refs.current.t('bookControls.delUndoTitle'),
          description: book.title || undefined,
          duration: BOOK_DELETE_UNDO_MS,
          undo: {
            label: refs.current.t('bookControls.undo'),
            onClick: onUndo,
            focusWhenLost: true,
          },
        }),
      onDismissToast: (id) => refs.current.dismiss(id),
      onShowFilesLeftToast: () =>
        refs.current.toast({ description: refs.current.t('bookControls.delFilesLeft') }),
      onShowErrorToast: (_book, err) => {
        const code = err?.code;
        const tr = refs.current.t;
        const message =
          code === 'open_order'
            ? tr('bookControls.delOpenOrderRestored')
            : code === 'network'
              ? tr('bookControls.offlineRestored')
              : tr('bookControls.delFailedRestored');
        refs.current.toast({ variant: 'destructive', description: message });
      },
      onKeptOnLeave: () =>
        refs.current.toast({ description: refs.current.t('bookControls.delKeptOnLeave') }),
      onFailed: (bookId, err) => refs.current.onFailed?.(bookId, err),
      onCommitted: (bookId, result) => refs.current.onCommitted?.(bookId, result),
      onStateChange: (next) => setHiddenState(next),
    });
  }

  useEffect(() => {
    const controller = controllerRef.current;
    controller.activate();
    const handleLeave = () => controller.cancelAll();
    window.addEventListener('beforeunload', handleLeave);
    window.addEventListener('pagehide', handleLeave);
    return () => {
      window.removeEventListener('beforeunload', handleLeave);
      window.removeEventListener('pagehide', handleLeave);
      controller.dispose();
    };
  }, []);

  const scheduleDelete = useCallback((book) => controllerRef.current.schedule(book), []);
  const undoDelete = useCallback((bookId) => controllerRef.current.undo(bookId), []);
  const isHidden = useCallback(
    (bookId) => hiddenState.pendingIds.has(bookId) || hiddenState.committedIds.has(bookId),
    [hiddenState]
  );

  return { scheduleDelete, undoDelete, isHidden, pendingIds: hiddenState.pendingIds };
}

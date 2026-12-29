import React, { useRef, useState } from 'react';
import { Trash2, EyeOff, Loader2, AlertTriangle } from 'lucide-react';
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useI18n } from '@/components/i18n/i18nProvider';
import { useToast } from '@/components/ui/use-toast';
import { deleteBook, unshareBook } from '@/lib/ownerApi';

/**
 * Two parent controls for a book they own. Each opens a confirmation that names the book, shows a busy state,
 * and shows an error next to the button with what to do. Success calls onChanged(kind) so the screen can refresh.
 * `onAction` exists so the dialogs can be tested and photographed without a server; the app uses the defaults.
 */
const KINDS = {
  unshare: { Icon: EyeOff, action: unshareBook, tone: 'amber' },
  delete: { Icon: Trash2, action: deleteBook, tone: 'red' },
};

/**
 * @param {object} p
 * @param {string} p.kind
 * @param {any} p.book
 * @param {(kind?: string) => void} [p.onChanged]
 * @param {(book: any) => void} [p.onDeleteBook]
 * @param {(id: any) => Promise<any>} [p.onAction]
 * @param {boolean} [p.initialOpen]
 * @param {string} [p.initialError]
 */
function useConfirm({ kind, book, onChanged, onAction, onDeleteBook, initialOpen = false, initialError = '' }) {
  const { t } = useI18n();
  const { toast } = useToast();
  const [open, setOpen] = useState(initialOpen);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);
  const confirmed = useRef(false);
  const run = onAction || KINDS[kind].action;
  const confirm = async (e) => {
    e?.preventDefault(); // keep the dialog open until the server answers
    if (busy) return;
    if (kind === 'delete' && onDeleteBook) {
      confirmed.current = true;
      setOpen(false);
      setBusy(false);
      onDeleteBook(book);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await run(book.id);
      confirmed.current = true;
      setOpen(false);
      setBusy(false);
      // The book is gone, but the server could not remove some drawing files yet: say so plainly.
      const filesLeft = kind === 'delete' && result?.warning === 'files_left';
      toast({ description: filesLeft ? t('bookControls.delFilesLeft') : kind === 'delete' ? t('bookControls.delDone') : t('bookControls.stopShareDone') });
      onChanged?.(kind);
    } catch (err) {
      const code = err?.code;
      setError(code === 'open_order' ? t('bookControls.delOpenOrder')
        : code === 'network' ? t('bookControls.offline')
        : kind === 'delete' ? t('bookControls.delFailed') : t('bookControls.stopShareFailed'));
      setBusy(false);
    }
  };
  const onOpenChange = (v) => { if (!busy) { setOpen(v); if (!v) setError(''); } };
  return { open, setOpen, onOpenChange, busy, error, confirm, confirmed };
}

/**
 * @param {object} p
 * @param {string} p.kind
 * @param {any} p.book
 * @param {(kind?: string) => void} [p.onChanged]
 * @param {(book: any) => void} [p.onDeleteBook]
 * @param {(id: any) => Promise<any>} [p.onAction]
 * @param {string} [p.className]
 * @param {boolean} [p.initialOpen]
 * @param {string} [p.initialError]
 * @param {boolean} [p.compact]
 * @param {React.RefObject<HTMLElement>} [p.successFocus]
 */
export function BookControlButton({ kind, book, onChanged, onAction, onDeleteBook, className = '', initialOpen, initialError, compact = false, successFocus }) {
  const { t, isRTL } = useI18n();
  const { Icon, tone } = KINDS[kind];
  const s = useConfirm({ kind, book, onChanged, onAction, onDeleteBook, initialOpen, initialError });
  const trigger = useRef(null);
  const title = book?.title || t('bookControls.untitled');
  const isDelete = kind === 'delete';
  const label = (isDelete ? t('bookControls.del') : t('bookControls.stopShare'));
  const palette = tone === 'red'
    ? (compact
      ? 'border border-[#d9c6a7] dark:border-white/15 bg-transparent font-medium text-red-700 dark:text-red-400 hover:bg-red-50/60 dark:hover:bg-red-950/30 focus-visible:ring-red-500'
      : 'border border-[#d9c6a7] dark:border-white/15 bg-transparent font-semibold text-red-700 dark:text-red-400 hover:bg-red-50/60 dark:hover:bg-red-950/30 focus-visible:ring-red-500')
    : 'border border-[#d9c6a7] dark:border-white/15 bg-[#fffbf0] dark:bg-[#151a39]/60 font-semibold text-[#784b0f] dark:text-[#e7b249] hover:bg-[#fff7e6] dark:hover:bg-white/5 focus-visible:ring-[#d99b26]';
  return (
    <>
      <button
        type="button"
        ref={trigger}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); s.setOpen(true); }}
        className={`inline-flex ${compact ? 'min-h-11 justify-center gap-2 text-sm' : 'min-h-12 gap-3 text-[15px]'} w-full items-center rounded-xl px-4 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 active:scale-[0.98] ${palette} ${className}`}
      >
        <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
        <span className="min-w-0">
          <span className="block">{label}</span>
          {!compact && !isDelete && <span className="block text-sm font-normal text-gray-600">{t('bookControls.stopShareHint')}</span>}
        </span>
      </button>
      <AlertDialog open={s.open} onOpenChange={s.onOpenChange}>
        <AlertDialogContent
          dir={isRTL ? 'rtl' : 'ltr'}
          className="max-h-[92dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-3xl motion-reduce:animate-none"
          onCloseAutoFocus={(event) => {
            const target = s.confirmed.current && successFocus?.current ? successFocus.current : trigger.current;
            s.confirmed.current = false;
            if (target?.isConnected) {
              event.preventDefault();
              target.focus();
            }
          }}
        >
          <AlertDialogHeader className={isRTL ? 'sm:text-right' : ''}>
            <AlertDialogTitle className={`flex items-start gap-2 break-words ${isDelete ? 'text-red-700' : 'text-amber-800'}`}>
              <AlertTriangle className="mt-1 h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="min-w-0">{isDelete ? t('bookControls.delTitle', { title }) : t('bookControls.stopShareTitle', { title })}</span>
            </AlertDialogTitle>
            <AlertDialogDescription className="text-start text-[15px] leading-relaxed text-gray-700">
              {(isDelete ? t('bookControls.delBody') : t('bookControls.stopShareBody'))}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div role="alert" aria-live="assertive">
            {s.error && (
              <p className="flex items-start gap-2 rounded-xl bg-red-50 px-3 py-2.5 text-sm font-medium text-red-700">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                {s.error}
              </p>
            )}
          </div>
          <AlertDialogFooter className="gap-2 sm:gap-2">
            <AlertDialogCancel disabled={s.busy} className="mt-0 h-12 rounded-xl">{t('bookControls.cancel')}</AlertDialogCancel>
            <button
              type="button"
              onClick={s.confirm}
              disabled={s.busy}
              aria-busy={s.busy}
              className={`inline-flex h-12 items-center justify-center gap-2 rounded-xl px-5 text-[15px] font-bold text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${isDelete ? 'bg-red-600 hover:bg-red-700 focus-visible:ring-red-500' : 'bg-amber-600 hover:bg-amber-700 focus-visible:ring-amber-500'}`}
            >
              {s.busy
                ? (<><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />{(isDelete ? t('bookControls.delBusy') : t('bookControls.stopShareBusy'))}</>)
                : (isDelete ? t('bookControls.delConfirm') : t('bookControls.stopShareConfirm'))}
            </button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** Both controls for one owned book. "Stop sharing" appears only while the book is shared. */
/**
 * @param {object} p
 * @param {any} p.book
 * @param {(kind?: string) => void} [p.onChanged]
 * @param {(book: any) => void} [p.onDeleteBook]
 * @param {string} [p.className]
 * @param {boolean} [p.compact]
 */
export default function BookControls({ book, onChanged, onDeleteBook, className = '', compact = false }) {
  if (!book?.id) return null;
  return (
    <div className={`grid gap-2 ${className}`}>
      {book.is_public && <BookControlButton kind="unshare" book={book} onChanged={onChanged} compact={compact} />}
      <BookControlButton kind="delete" book={book} onChanged={onChanged} onDeleteBook={onDeleteBook} compact={compact} />
    </div>
  );
}

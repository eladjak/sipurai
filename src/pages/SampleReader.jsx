import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useI18n } from '@/components/i18n/i18nProvider';
import { Wordmark } from '@/components/brand/Wordmark';
import { isNewShell, isStoryCrossing } from '@/lib/flags';
import books from '@/data/demoBooks';
import './sample-reader.css';
import './story-crossing.css';
import { Moon, Sparkles, Undo2 } from 'lucide-react';

const button = 'inline-flex min-h-12 items-center justify-center rounded-full px-5 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500';
const leadNames = {
  'demo-dragons-garden': { he: 'לילי', en: 'Lily' },
  'demo-space-adventure': { he: 'יעל', en: 'Yael' },
  'demo-brave-fox': { he: 'ערן', en: 'Eran' },
};

// Only the bundled, deliberately public catalogue is read here. No user data.
export default function SampleReader() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const { language, isRTL, t } = useI18n();
  const english = language === 'english' || language === 'en';
  const book = books.find(item => item.id === id);
  const [direction, setDirection] = useState('forward');
  const [brokenImage, setBrokenImage] = useState(false);
  const [enteredName, setEnteredName] = useState(null);
  const nameInput = useRef(null);
  const forwardRef = useRef(null);
  const previousRef = useRef(null);
  const restoreForwardFocus = useRef(false);
  const touchStart = useRef(null);
  const bindForward = useCallback((control) => {
    if (!control && forwardRef.current === document.activeElement) {
      restoreForwardFocus.current = true;
    }
    forwardRef.current = control;
  }, []);
  const raw = Number(params.get('page') || 0);
  const page = Number.isInteger(raw) ? Math.max(0, Math.min(book?.pages.length || 0, raw)) : 0;
  const [path, setPath] = useState('fork');
  const crossing = isStoryCrossing() &&
    page === 0 && isRTL && !english && !brokenImage && book?.crossing;
  const scene = crossing?.[path];
  const choiceRef = useRef(null);
  const lastPath = useRef('lake');
  const restoreChoice = useRef(false);

  function choose(next) {
    if (next !== 'fork') lastPath.current = next;
    restoreChoice.current = true;
    setPath(next);
  }

  useEffect(() => {
    if (restoreChoice.current) choiceRef.current?.focus({ preventScroll: true });
    restoreChoice.current = false;
  }, [path]);

  const text = book?.pages[page - 1];
  const name = enteredName?.bookId === id ? enteredName.value : '';
  const lead = leadNames[id]?.[english ? 'en' : 'he'];
  const replacement = name.trim();
  const personalize = (phrase) => replacement && lead ? phrase?.replaceAll(lead, () => replacement) : phrase;
  const title = personalize(english ? book?.title.en : book?.title.he);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    setBrokenImage(false);
    setPath('fork');
    if (restoreForwardFocus.current) {
      forwardRef.current?.focus();
      restoreForwardFocus.current = false;
    }
  }, [id, page]);

  function go(next) {
    restoreForwardFocus.current = document.activeElement === forwardRef.current ||
      (next === 0 && document.activeElement === previousRef.current);
    setDirection(next > page ? 'forward' : 'back');
    setParams(next ? { page: String(next) } : {});
  }

  function handleTouchStart(e) {
    touchStart.current = e.touches?.length === 1
      ? { x: e.touches[0].clientX, y: e.touches[0].clientY }
      : null;
  }

  function handleTouchMove(e) {
    if (e.touches?.length !== 1) touchStart.current = null;
  }

  function handleTouchEnd(e) {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start || (e.touches?.length || 0) > 0 || e.changedTouches?.length !== 1) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) < 50 || Math.abs(dx) <= Math.abs(dy)) return;
    const next = (isRTL ? dx > 0 : dx < 0) ? page + 1 : page - 1;
    if (next >= 0 && next <= book.pages.length) go(next);
  }
  useEffect(() => {
    function key(e) {
      if (e.defaultPrevented || !book || e.altKey || e.ctrlKey || e.metaKey || /INPUT|TEXTAREA|SELECT/.test(e.target?.tagName || '')) return;
      if (e.key === (isRTL ? 'ArrowLeft' : 'ArrowRight') && page < book.pages.length) {
        e.preventDefault();
        go(page + 1);
      } else if (e.key === (isRTL ? 'ArrowRight' : 'ArrowLeft') && page > 0) {
        e.preventDefault();
        go(page - 1);
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [book, page, isRTL]);

  return (
    <main dir={isRTL ? 'rtl' : 'ltr'} className="sample-reader min-h-screen overflow-x-clip bg-[#f8f1e3] text-[#202b3c]">
      <div className="sample-reader-shell mx-auto max-w-6xl px-5 pt-5 sm:px-8">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <Link to="/" className="inline-flex min-h-12 items-center"><Wordmark language={english ? 'en' : 'he'} /></Link>
          <Link to="/welcome#showcase" className="min-h-12 content-center underline underline-offset-4">{t('spxLibrary.allSamples')}</Link>
        </header>
        {!book ? (
          <section className="py-20 text-center">
            <FallbackArt />
            <h1 className="text-3xl font-bold">{t('spxLibrary.notFound')}</h1>
            <Link className={`${button} mt-6 bg-[#263c4c] text-white`} to="/welcome#showcase">{t('spxLibrary.explore')}</Link>
          </section>
        ) : (
          <>
            <div className="sample-heading">
              {page > 0 && <h1>{title}</h1>}
              <p role="status" aria-atomic="true" className={page === 0 ? 'sr-only' : 'sample-position'}>{page === 0 ? t('spxLibrary.cover') : t('spxLibrary.pagePosition', { page, total: book.pages.length })}</p>
            </div>
            <article key={`${id}-${page}`} className={`sample-page ${scene ? 'crossing' : ''} sample-page--${direction} ${page === 0 ? 'sample-page--cover' : ''}`}>
              <div
                className="sample-art"
                onTouchStart={handleTouchStart}
                onTouchMove={handleTouchMove}
                onTouchEnd={handleTouchEnd}
                onTouchCancel={() => { touchStart.current = null; }}
              >
                {scene ? (
                  <div className="crossing-forest" key={path} data-scene={path}>
                    <img src={`/demo/${id}/${path}.webp`} alt={personalize(scene.alt)}
                      width="720" height="538" onError={() => setBrokenImage(true)} />
                    <span className="crossing-lights" aria-hidden="true" />
                  </div>
                ) : brokenImage ? <FallbackArt /> : <img src={page ? text.image : book.cover_image} onError={() => setBrokenImage(true)} alt="" className="sample-art-image" />}
              </div>
              <div className="sample-copy">
                {page === 0 ? (
                  <>
                    <h1 className="sample-cover-title">{title}</h1>
                    {scene ? (
                      <div className="crossing-story">
                        <div aria-live="polite" aria-atomic="true">
                          <h2>{scene.title}</h2>
                          <p>{personalize(scene.text)}</p>
                        </div>
                        <div className="crossing-paths">
                          {path === 'fork' ? ['lake', 'dance'].map(key => {
                            const Icon = key === 'lake' ? Moon : Sparkles;
                            return <button key={key} type="button" ref={lastPath.current === key ? choiceRef : null}
                              onClick={() => choose(key)}>
                              <Icon size={19} aria-hidden="true" />{crossing[key].label}
                            </button>;
                          }) : (
                            <button type="button" ref={choiceRef} onClick={() => choose('fork')}>
                              <Undo2 size={19} aria-hidden="true" />{crossing.back}
                            </button>
                          )}
                        </div>
                      </div>
                    ) : <p className="sample-cover-intro">{t('spxLibrary.coverBody')}</p>}
                    <button ref={bindForward} type="button" onClick={() => go(1)} className={`${button} sample-open`}>{t('spxLibrary.open')} <span aria-hidden="true">{isRTL ? '←' : '→'}</span></button>
                    {lead && (
                      <div className="sample-personalize grid gap-2">
                        <label className="grid gap-2 font-semibold">
                          {t('spxLibrary.sampleName')}
                          <input ref={nameInput} dir="auto" className="min-h-12 min-w-0 rounded-xl border border-[#73818a] bg-[#fffaf0] px-3 focus-visible:outline-2 focus-visible:outline-amber-500"
                            autoComplete="off" maxLength={24} placeholder={t('spxLibrary.sampleNamePlaceholder')} value={name}
                            onChange={(event) => setEnteredName({ bookId: id, value: event.target.value })} />
                        </label>
                        {name && <button type="button" className="min-h-11 justify-self-start px-2 underline underline-offset-4" onClick={() => {
                          setEnteredName(null);
                          nameInput.current?.focus();
                        }}>{t('spxLibrary.sampleNameReset')}</button>}
                      </div>
                    )}
                  </>
                ) : <p className="sample-story whitespace-pre-line break-words">{personalize(english ? text.textEn : text.text)}</p>}
              </div>
            </article>
            {page > 0 && <nav aria-label={t('spxLibrary.pageNav')} className="sample-controls sticky bottom-0 z-10 mt-5 flex flex-wrap items-center justify-between gap-2 py-3">
              <button ref={previousRef} type="button" onClick={() => go(page - 1)} className={`${button} border border-[#73818a] bg-[#f8f1e3]`}>{t('spxLibrary.previous')}</button>
              {page < book.pages.length ? (
                <button ref={bindForward} type="button" onClick={() => go(page + 1)} className={`${button} bg-[#263c4c] text-white`}>{t('spxLibrary.next')}</button>
              ) : <Link ref={bindForward} to={isNewShell() ? '/new' : '/BookWizard'} className={`${button} bg-[#263c4c] text-white`}>{t('spxLibrary.create')}</Link>}
            </nav>}
          </>
        )}
      </div>
    </main>
  );
}

function FallbackArt() {
  return <img src="/icons/storybook-192.png" alt="" className="sample-fallback" />;
}

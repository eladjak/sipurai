import { useId, useRef, useState } from 'react';
import { BookOpen, Check, ChevronLeft, ChevronRight, Crop, FileDown, Layers, Maximize2, Pencil, RotateCcw, X } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { proofEditTarget, proofLeaves } from './proof-viewer-model';
import './proof-viewer.css';

const COPY = {
  he: {
    heading: 'הגהת דפוס', unsaved: 'ההגהה כוללת שינויים שעדיין לא נשמרו.',
    cover: 'הכריכה מבחוץ', opening: 'פתיחת הספר', closing: 'סוף הספר',
    front: 'כריכה קדמית', back: 'כריכה אחורית', spine: 'שדרה', insideFront: 'צד פנימי קדמי', insideBack: 'צד פנימי אחורי',
    title: 'שער', dedication: 'הקדשה', copyright: 'קרדיט וזכויות', endpaper: 'עמוד רקע', story: 'סיפור', lastPage: 'עמוד הסיום',
    'opening-art': 'איור פתיחה', 'dedication-art': 'איור מול השער', 'title-credits': 'שער וקרדיטים',
    editCreator: 'עריכת שם המחבר', editCopyright: 'עריכת זכויות',
    page: n => `עמוד ${n}`, pages: (first, second) => `עמודים \u2066${first}–${second}\u2069`,
    edit: name => `עריכה: ${name}`, editHelp: 'אפשר ללחוץ על עמוד או על צד של הכריכה כדי להגיע לעריכה.',
    pick: 'מעבר לכפולה', next: 'הבא', previous: 'הקודם', bleed: 'גלישה לחיתוך', paper: 'הדמיית גוון נייר',
    help: label => `הסבר על ${label}`,
    paperHelp: 'אפשר לראות איך האיורים נראים על הנייר שבחרתם. הגוון שמופיע כאן לא משנה את קובצי ההדפסה.',
    viewOptions: 'אפשרויות תצוגה', printFiles: 'הורדת קובצי הדפסה',
    interiorPdfHelp: 'קובץ התוכן כולל את הדפים שבפנים. להדפסה צריך גם את קובץ הכריכה.',
    coverPdfHelp: 'קובץ הכריכה כולל את החזית, השדרה והגב. להדפסה צריך גם את קובץ התוכן.',
    insidePdfHelp: 'קובץ כריכה חלופי שכולל גם את האיור בצד הפנימי. השימוש בו דורש אישור מבית הדפוס.',
    zoom: 'הגדלה', zoomTitle: 'הגדלת עמוד', zoomPick: 'בחירת עמוד להגדלה', closeZoom: 'סגירה',
    bleedHelp: 'הקו המקווקו מסמן את גבול החיתוך. השוליים שמעבר לו מיועדים לחיתוך.',
    screen: 'זו הדמיה למסך. צבע, חיתוך ומגע בודקים בעותק מודפס.',
    soft: 'ההגהה הראשית משתמשת בתבנית לכריכה רכה שמודפסת מבחוץ.',
    hard: 'כריכה קשה אינה זמינה. ההגהה מוצגת בתבנית לכריכה רכה.',
    stock: { 'white-110gsm': 'נייר לבן 110 גרם', standard: 'נייר לבן 110 גרם', 'chrome-matte-130': 'נייר כרומו מט 130 גרם', 'chrome-matte-170': 'נייר כרומו מט 170 גרם' },
    draftNikud: 'טיוטה: בדיקת הניקוד עדיין לא הושלמה.',
    blankInside: 'הצד הפנימי של הכריכה ריק בהגהה הראשית.',
    inside: 'הצגת צד פנימי מאויר',
    insideHelp: 'הצד המאויר שייך לקובץ כריכה נפרד וממתין לאישור הספק.',
    trim: 'מידה אחרי חיתוך', bleedMeasure: 'גלישה מכל צד', spineMeasure: 'שדרה', mm: 'מ״מ',
    interiorPdf: 'קובץ תוכן', coverPdf: 'קובץ כריכה', insidePdf: 'קובץ כריכה עם צד פנימי', retry: 'ניסיון נוסף', generate: 'הכנת הגהה',
    pending: 'עוד לא הוכנה הגהה. אפשר להכין אותה כדי לבדוק את הספר לפני הדפוס.',
    incomplete: 'אפשר להכין הגהת דפוס אחרי השלמת הספר והפרטים הדרושים.',
    loading: 'מכינים את קובצי ההגהה…', updating: 'מעדכנים את קובצי ההגהה…', stale: 'בינתיים מוצגת ההגהה הקודמת.',
    error: 'לא הצלחנו להכין את ההגהה. אפשר לנסות שוב.',
    imageError: 'אחד מדפי ההגהה לא נטען.',
  },
  en: {
    heading: 'Print proof', unsaved: 'This proof includes unsaved changes.',
    cover: 'Outside cover', opening: 'Opening spread', closing: 'Closing spread',
    front: 'Front cover', back: 'Back cover', spine: 'Spine', insideFront: 'Inside front cover', insideBack: 'Inside back cover',
    title: 'Title page', dedication: 'Dedication', copyright: 'Credits and copyright', endpaper: 'Patterned page', story: 'Story', lastPage: 'Final page',
    'opening-art': 'Opening illustration', 'dedication-art': 'Illustration facing the title', 'title-credits': 'Title and credits',
    editCreator: 'Edit creator name', editCopyright: 'Edit copyright',
    page: n => `Page ${n}`, pages: (first, second) => `Pages ${first}–${second}`,
    edit: name => `Edit ${name}`, editHelp: 'Select a page or cover panel to edit it.',
    pick: 'Go to spread', next: 'Next', previous: 'Previous', bleed: 'Show bleed', paper: 'Simulate paper tone',
    help: label => `About ${label}`,
    paperHelp: 'See how the artwork looks on your chosen paper. This preview leaves the print files as they are.',
    viewOptions: 'View options', printFiles: 'Download print files',
    interiorPdfHelp: 'The interior file contains the inside pages. Printing also requires the cover file.',
    coverPdfHelp: 'The cover file contains the front, spine, and back. Printing also requires the interior file.',
    insidePdfHelp: 'An alternate cover file with illustrated inner panels. Confirm with the printer before using it.',
    zoom: 'Zoom', zoomTitle: 'Enlarge a proof page', zoomPick: 'Choose a page to enlarge', closeZoom: 'Close',
    bleedHelp: 'Dashed lines mark the trim. The area outside them is cut away.',
    screen: 'Screen preview. Check color, trim, and paper feel on a printed copy.',
    soft: 'The main proof uses a softcover template printed on the outside.',
    hard: 'Hardcover is unavailable. This proof uses a softcover template.',
    stock: { 'white-110gsm': 'White paper, 110 gsm', standard: 'White paper, 110 gsm', 'chrome-matte-130': 'Matte coated paper, 130 gsm', 'chrome-matte-170': 'Matte coated paper, 170 gsm' },
    draftNikud: 'Draft: the Hebrew vowel check is still incomplete.',
    blankInside: 'The inside cover is blank in the main proof.',
    inside: 'Show illustrated inside cover',
    insideHelp: 'The illustrated inside cover uses a separate cover PDF and needs printer confirmation.',
    trim: 'Trim size', bleedMeasure: 'Bleed per edge', spineMeasure: 'Spine', mm: 'mm',
    interiorPdf: 'Interior PDF', coverPdf: 'Cover PDF', insidePdf: 'Cover PDF with illustrated inside', retry: 'Try again', generate: 'Prepare proof',
    pending: 'Prepare a proof to review the book before printing.',
    incomplete: 'Complete the book and required details to prepare a print proof.',
    loading: 'Preparing the print proof…', updating: 'Updating the print proof…', stale: 'The previous proof is still on screen.',
    error: 'We couldn’t prepare the print proof. Try again.',
    imageError: 'A proof page couldn’t load.',
  },
};

const storyFolio = leaf => leaf.kind === 'story' && Number.isInteger(leaf.storyIndex) ? leaf.storyIndex + 1 : null;

const leafLabel = (leaf, t) => {
  const label = t[leaf.kind === 'closing' ? 'lastPage' : leaf.kind];
  const number = storyFolio(leaf) ?? leaf.number;
  if (!number) return label;
  return label ? `${t.page(number)} · ${label}` : t.page(number);
};
const spreadLabel = (spread, t) => {
  if (spread.kind !== 'pages') return t[spread.kind];
  const folios = spread.leaves.map(storyFolio).filter(number => number !== null);
  if (folios.length === 1) return t.page(folios[0]);
  if (folios.length === 2) return t.pages(folios[0], folios[1]);
  return t.pages(spread.leaves[0].number, spread.leaves[1].number);
};

function ProofHelp({ label, children, isRTL, descriptionId = undefined }) {
  const generatedId = useId();
  const description = descriptionId || generatedId;
  return (
    <Popover>
      <span id={description} className="sr-only">{children}</span>
      <PopoverTrigger asChild>
        <button type="button" className="proof-control proof-help-trigger" aria-label={label} aria-describedby={description}>?</button>
      </PopoverTrigger>
      <PopoverContent className="sp-shell proof-help" dir={isRTL ? 'rtl' : 'ltr'} collisionPadding={12} sideOffset={8} aria-label={label}>
        {children}
      </PopoverContent>
    </Popover>
  );
}

function ProofLeaf({ leaf, text, showBleed, t, onEdit = undefined, onError = undefined }) {
  const textId = useId();
  const area = showBleed ? leaf.full : leaf.trim;
  const { media, trim } = leaf;
  const style = {
    flexGrow: area.width,
    aspectRatio: `${area.width} / ${area.height}`,
    '--proof-trim-top': `${(trim.y - area.y) / area.height * 100}%`,
    '--proof-trim-right': `${(area.x + area.width - trim.x - trim.width) / area.width * 100}%`,
    '--proof-trim-bottom': `${(area.y + area.height - trim.y - trim.height) / area.height * 100}%`,
    '--proof-trim-left': `${(trim.x - area.x) / area.width * 100}%`,
  };
  if (!leaf.url) return <div className="proof-leaf proof-leaf-unprinted" style={style} aria-hidden="true" />;
  const label = leafLabel(leaf, t);
  const target = onEdit && proofEditTarget(leaf);
  const image = (
    <img
      className="proof-raster"
      src={leaf.url}
      alt={target ? '' : [label, text].filter(Boolean).join('. ')}
      draggable={false}
      decoding="async"
      onError={onError}
      style={{
        width: `${media.width / area.width * 100}%`,
        height: `${media.height / area.height * 100}%`,
        left: `${-area.x / area.width * 100}%`,
        top: `${-area.y / area.height * 100}%`,
      }}
    />
  );

  if (!target) return <div className="proof-leaf" data-proof-leaf={leaf.kind} style={style}>{image}</div>;
  return (
    <button
      className="proof-leaf proof-leaf-edit"
      data-proof-leaf={leaf.kind}
      style={style}
      type="button"
      aria-label={t.edit(label)}
      aria-describedby={text ? textId : undefined}
      onClick={() => onEdit(target)}
    >
      {image}
      {text && <span className="sr-only" id={textId} dir="auto">{text}</span>}
      <span className="proof-leaf-pencil" aria-hidden="true"><Pencil size={15} /></span>
    </button>
  );
}

function ProofFrame({ spread, coverText, showBleed, paperTone, onEdit, onRetry, t }) {
  const [imageError, setImageError] = useState(false);
  const cover = spread.kind === 'cover';
  return (
    <div className="proof-frame">
      {imageError ? (
        <div className="proof-placeholder">
          <p role="alert">{t.imageError}</p>
          <button type="button" className="proof-control" onClick={() => { setImageError(false); onRetry?.(); }}>
            <RotateCcw aria-hidden="true" size={16} />{t.retry}
          </button>
        </div>
      ) : (
        <div
          className="proof-spread"
          dir={cover ? 'ltr' : 'rtl'}
          data-spread={spread.kind}
          data-bleed={showBleed}
          data-paper={paperTone}
        >
          {spread.leaves.map(leaf => (
            <ProofLeaf
              key={leaf.number || leaf.kind}
              leaf={leaf}
              text={leaf.text || coverText?.[leaf.kind]}
              showBleed={showBleed}
              onEdit={onEdit}
              onError={() => setImageError(true)}
              t={t}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function ProofViewer({ proof, status = 'pending', failure = null, progress = null, onRetry, onEdit, onDownload = null, fallbackArt = null, isRTL, cover, paper }) {
  const id = useId();
  const navRef = useRef(null);
  const zoomDialog = useRef(null);
  const zoomButton = useRef(null);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [zoomIndex, setZoomIndex] = useState(0);
  const touch = useRef(null);
  const suppressTouchClickUntil = useRef(0);
  const [{ index, turn }, setPage] = useState({ index: 0, turn: null });
  const [showBleed, setShowBleed] = useState(false);
  const [simulatePaper, setSimulatePaper] = useState(false);
  const [inspectInside, setInspectInside] = useState(false);
  const t = isRTL ? COPY.he : COPY.en;
  const spreads = status === 'ready' || status === 'updating'
    ? proofLeaves(inspectInside ? proof : { ...proof, insideUrl: null })
    : null;
  const last = spreads ? spreads.length - 1 : 0;
  const shown = Math.min(index, last);
  const spread = spreads?.[shown];
  const zoomLeaves = spread?.leaves.filter(leaf => leaf.url && leaf.kind !== 'spine') || [];
  const shownZoomIndex = Math.min(zoomIndex, zoomLeaves.length - 1);
  const zoomLeaf = zoomLeaves[shownZoomIndex];
  const paperTone = simulatePaper ? proof?.paper || paper || 'standard' : 'off';
  const openZoom = () => {
    if (!zoomDialog.current || zoomDialog.current.open) return;
    setZoomIndex(0);
    zoomDialog.current.showModal();
    setZoomOpen(true);
  };
  const isEndSpread = spread?.kind === 'opening' || spread?.kind === 'closing';
  const insideAvailable = Boolean(proof?.insideUrl);
  const insideShown = isEndSpread && inspectInside && insideAvailable;
  const show = next => {
    if (next >= 0 && next <= last && next !== shown) {
      setPage({ index: next, turn: next > shown ? 'forward' : 'backward' });
    }
  };
  const move = delta => show(shown + delta);
  const onTouchStart = event => {
    if (event.pointerType !== 'touch') return;
    if (!event.isPrimary) {
      touch.current = null;
      return;
    }
    touch.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    suppressTouchClickUntil.current = 0;
  };
  const onTouchEnd = event => {
    const gesture = touch.current;
    touch.current = null;
    if (!gesture || event.pointerId !== gesture.id) return;
    const horizontal = event.clientX - gesture.x;
    const vertical = event.clientY - gesture.y;
    if (Math.abs(horizontal) < 44 || Math.abs(horizontal) <= Math.abs(vertical) * 1.4) return;
    // Pull the left-hand leaf to the right to turn forward in a Hebrew book.
    suppressTouchClickUntil.current = performance.now() + 450;
    move(horizontal > 0 ? 1 : -1);
  };
  const suppressSwipeClick = event => {
    if (event.detail === 0 || performance.now() >= suppressTouchClickUntil.current) return;
    event.preventDefault();
    event.stopPropagation();
  };
  const state = status === 'ready' && !spread ? 'error' : status;
  const canRetry = onRetry && (state === 'error' || state === 'pending');
  const canEdit = state === 'ready' ? onEdit : undefined;
  const onKeyDown = event => {
    if (!spread || event.target.closest('select') || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (!event.target.closest('.proof-nav, .proof-book-turn, .proof-leaf-edit') || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    // Keep the direction of the printed Hebrew book in both interface languages.
    const delta = event.key === 'ArrowLeft' ? 1 : -1;
    if (shown + delta < 0 || shown + delta > last) return;
    if (event.target.classList.contains('proof-leaf-edit')) navRef.current?.focus();
    move(delta);
  };

  return (
    <section className="proof-viewer" id="edition-proof" tabIndex={-1} dir={isRTL ? 'rtl' : 'ltr'} aria-labelledby={`${id}-heading`} onKeyDown={onKeyDown}>
      <header className="proof-header">
        <h2 id={`${id}-heading`}><BookOpen aria-hidden="true" size={23} />{t.heading}</h2>
        {spread && (
          <>
            <p>{cover === 'hardcover' ? t.hard : t.soft} {t.stock[proof.paper || paper] || ''}</p>
            {proof.unsavedDraft && <p className="proof-draft" role="status">{t.unsaved}</p>}
            {proof.nikudStatus === 'pending' && <p className="proof-draft" role="status">{t.draftNikud}</p>}
            <dl className="proof-measures">
              {[
                [t.trim, `${proof.trimWidthMm} × ${proof.trimHeightMm}`],
                [t.bleedMeasure, proof.bleedMm],
                [t.spineMeasure, proof.spineMm],
              ].map(([label, value]) => (
                <div key={label}><dt>{label}</dt><dd><bdi dir="ltr">{value}</bdi> {t.mm}</dd></div>
              ))}
            </dl>
          </>
        )}
      </header>

      {!spread ? (
        <div className="proof-placeholder">
          {state === 'loading' && fallbackArt && <img src={fallbackArt} alt="" className="edition-proof-cover" />}
          <p role={state === 'error' ? 'alert' : 'status'}>{(state === 'error' ? failure : state === 'loading' || state === 'updating' ? progress : null) || t[state] || t.pending}</p>
          {canRetry && (
            <button type="button" className="proof-control" onClick={onRetry}>
              {state === 'pending' ? <BookOpen aria-hidden="true" size={16} /> : <RotateCcw aria-hidden="true" size={16} />}
              {state === 'pending' ? t.generate : t.retry}
            </button>
          )}
        </div>
      ) : (
        <>
          {state === 'updating' && <p className="proof-update" role="status">{progress || t.updating} {t.stale}</p>}
          <div className="proof-nav" ref={navRef} dir="rtl" role="group" tabIndex={-1} aria-label={t.pick}>
            <select className="proof-control proof-select" dir={isRTL ? 'rtl' : 'ltr'} value={shown} aria-label={t.pick} aria-controls={`${id}-stage`} onChange={event => show(Number(event.target.value))}>
              {spreads.map((item, index) => <option key={index} value={index}>{spreadLabel(item, t)}</option>)}
            </select>
          </div>

          <figure className="proof-figure">
            <div className="proof-book" dir="rtl">
              <button className="proof-book-turn proof-book-turn-right" type="button" aria-label={t.previous} title={t.previous} aria-disabled={shown === 0} aria-controls={`${id}-stage`} onClick={() => move(-1)}>
                <ChevronRight aria-hidden="true" size={26} />
              </button>
              <div
                className="proof-stage"
                id={`${id}-stage`}
                onPointerDown={onTouchStart}
                onPointerUp={onTouchEnd}
                onPointerCancel={() => { touch.current = null; }}
                onClickCapture={suppressSwipeClick}
              >
                <div key={shown} className="proof-page-turn" data-turn={turn}>
                  <ProofFrame
                    key={spread.leaves.map(leaf => leaf.url).join('|')}
                    spread={spread}
                    coverText={proof.coverText}
                    showBleed={showBleed}
                    paperTone={paperTone}
                    onEdit={canEdit}
                    onRetry={onRetry}
                    t={t}
                  />
                </div>
              </div>
              <button className="proof-book-turn proof-book-turn-left" type="button" aria-label={t.next} title={t.next} aria-disabled={shown === last} aria-controls={`${id}-stage`} onClick={() => move(1)}>
                <ChevronLeft aria-hidden="true" size={26} />
              </button>
              {zoomLeaves.length > 0 && <button type="button" className="proof-control proof-zoom-trigger" ref={zoomButton} aria-haspopup="dialog" aria-controls={`${id}-zoom`} onClick={openZoom}>
                <Maximize2 aria-hidden="true" size={17} />{t.zoom}
              </button>}
            </div>
            <figcaption className="proof-caption">
              <span className="sr-only" role="status">{spreadLabel(spread, t)}</span>
              {spread.kind === 'cover' && <div className="proof-cover-key" dir="ltr" aria-hidden="true">
                <span dir="auto">{t.front}</span><span dir="auto">{proof.spineMm > 0 ? t.spine : null}</span><span dir="auto">{t.back}</span>
              </div>}
              <div className="proof-caption-copy">
                {isEndSpread && <p>{insideShown ? t.insideHelp : t.blankInside}</p>}
                {canEdit && <p>{t.editHelp}</p>}
                {canEdit && spread.leaves.some(leaf => leaf.kind === 'title-credits') && (
                  <div className="proof-toggles">
                    <button type="button" className="proof-control" onClick={() => canEdit({ kind: 'title', field: 'creator' })}>
                      {t.editCreator}
                    </button>
                    <button type="button" className="proof-control" onClick={() => canEdit({ kind: 'title', field: 'copyright' })}>
                      {t.editCopyright}
                    </button>
                  </div>
                )}
              </div>
            </figcaption>
          </figure>

          <div className="proof-tools">
            <section className="proof-tool-group" aria-labelledby={`${id}-view-options`}>
              <h3 id={`${id}-view-options`}>{t.viewOptions}</h3>
              <div className="proof-toggles">
                {[
                  ...(proof.bleedMm > 0 ? [{ key: 'bleed', label: t.bleed, help: t.bleedHelp, Icon: Crop, active: showBleed, setActive: setShowBleed }] : []),
                  { key: 'paper', label: t.paper, help: t.paperHelp, Icon: Layers, active: simulatePaper, setActive: setSimulatePaper },
                  ...(isEndSpread && insideAvailable ? [{ key: 'inside', label: t.inside, help: t.insideHelp, Icon: BookOpen, active: insideShown, setActive: setInspectInside }] : []),
                ].map(({ key, label, help, Icon, active, setActive }) => {
                  const description = `${id}-view-${key}`;
                  return (
                    <div className="proof-option" key={key}>
                      <button type="button" className="proof-control proof-toggle" aria-pressed={active} aria-controls={`${id}-stage`} aria-describedby={description} onClick={() => setActive(!active)}>
                        <Icon aria-hidden="true" size={17} />{label}
                        <Check className="proof-toggle-check" aria-hidden="true" size={17} />
                      </button>
                      <ProofHelp label={t.help(label)} isRTL={isRTL} descriptionId={description}>{help}</ProofHelp>
                    </div>
                  );
                })}
              </div>
            </section>
            {state === 'ready' && proof.pdfs && (
              <section className="proof-tool-group proof-file-group" aria-labelledby={`${id}-print-files`}>
                <h3 id={`${id}-print-files`}>{t.printFiles}</h3>
                <div className="proof-downloads">
                  {[
                    ['interior', t.interiorPdf, t.interiorPdfHelp],
                    ['cover', t.coverPdf, t.coverPdfHelp],
                    ...(insideShown ? [['inside', t.insidePdf, t.insidePdfHelp]] : []),
                  ].map(([key, label, help]) => {
                    const file = proof.pdfs[key];
                    if (!file || (!onDownload && typeof file !== 'string')) return null;
                    const description = `${id}-file-${key}`;
                    const contents = <><FileDown aria-hidden="true" size={16} />{label}</>;
                    return (
                      <div className="proof-option" key={key}>
                        {onDownload
                          ? <button type="button" className="proof-control proof-download" aria-describedby={description} onClick={() => onDownload(key)}>{contents}</button>
                          : <a className="proof-control proof-download" aria-describedby={description} href={file} download={key === 'inside' ? 'cover-with-inside.pdf' : `${key}.pdf`}>{contents}</a>}
                        <ProofHelp label={t.help(label)} isRTL={isRTL} descriptionId={description}>{help}</ProofHelp>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
          <div className="proof-hints">
            {showBleed && <p role="status">{t.bleedHelp}</p>}
            <p>{t.screen}</p>
          </div>
        </>
      )}
      <dialog ref={zoomDialog} id={`${id}-zoom`} className="proof-zoom" aria-labelledby={`${id}-zoom-heading`} onClose={() => {
        setZoomOpen(false);
        zoomButton.current?.focus();
      }}>
        <header className="proof-zoom-header">
          <h3 id={`${id}-zoom-heading`}>{t.zoomTitle}</h3>
          <button type="button" className="proof-control" onClick={() => zoomDialog.current?.close()}>
            <X aria-hidden="true" size={18} />{t.closeZoom}
          </button>
        </header>
        {zoomOpen && zoomLeaf && (
          <>
            {zoomLeaves.length > 1 && <div className="proof-zoom-picker">
              <label htmlFor={`${id}-zoom-leaf`}>{t.zoomPick}</label>
              <select className="proof-control proof-select" id={`${id}-zoom-leaf`} value={shownZoomIndex} onChange={event => setZoomIndex(Number(event.target.value))}>
                {zoomLeaves.map((leaf, index) => <option key={leaf.number || leaf.kind} value={index}>{leafLabel(leaf, t)}</option>)}
              </select>
            </div>}
            <div className="proof-spread proof-zoom-page" data-spread="single" data-bleed={showBleed} data-paper={paperTone}>
              <ProofLeaf leaf={zoomLeaf} text={zoomLeaf.text || proof.coverText?.[zoomLeaf.kind]} showBleed={showBleed} t={t} />
            </div>
          </>
        )}
      </dialog>
    </section>
  );
}

export default ProofViewer;

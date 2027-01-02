import { useRef, useState } from 'react';
import { AlignCenter, BookOpen, Check, ChevronLeft, ChevronRight, Image, LayoutTemplate, Pencil, Save, Sparkles, SpellCheck2, Undo2 } from 'lucide-react';
import { DEFAULT_CAPTION_STYLE, isCaptionStyle, isCaptionHeights } from '@/lib/printEdition/captionStyle';
import { spreadSuggestion } from '@/lib/printEdition/spreadSuggestion';
import { BLEED_MM, PRINT_PRESETS } from '@/lib/printSpec';
import {
  editPageText, editionStoryLeaves, EDIT_INSTRUCTION_LIMIT, isReviewCurrent, isSafeStoryText,
  needsPageReview, pageDraft, reviewSource, STORY_TEXT_LIMIT, TEXT_ZONES,
} from '@/lib/printEdition/model';
import { EditionArtField } from './EditionArtField';
import { ManualCaptionPreview } from './ManualCaptionPreview';
import { actionClass, textClass } from './labels';

const markKeys = ['ְ', 'ֱ', 'ֲ', 'ֳ', 'ִ', 'ֵ', 'ֶ', 'ַ', 'ָ', 'ֹ', 'ֻ', 'ּ', 'ׁ', 'ׂ'];
const markNames = ['שווא', 'חטף סגול', 'חטף פתח', 'חטף קמץ', 'חיריק', 'צירה', 'סגול', 'פתח', 'קמץ', 'חולם', 'קובוץ', 'דגש', 'שין ימנית', 'שין שמאלית'];

export function EditionPageReview({ book, pages, edition, changePage, onBusy, busy, labels, isRTL, index, setIndex, capabilities, basePages, onAddPage, canAddPage, onRemovePage, proofReturn = null, canSave, onUndo, canUndo, onReview, reviewStatus }) {
  const layoutPicker = useRef(null);
  const currentIndex = Math.min(index, pages.length - 1);
  const page = pages[currentIndex];
  const next = pages[currentIndex + 1];
  const previous = pages[currentIndex - 1];
  const Next = isRTL ? ChevronLeft : ChevronRight;
  const Prev = isRTL ? ChevronRight : ChevronLeft;
  if (!page) return null;
  const draft = pageDraft(edition, page, currentIndex);
  const previousDraft = previous && pageDraft(edition, previous, currentIndex - 1);
  const nextDraft = next && pageDraft(edition, next, currentIndex + 1);
  const isSecond = previousDraft?.layout === 'spread';
  const scene = isSecond ? previousDraft : draft;
  const sceneId = isSecond ? previous.id : page.id;
  const isWide = scene.layout === 'spread';
  const suggestedSpread = !isSecond && !isWide && nextDraft && nextDraft.layout !== 'spread'
    && isSafeStoryText(draft.text) && isSafeStoryText(nextDraft.text)
    ? spreadSuggestion(page, next, draft.spread) : null;
  const preset = PRINT_PRESETS.find(item => item.id === book.print_size) || PRINT_PRESETS[0];
  const leaf = editionStoryLeaves(edition, pages)[currentIndex];
  const leafSide = leaf % 2 ? 'left' : 'right';
  const artwork = isWide ? scene.spread : draft.printArt || page.image_url;
  const setPage = (patch, key) => changePage(page.id, patch, key);
  const setPrintSettings = (patch, key) => changePage(sceneId, { printSettings: { ...scene.printSettings, ...patch } }, key);
  const textStyle = scene.printSettings?.panel || edition.defaultPanel || 'cream';
  const spreadRatio = (2 * preset.widthMm + 2 * BLEED_MM) / (preset.heightMm + 2 * BLEED_MM);
  const reference = edition.artwork.characterSheet || book.cover_image || edition.artwork.coverArt;
  const generateArt = capabilities.illustrationGeneration && reference && isSafeStoryText(draft.text) && (!isWide || (next && isSafeStoryText(nextDraft.text))) ? async instruction => {
    const { makeSceneArt, makeSpreadArt } = await import('@/lib/printEdition/assets');
    const scenePage = { ...page, text_content: draft.text };
    return isWide
      ? makeSpreadArt(book, scenePage, { ...next, text_content: nextDraft.text }, reference, spreadRatio, instruction)
      : makeSceneArt(book, scenePage, reference, instruction);
  } : null;
  return (
    <section className="edition-panel edition-story-review" aria-labelledby="edition-story">
      <header>
        <h2 id="edition-story" className="edition-heading"><BookOpen aria-hidden="true" size={22} />{labels.story}</h2>
        <p className="edition-task-help">{labels.storyHelp}</p>
      </header>
      <figure className="edition-story-stage">
        <div className="edition-story-art" key={artwork || page.id}>
          {artwork ? <img src={artwork} alt="" /> : <p><Image aria-hidden="true" size={24} />{labels.noStoryArt}</p>}
        </div>
        <figcaption className="edition-story-caption">
          <span>{labels.storyArtCaption}</span>
          <span>{labels.printLeaf} <bdi>{leaf}</bdi></span>
        </figcaption>
      </figure>
      <div className="edition-story-turn">
        <div className="edition-story-navigation">
          <button className={`${actionClass} min-w-11`} type="button" aria-label={labels.previous} disabled={busy || currentIndex === 0} onClick={() => setIndex(currentIndex - 1)}><Prev aria-hidden="true" size={20} /></button>
          <span className="edition-story-count" aria-live="polite">{labels.pagePosition(currentIndex + 1, pages.length)}</span>
          <button className={`${actionClass} min-w-11`} type="button" aria-label={labels.next} disabled={busy || currentIndex + 1 >= pages.length} onClick={() => setIndex(currentIndex + 1)}><Next aria-hidden="true" size={20} /></button>
        </div>
        <div className="edition-story-navigation">
          <button type="button" className={actionClass} disabled={!canUndo || busy} onClick={onUndo}><Undo2 className="rtl:scale-x-[-1]" aria-hidden="true" size={17} />{labels.undoLatest}</button>
          <button type="submit" className={actionClass} disabled={!canSave || busy}><Save aria-hidden="true" size={17} />{labels.saveFromReview}</button>
        </div>
      </div>
      {proofReturn}
      {(onAddPage || page.extra) && <div className="flex flex-wrap items-center gap-2">
        {onAddPage && <button className={actionClass} type="button" disabled={!canAddPage || busy} onClick={onAddPage}>{labels.addPrintPage}</button>}
        {onAddPage && !canAddPage && <p role="status" className="text-sm text-sp-ink-600">{labels.maxPrintPages}</p>}
        {page.extra && <button className={actionClass} type="button" disabled={busy} onClick={() => onRemovePage(page.id)}>{labels.removePrintPage}</button>}
      </div>}
      {page.extra && <p className="edition-task-help">{labels.extraPageHelp}</p>}
      <div className="edition-story-tasks">
        <ReviewTask id="text" icon={Pencil} label={labels.reviewText}>
          <StoryText key={page.id} busy={busy} book={book} draft={draft} labels={labels} rewriteEnabled={capabilities.rewriteSuggestions} onBusy={onBusy} onChange={setPage} />
        </ReviewTask>
        <ReviewTask id="art" icon={Image} label={labels.reviewArt} help={labels.reviewArtHelp}>
          {isSecond
            ? <button id="edition-story-art" type="button" className={actionClass} disabled={busy} onClick={() => setIndex(currentIndex - 1)}>{labels.spreadSecond}</button>
            : <SceneArtwork key={`${page.id}:${isWide}`} draft={draft} original={page.image_url} artOptions={page.extra && !isWide ? basePages.filter(item => item.image_url) : []} isWide={isWide} spreadRatio={spreadRatio} labels={labels} busy={busy} onBusy={onBusy} generateArt={generateArt} generationEnabled={capabilities.illustrationGeneration && !reference} onChange={setPage} />}
        </ReviewTask>
        <ReviewTask id="layout" icon={LayoutTemplate} label={labels.reviewLayout} help={labels.reviewLayoutHelp}>
          {isSecond ? <button id="edition-scene-layout" className={actionClass} type="button" disabled={busy} onClick={() => setIndex(currentIndex - 1)}>{labels.spreadSecond}</button> :
            (isWide || (next && nextDraft?.layout !== 'spread')) && <div>
              <label className="block font-semibold" htmlFor="edition-scene-layout">{labels.layout}</label>
              <select ref={layoutPicker} id="edition-scene-layout" className={textClass} value={draft.layout} onChange={e => setPage({ layout: e.target.value })}>
                <option value="single">{labels.single}</option>
                <option value="spread">{labels.spread}</option>
              </select>
              <details className="edition-task-advanced mt-2">
                <summary>{labels.spreadHelp}</summary>
                <p className="edition-task-help pb-2">{labels.spreadHint}</p>
              </details>
            </div>}
          {suggestedSpread && <div className="space-y-2 rounded-sp-sm border border-sp-line p-3">
            <p className="text-sm font-semibold">{suggestedSpread === 'saved-panorama' ? labels.reusePanorama : labels.continuousScene}</p>
            <p className="text-sm text-sp-ink-600">{suggestedSpread === 'saved-panorama' ? labels.reusePanoramaHelp : labels.continuousSceneHelp}</p>
            <button type="button" className={actionClass} disabled={busy}
              onClick={() => { setPage({ layout: 'spread' }); layoutPicker.current?.focus(); }}>{labels.trySpread}</button>
          </div>}
          <div>
            <label htmlFor="edition-panel-style" className="block font-semibold">{labels.panelStyle}</label>
            <select id="edition-panel-style" className={textClass} value={textStyle} aria-describedby="edition-style-safety" onChange={e => {
              const panel = e.target.value;
              setPrintSettings(panel === 'manual' ? { panel, captionStyle: isCaptionStyle(scene.printSettings?.captionStyle) ? scene.printSettings.captionStyle : DEFAULT_CAPTION_STYLE } : { panel });
            }}>
              <option value="floating">{labels.naturalPanel}</option>
              <option value="bubble">{labels.bubblePanel}</option>
              <option value="cream">{labels.creamPanel}</option>
              <option value="integrated">{labels.integratedPanel}</option>
              <option value="dark">{labels.darkPanel}</option>
              {capabilities.advancedLayout || textStyle === 'manual' ? <option value="manual">{labels.manualPanel}</option> : null}
            </select>
            {artwork && <div className="edition-style-choices">
              {[['floating', labels.naturalPanel], ['bubble', labels.bubblePanel]].map(([style, title]) => (
                <button type="button" key={style} className="edition-style-choice" aria-pressed={textStyle === style} onClick={() => setPrintSettings({ panel: style })}>
                  <span className="edition-style-sample" aria-hidden="true" data-style={style}>
                    <img src={artwork} alt="" /><span><i /><i /></span>
                  </span>
                  <span>{title}</span>
                </button>
              ))}
            </div>}
            <p id="edition-style-safety" className="edition-task-help">{labels.safeZoneHelp}</p>
          </div>
          <div>
            <label className="block font-semibold" htmlFor="edition-zone">{labels.zone}</label>
            <select id="edition-zone" className={textClass} value={draft.zone} onChange={e => setPage({ zone: e.target.value })}>
              {TEXT_ZONES.map((zone, n) => <option key={zone} value={zone}>{labels.zones[n]}</option>)}
            </select>
          </div>
          {capabilities.advancedLayout && <Framing pageId={page.id} trim={preset} leafSide={leafSide} scene={scene} isSecond={isSecond} isWide={isWide} maxWidth={Math.round(preset.widthMm * 0.8)} draft={draft} defaultPanel={edition.defaultPanel} aspectRatio={`${preset.widthMm} / ${preset.heightMm}`} artwork={artwork} labels={labels} onChange={setPrintSettings} />}
        </ReviewTask>
        {needsPageReview(draft, book.language) && <ReviewTask id="nikud" icon={SpellCheck2} label={labels.reviewNikud} help={labels.nikudChanged}>
          <NikudTools draft={draft} labels={labels} isRTL={isRTL} busy={busy} onChange={setPage} onReview={onReview} reviewStatus={reviewStatus} />
        </ReviewTask>}
      </div>
    </section>
  );
}

function ReviewTask({ id, icon: Icon, label, help = '', children }) {
  return (
    <section className={`edition-task edition-task-${id}`} aria-labelledby={`edition-task-${id}`}>
      <h3 id={`edition-task-${id}`}><Icon aria-hidden="true" size={19} />{label}</h3>
      {help && <p className="edition-task-help">{help}</p>}
      {children}
    </section>
  );
}

function StoryText({ busy, book, draft, labels, rewriteEnabled, onBusy, onChange }) {
  const [rewriteWork, setRewriteWork] = useState('');
  const [instruction, setInstruction] = useState('');
  const [candidate, setCandidate] = useState(null);
  const activeCandidate = candidate?.original === draft.text ? candidate.text : null;
  const edit = (text, grouped = false) => {
    if (text === draft.text) return;
    setCandidate(null);
    onChange(editPageText(draft, text), grouped ? 'text' : undefined);
  };
  const rewrite = async () => {
    if (!rewriteEnabled || busy || !instruction.trim() || !isSafeStoryText(draft.text)) return;
    if (!onBusy(1)) return;
    setRewriteWork('rewriteWorking');
    setCandidate(null);
    try {
      const { suggestEditionRewrite } = await import('@/lib/printEdition/rewrite');
      const text = await suggestEditionRewrite({ text: draft.text, instruction, language: book.language, bookId: book.id });
      setCandidate({ text, original: draft.text });
      setRewriteWork('');
    } catch {
      setRewriteWork('rewriteFailed');
    } finally {
      onBusy(-1);
    }
  };
  return (
    <div className="min-w-0 space-y-3">
      <div>
        <label className="block font-semibold" htmlFor="edition-story-text">{labels.text}</label>
        <textarea id="edition-story-text" dir={book.language === 'hebrew' ? 'rtl' : 'auto'} aria-describedby="edition-story-text-hint" rows={5} maxLength={STORY_TEXT_LIMIT} value={draft.text} onChange={e => edit(e.target.value, true)} className={`edition-print-font ${textClass} edition-story-text`} disabled={busy} />
        <p id="edition-story-text-hint" className="edition-task-help">{labels.storyChangeHelp}</p>
      </div>
      {rewriteEnabled && <details className="rounded-sp-sm border border-sp-line px-3">
        <summary className="min-h-11 cursor-pointer py-3 font-semibold">{labels.rewriteWithAI}</summary>
        <div className="space-y-2 pb-3">
          <label className="block text-sm font-semibold" htmlFor="edition-rewrite-instruction">{labels.rewriteInstruction}</label>
          <textarea id="edition-rewrite-instruction" className={textClass} maxLength={EDIT_INSTRUCTION_LIMIT} rows={2} dir="auto" value={instruction} onChange={e => setInstruction(e.target.value)} disabled={busy} placeholder={labels.rewriteExample} />
          <button type="button" className={actionClass} disabled={busy || !instruction.trim() || !isSafeStoryText(draft.text)} onClick={rewrite}><Sparkles aria-hidden="true" size={17} />{labels.requestRewrite}</button>
          {(rewriteWork || activeCandidate) && <p role={rewriteWork === 'rewriteFailed' ? 'alert' : 'status'} className="text-sm text-sp-ink-600">{rewriteWork ? labels[rewriteWork] : labels.rewriteResult}</p>}
          {activeCandidate && <div className="space-y-2 rounded-sp-sm bg-sp-violet-50 p-3" role="region" aria-label={labels.rewriteResult}>
            <p dir="auto" className="whitespace-pre-wrap break-words text-sm">{activeCandidate}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={actionClass} disabled={busy || activeCandidate === draft.text} onClick={() => edit(activeCandidate)}>{labels.useRewrite}</button>
              <button type="button" className={actionClass} disabled={busy} onClick={() => setCandidate(null)}>{labels.discardRewrite}</button>
            </div>
          </div>}
        </div>
      </details>}
    </div>
  );
}

function NikudTools({ draft, labels, isRTL, busy, onChange, onReview, reviewStatus }) {
  const source = reviewSource(draft);
  const checked = isReviewCurrent(draft);
  const insertMark = mark => {
    const editor = document.getElementById('edition-story-text');
    if (!(editor instanceof HTMLTextAreaElement)) return;
    const caret = editor.selectionStart;
    const text = draft.text.slice(0, caret) + mark + draft.text.slice(editor.selectionEnd);
    onChange(editPageText(draft, text));
    requestAnimationFrame(() => {
      editor.focus();
      editor.setSelectionRange(caret + mark.length, caret + mark.length);
    });
  };
  return (
    <>
      <p role="status" className="edition-task-help">
        {checked && <Check size={16} aria-hidden="true" />}
        {checked ? labels.reviewed : labels.needsReview}
      </p>
      {!checked && (reviewStatus === 'error' || reviewStatus === 'undone') && <button type="button" className={actionClass}
        disabled={busy || !isSafeStoryText(draft.text)} onClick={onReview}><AlignCenter aria-hidden="true" size={17} />{labels.proofingRetry}</button>}
      <details className="edition-task-advanced">
        <summary>{labels.nikudTools}</summary>
        <div className="space-y-2 pb-2">
          <div className="flex flex-wrap gap-1" dir="rtl">
            {markKeys.map((mark, n) => <button key={mark} type="button" className={`${actionClass} edition-print-font min-w-11 text-xl`} aria-label={isRTL ? markNames[n] : `${labels.insertMark} ${markNames[n]}`} disabled={busy} onClick={() => insertMark(mark)}>{`◌${mark}`}</button>)}
          </div>
          <button type="button" className={actionClass} disabled={busy || !isSafeStoryText(source)} onClick={() => onChange({ text: source, approval: { mode: 'unpointed', text: source } })}>{labels.unpointed}</button>
        </div>
      </details>
    </>
  );
}

export function Framing({ pageId, trim, leafSide, scene, isSecond, isWide, maxWidth, draft, defaultPanel, aspectRatio, artwork, labels, onChange }) {
  const settings = scene.printSettings || {};
  const panel = settings.panel || defaultPanel || 'cream';
  const captionStyle = isCaptionStyle(settings.captionStyle) ? settings.captionStyle : DEFAULT_CAPTION_STYLE;
  const anchor = settings.anchor || [0.5, 0.5];
  const widthCount = isWide ? 2 : 1;
  const widths = settings.panelWidthsMm?.length === widthCount ? settings.panelWidthsMm : Array(widthCount).fill(maxWidth);
  const heights = isCaptionHeights(settings.panelHeightsMm, widthCount)
    ? settings.panelHeightsMm : Array(widthCount).fill(null);
  const side = isSecond ? 1 : 0;
  const changeSize = ({ width, height }) => onChange({
    panelWidthsMm: widths.map((current, index) => side === index ? width : current),
    panelHeightsMm: heights.map((current, index) => side === index ? height : current),
  }, 'captionSize');
  return (
    <details className="edition-task-advanced">
      <summary>{labels.advancedLayout}</summary>
      <div className="space-y-3 pb-3">
        {isWide && <p className="text-sm text-sp-ink-600">{labels.sharedFraming}</p>}
        {panel === 'floating' && <p className="edition-task-help">{labels.floatingHint}</p>}
        {panel === 'bubble' && <p className="edition-task-help">{labels.bubbleHint}</p>}
        {panel === 'manual' && <div className="space-y-2">
          <p id="edition-manual-hint" className="text-sm text-sp-ink-600">{labels.manualPanelHint}</p>
          <div className="flex flex-wrap gap-4">
            <label className="block text-sm font-semibold" htmlFor="edition-caption-color">{labels.captionColor}
              <input id="edition-caption-color" type="color" className="block h-11 w-14 cursor-pointer" value={captionStyle.textColor}
                onChange={e => onChange({ captionStyle: { ...captionStyle, textColor: e.target.value } }, 'captionColor')} />
            </label>
            <label className="block text-sm font-semibold" htmlFor="edition-caption-backdrop">{labels.captionBackdrop}
              <input id="edition-caption-backdrop" type="color" className="block h-11 w-14 cursor-pointer" value={captionStyle.backdropColor}
                onChange={e => onChange({ captionStyle: { ...captionStyle, backdropColor: e.target.value } }, 'captionBackdrop')} />
            </label>
          </div>
          <label className="block text-sm font-semibold" htmlFor="edition-caption-opacity">{labels.captionOpacity}
            <span className="ms-2 font-normal"><bdi>{Math.round(captionStyle.backdropOpacity * 100)}%</bdi></span>
          </label>
          <input id="edition-caption-opacity" type="range" min="0" max="100" step="1" dir="ltr" className="block h-11 w-full accent-sp-violet-700"
            value={Math.round(captionStyle.backdropOpacity * 100)}
            aria-valuetext={`${Math.round(captionStyle.backdropOpacity * 100)}%`}
            onChange={e => onChange({ captionStyle: { ...captionStyle, backdropOpacity: e.target.valueAsNumber / 100 } }, 'captionOpacity')} />
        </div>}
        {panel === 'manual' && <ManualCaptionPreview key={pageId} art={isWide ? scene.spread : artwork}
          wide={isWide} leafSide={leafSide} zone={draft.zone} text={draft.text} style={captionStyle} trim={trim}
          widthMm={Math.min(widths[side], maxWidth)} heightMm={heights[side]} maxWidth={maxWidth} labels={labels}
          onResize={changeSize} onReset={() => onChange({
            panelHeightsMm: heights.map((height, index) => side === index ? null : height),
          })} />}
        {panel === 'integrated' && artwork && <div>
          <p className="text-sm text-sp-ink-600">{labels.integratedPreview}</p>
          <div className="relative mt-2 overflow-hidden" style={{ aspectRatio, background: '#f5e8d7' }}>
            <img src={artwork} alt="" className="h-full w-full object-cover" />
            <div className="absolute inset-x-0 px-[8%] py-[8%]" style={{ [draft.zone.startsWith('top') ? 'top' : 'bottom']: 0, background: `linear-gradient(to ${draft.zone.startsWith('top') ? 'bottom' : 'top'}, rgba(255,244,225,.97) 65%, transparent)` }}><div dir="auto" className="whitespace-pre-wrap text-right text-sm font-semibold leading-relaxed text-[#24243b]" style={{ maxWidth: '80%', marginLeft: draft.zone.endsWith('left') ? 0 : 'auto', marginRight: draft.zone.endsWith('right') ? 0 : 'auto' }}>{draft.text}</div></div>
          </div>
        </div>}
        {['anchorX', 'anchorY'].map((axis, n) => <label key={axis} className="block text-sm font-semibold">{labels[axis]}
          <input type="range" min="0" max="100" value={Math.round(anchor[n] * 100)} dir="ltr" className="block h-11 w-full accent-sp-violet-700" onChange={e => onChange({ anchor: anchor.map((value, i) => n === i ? Number(e.target.value) / 100 : value) }, axis)} />
        </label>)}
        {panel !== 'manual' && <label className="block text-sm font-semibold">{labels.panelWidth}
          <input type="range" min="55" max={maxWidth} value={Math.min(widths[side], maxWidth)} dir="ltr" className="block h-11 w-full accent-sp-violet-700" onChange={e => onChange({ panelWidthsMm: widths.map((width, i) => side === i ? Number(e.target.value) : width) }, 'panelWidth')} />
        </label>}
      </div>
    </details>
  );
}

function SceneArtwork({ draft, original, artOptions, isWide, spreadRatio, labels, busy, onBusy, generateArt, generationEnabled, onChange }) {
  const [instruction, setInstruction] = useState('');
  const [work, setWork] = useState('');
  const overridden = isWide ? draft.spread : draft.printArt;
  const artKey = isWide ? 'spread' : 'printArt';
  const generate = async () => {
    if (busy || !generateArt || (!isWide && !instruction.trim())) return;
    if (!onBusy(1)) return;
    setWork('imageWorking');
    try {
      onChange({ [artKey]: await generateArt(instruction) });
      setWork('');
    } catch {
      setWork('imageFailed');
    } finally {
      onBusy(-1);
    }
  };
  return (
    <div className="space-y-3">
      {isWide && <p className="text-sm text-sp-ink-600">{labels.spreadHint}</p>}
      <EditionArtField inputId="edition-story-art" label={isWide ? labels.imageInput : labels.replaceIllustration} labels={labels} src={overridden} fallback={!isWide ? original : undefined} disabled={busy} spreadRatio={isWide ? spreadRatio : undefined} onChange={src => onChange({ [artKey]: src })} onBusy={onBusy} />
      {artOptions.length > 0 && <div>
        <label className="block text-sm font-semibold" htmlFor="edition-reuse-art">{labels.reuseArt}</label>
        <select id="edition-reuse-art" className={textClass} value={artOptions.find(item => item.image_url === overridden)?.id || ''} onChange={e => {
          const art = artOptions.find(item => item.id === e.target.value);
          if (art) onChange({ [artKey]: art.image_url });
        }}>
          <option value="" disabled>{labels.chooseExistingArt}</option>
          {artOptions.map(item => <option key={item.id} value={item.id}>{labels.artFromPage(item.page_number)}</option>)}
        </select>
      </div>}
      {generateArt ? <details className="rounded-sp-sm border border-sp-line px-3">
        <summary className="min-h-11 cursor-pointer py-3 font-semibold">{isWide ? labels.generateSpread : labels.regenerateArt}</summary>
        <div className="space-y-2 pb-3">
          <p className="text-sm text-sp-ink-600">{labels.referenceHelp}</p>
          <label htmlFor="edition-art-instruction" className="block text-sm font-semibold">{labels.imageInstruction}</label>
          <textarea id="edition-art-instruction" maxLength={EDIT_INSTRUCTION_LIMIT} rows={2} className={textClass} dir="auto" value={instruction} placeholder={labels.imageExample} onChange={e => setInstruction(e.target.value)} disabled={busy} />
          <button className={actionClass} type="button" disabled={busy || (!isWide && !instruction.trim())} onClick={generate}><Sparkles aria-hidden="true" size={17} />{isWide ? labels.generateSpreadAction : labels.regenerateArtAction}</button>
          {work && <p className="text-sm text-sp-ink-600" role={work === 'imageFailed' ? 'alert' : 'status'}>{labels[work]}</p>}
        </div>
      </details> : generationEnabled && <p className="text-sm text-sp-ink-600">{labels.imageReferenceMissing}</p>}
    </div>
  );
}

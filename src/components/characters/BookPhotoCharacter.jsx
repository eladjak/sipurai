import { useEffect, useId, useRef, useState } from 'react';
import { Camera, Sparkles } from 'lucide-react';
import { useI18n } from '@/components/i18n/i18nProvider';
import { ART_STYLE_OPTIONS } from '@/utils/book-translations';
import { drawBookPhoto, bookPhotoName, refreshBookPhotoCharacters, saveBookPhoto } from '@/lib/bookPhotoCharacter';
import { PHOTO_TYPES, validatePhoto } from '@/lib/photoToCharacter';
import { DEFAULT_PHOTO_STYLE, hasPhotoPermission, photoStyle } from '@/lib/photoCharacterProtocol';
import { bookPhotoCopy } from './bookPhotoCopy';

const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-700';
const action = `min-h-11 rounded-lg px-4 py-2 font-semibold disabled:opacity-60 ${focus}`;
const primary = `${action} bg-violet-700 text-white`;
const secondary = `${action} border border-violet-500 text-violet-800 dark:text-violet-200`;
const blankConsent = { subject: '', permission: false, guardianApproval: false };
const field = `min-h-11 w-full min-w-0 rounded-lg border border-violet-300 bg-white px-3 py-2 text-slate-900 dark:bg-slate-900 dark:text-white ${focus}`;

function PhotoForm({ copy, isRTL, ownerId, draft, bookStyle, close, onSaved, onSavingChange, draw, save }) {
  const id = useId();
  const lockedStyle = photoStyle(bookStyle);
  const [style, setStyle] = useState(lockedStyle?.value || photoStyle(draft?.art_style)?.value || DEFAULT_PHOTO_STYLE);
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState(null);
  const [consent, setConsent] = useState(blankConsent);
  const [candidates, setCandidates] = useState([]);
  const [selected, setSelected] = useState(null);
  const [name, setName] = useState(draft?.name || '');
  const [age, setAge] = useState(draft?.id ? String(draft.age ?? '') : '');
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const [saveStarted, setSaveStarted] = useState(false);
  const operation = useRef(null);
  const attempt = useRef({});
  const firstSubject = useRef(null);
  const newestCandidate = useRef(0);
  const redoButton = useRef(null);
  const checkedDrawing = useRef(null);
  const focusAfterDraw = useRef(false);
  const validName = bookPhotoName(name);
  const invalidName = Boolean(name.trim() && !validName);
  const currentStyle = lockedStyle?.value || style;
  const permitted = hasPhotoPermission(consent);

  useEffect(() => {
    firstSubject.current?.focus();
    return () => {
      operation.current?.abort();
      operation.current = null;
    };
  }, []);

  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  useEffect(() => {
    if (pending || !focusAfterDraw.current) return;
    focusAfterDraw.current = false;
    (error ? redoButton : checkedDrawing).current?.focus();
  }, [pending, error]);

  function clearPhoto() {
    setPhoto(null);
    setPreview(null);
  }

  function updateConsent(next) {
    setConsent(next);
    if (next.subject !== consent.subject || !hasPhotoPermission(next)) {
      clearPhoto();
      setCandidates([]);
      setSelected(null);
      setError('');
    }
  }

  function choosePhoto(event) {
    const file = event.target.files?.[0];
    // Keep the File in memory and let the same file be picked again.
    event.target.value = '';
    if (!file || !permitted) return;
    clearPhoto();
    setError('');
    try {
      validatePhoto(file);
      setPhoto(file);
    } catch (e) {
      setError(e.code);
    }
  }

  async function generate() {
    if (!photo || !hasPhotoPermission(consent) || operation.current || saveStarted) return;
    const controller = new AbortController();
    operation.current = controller;
    focusAfterDraw.current = true;
    setPending('drawing');
    setError('');
    try {
      const result = await draw(photo, { style: currentStyle, consent, signal: controller.signal });
      if (controller.signal.aborted) return;
      clearPhoto();
      const candidate = { ...result, subject: consent.subject, number: ++newestCandidate.current };
      setCandidates(previous => [...previous.slice(-3), candidate]);
      setSelected(candidate);
    } catch (e) {
      if (!controller.signal.aborted) setError(copy[e?.code] ? e.code : 'generationError');
    } finally {
      if (operation.current === controller) {
        operation.current = null;
        setPending('');
      }
    }
  }

  async function accept(event) {
    event.preventDefault();
    if (!selected || !validName || operation.current) return;
    const numberAge = age === '' ? (selected.subject === 'adult' ? 18 : 5) : Number(age);
    if (!Number.isInteger(numberAge) || numberAge < 0 || numberAge > 120) return;

    const controller = new AbortController();
    operation.current = controller;
    setSaveStarted(true);
    onSavingChange(true);
    clearPhoto();
    setPending('saving');
    setError('');
    try {
      const entity = await save(selected, { ownerId, name, age: numberAge, draft, attempt: attempt.current });
      if (!entity?.id) throw new Error();
      if (!controller.signal.aborted) {
        refreshBookPhotoCharacters(ownerId);
        onSaved(entity);
      }
    } catch {
      if (!controller.signal.aborted) setError('saveError');
    } finally {
      if (operation.current === controller) {
        operation.current = null;
        onSavingChange(false);
        setPending('');
      }
    }
  }

  return (
    <form className="mt-4 grid min-w-0 gap-4 border-t border-violet-200 pt-4" onSubmit={accept}>
      <fieldset disabled={Boolean(pending) || saveStarted} className="grid min-w-0 gap-3">
        <p className="rounded-lg bg-violet-100/80 p-3 text-sm leading-relaxed text-violet-950 dark:bg-violet-950 dark:text-violet-100">{copy.privacyNote} <a href="/help/contact" className="underline underline-offset-2">{copy.deleteHelp}</a></p>
        <fieldset className="flex flex-wrap gap-x-4">
          <legend className="font-semibold">{copy.subject}</legend>
          {['adult', 'child'].map(subject => <label key={subject} className="flex min-h-11 items-center gap-2">
            <input type="radio" name={`${id}-subject`} checked={consent.subject === subject}
              ref={subject === 'adult' ? firstSubject : undefined}
              onChange={() => updateConsent({ ...blankConsent, subject })} className={`size-4 accent-violet-700 ${focus}`} />
            {copy[subject]}
          </label>)}
        </fieldset>
        <label className="flex min-h-11 items-start gap-3 leading-relaxed">
          <input type="checkbox" required checked={consent.permission === true}
            onChange={event => updateConsent({ ...consent, permission: event.target.checked })}
            className={`mt-1 size-5 shrink-0 accent-violet-700 ${focus}`} />
          {copy.permission}
        </label>
        {consent.subject === 'child' && <label className="flex min-h-11 items-start gap-3 leading-relaxed">
          <input type="checkbox" required checked={consent.guardianApproval === true}
            onChange={event => updateConsent({ ...consent, guardianApproval: event.target.checked })}
            className={`mt-1 size-5 shrink-0 accent-violet-700 ${focus}`} />
          {copy.guardian}
        </label>}
        <div className="relative grid justify-items-start">
          <input id={`${id}-file`} type="file" accept={PHOTO_TYPES.join(',')}
            aria-label={copy.file} aria-describedby={`${id}-hint`} onChange={choosePhoto} disabled={!permitted}
            className="peer sr-only" />
          <label htmlFor={`${id}-file`}
            className={`${secondary} inline-flex items-center peer-disabled:cursor-not-allowed peer-disabled:opacity-60 gap-2 text-sm peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-violet-700`}>
            <Camera aria-hidden="true" className="size-4 shrink-0" />
            {photo || candidates.length ? copy.replacePhoto : copy.file}
          </label>
        </div>
        <p id={`${id}-hint`} className="text-sm">{copy.fileHint}</p>
        {preview && <img src={preview} alt={copy.preview} className="h-28 max-w-full rounded-lg object-contain object-left rtl:object-right" />}
        <label className="grid gap-2 font-semibold">
          {copy.style}
          <select className={field} value={currentStyle} disabled={Boolean(lockedStyle)} onChange={event => {
            setStyle(event.target.value);
            setSelected(null);
            setCandidates([]);
            setError('');
          }}>
            {ART_STYLE_OPTIONS.map(option => <option key={option.value} value={option.value}>{isRTL ? option.he : option.en}</option>)}
          </select>
        </label>
        {lockedStyle && <p className="text-sm">{copy.bookStyle}</p>}
        <button type="button" ref={redoButton} onClick={generate} className={`${primary} justify-self-start`}
          disabled={!photo || !permitted}>
          {candidates.length ? copy.redo : copy.generate}
        </button>
      </fieldset>

      <p role="status" className="text-sm font-medium">
        {pending ? copy[pending] : candidates.length && !error ? copy.ready : ''}
      </p>
      {error && <p role="alert" className="font-medium text-red-800 dark:text-red-300">{copy[error]}</p>}
      {candidates.length > 0 && <>
        <fieldset className="grid grid-cols-2 gap-3 sm:grid-cols-4" disabled={Boolean(pending) || saveStarted}>
          <legend className="mb-2 font-semibold">{copy.versions}</legend>
          {candidates.map(candidate => (
            <label key={candidate.number} className={`min-w-0 cursor-pointer rounded-xl border-2 p-2 ${selected === candidate ? 'border-violet-700' : 'border-violet-200'}`}>
              <img src={`data:image/png;base64,${candidate.base64}`} alt="" className="aspect-square w-full rounded-md object-contain" />
              <span className="mt-2 flex min-h-8 items-center gap-2 text-sm">
                <input type="radio" name={`${id}-candidate`} checked={selected === candidate} ref={selected === candidate ? checkedDrawing : undefined}
                  onChange={() => setSelected(candidate)} className={`size-4 shrink-0 accent-violet-700 ${focus}`} />
                {copy.version} {candidate.number}
              </span>
            </label>
          ))}
        </fieldset>
        <div className="grid min-w-0 gap-3 sm:grid-cols-[1fr_8rem]">
          <label className="grid gap-2 font-semibold">{copy.name}
            <input className={field} value={name} onChange={event => setName(event.target.value)} maxLength={80} required disabled={saveStarted} aria-invalid={invalidName}
              aria-describedby={invalidName ? `${id}-invalid-name` : undefined} />
            {invalidName && <span id={`${id}-invalid-name`} className="text-sm text-red-800 dark:text-red-300">{copy.invalidName}</span>}
          </label>
          <label className="grid gap-2 font-semibold">{copy.age}
            <input className={field} dir="ltr" type="number" min="0" max="120"
              placeholder={selected?.subject === 'adult' ? '18' : '5'}
              value={age} onChange={event => setAge(event.target.value)} disabled={saveStarted} />
          </label>
        </div>
      </>}
      <div className="flex flex-wrap gap-2">
        {candidates.length > 0 && <button className={primary} disabled={Boolean(pending) || !validName}>{copy.save}</button>}
        <button type="button" className={secondary} disabled={pending === 'saving'} onClick={close}>{copy.close}</button>
      </div>
    </form>
  );
}

/**
 * @param {{
 *   ownerId?: string, draft?: object, bookStyle?: string, disabled?: boolean,
 *   onSaved?: (entity: any) => void, onOpenChange?: (open: boolean) => void,
 *   enabled?: boolean, draw?: typeof drawBookPhoto, save?: typeof saveBookPhoto
 * }} props
 */
export default function BookPhotoCharacter({
  ownerId, draft, bookStyle, onSaved, onOpenChange, disabled,
  enabled = import.meta.env.VITE_PHOTO_CHARACTER_ENABLED === 'true',
  draw = drawBookPhoto, save = saveBookPhoto,
}) {
  const { isRTL } = useI18n();
  const copy = bookPhotoCopy(isRTL);
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const trigger = useRef(null);
  const body = useId();

  if (!ownerId || !enabled) return null;

  function close() {
    setOpen(false);
    setSaving(false);
    onOpenChange?.(false);
    // The trigger can still be disabled in this event's render when a save just finished.
    requestAnimationFrame(() => trigger.current?.focus());
  }

  return (
    <section dir={isRTL ? 'rtl' : 'ltr'} className="my-4 min-w-0 rounded-2xl border border-violet-200 bg-violet-50 p-4 text-start text-violet-950 dark:border-violet-800 dark:bg-slate-900 dark:text-violet-100">
      <button type="button" ref={trigger} aria-expanded={open} aria-controls={body} aria-labelledby={`${body}-label`} aria-describedby={`${body}-intro`}
        disabled={disabled || saving} className={`flex w-full min-w-0 items-center gap-3 rounded-xl text-start disabled:opacity-60 ${focus}`}
        onClick={() => {
          if (open) close();
          else {
            setSaved(false);
            setOpen(true);
            onOpenChange?.(true);
          }
        }}>
        <span className="relative shrink-0">
          <img src="/images/spx/characters/child_self.webp" alt="" className="size-14 rounded-xl object-cover" />
          <Camera aria-hidden="true" className="absolute -bottom-1 -end-1 size-6 rounded-full bg-violet-700 p-1 text-white" />
        </span>
        <span className="min-w-0 flex-1">
          <span id={`${body}-label`} className="block font-semibold">{copy.title}</span>
          <span id={`${body}-intro`} className="mt-0.5 block text-sm leading-snug">{copy.intro}</span>
        </span>
        <Sparkles aria-hidden="true" className="size-5 shrink-0" />
      </button>
      <div id={body} hidden={!open}>
        {open && <PhotoForm key={ownerId} {...{ copy, isRTL, ownerId, draft, bookStyle, close, draw, save }} onSavingChange={setSaving}
          onSaved={entity => {
            setSaved(true);
            close();
            onSaved?.(entity);
          }} />}
      </div>
      {saved && <p role="status" className="mt-3 font-medium">{copy.saved}</p>}
    </section>
  );
}

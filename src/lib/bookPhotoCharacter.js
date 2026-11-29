import { User } from '@/entities/User';
import { Character } from '@/entities/Character';
import { moderateInput } from '@/utils/content-moderation';
import { base64ToFile } from './aiProvider';
import { getApiAuthHeaders } from './apiAuth';
import { PhotoError, photoToPngBase64, validatePhoto } from './photoToCharacter';
import { queryClientInstance } from './query-client';
import { supabase } from './supabaseClient';
import { imageProxyUrl } from './imageUrl';
import { cleanPhotoPng, hasPhotoPermission, PHOTO_CHARACTER_PURPOSE, photoStyle } from './photoCharacterProtocol';

const PHOTO_ILLUSTRATION_FOLDER = 'generated/photo-characters';

export async function drawBookPhoto(file, { style, consent, signal }, {
  auth = getApiAuthHeaders, encode = photoToPngBase64, request = fetch,
} = {}) {
  validatePhoto(file);
  if (!hasPhotoPermission(consent) || !photoStyle(style)) throw new PhotoError('consent');
  const headers = await auth();
  if (!headers.Authorization) throw new PhotoError('auth');
  signal?.throwIfAborted();

  let referenceImageBase64;
  try {
    referenceImageBase64 = cleanPhotoPng(await encode(file), undefined, 768);
    if (!referenceImageBase64) throw new Error();
  } catch {
    throw new PhotoError('format');
  }
  signal?.throwIfAborted();

  // Deliberately bypass the generic image client: it auto-uploads, and its
  // provider/model and dev-direct settings cannot be used for a real photo.
  const res = await request('/api/ai/generate', {
    method: 'POST',
    cache: 'no-store',
    headers: { ...headers, 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      purpose: PHOTO_CHARACTER_PURPOSE,
      style,
      subject: consent.subject,
      permission: consent.permission,
      guardianApproval: consent.subject === 'child' && consent.guardianApproval,
      referenceImageBase64,
    }),
  });

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const code = body?.code;
    throw new PhotoError(code === 'photo_unavailable' ? 'unavailable'
      : res.status === 401 ? 'auth'
      : res.status === 403 ? 'privacy'
      : res.status === 429 ? 'limited' : 'generationError');
  }
  const base64 = body?.mimeType === 'image/png' && cleanPhotoPng(body.base64, 4_000_000);
  if (!base64 || base64 === referenceImageBase64) throw new PhotoError('generationError');
  return { base64, style };
}

export function refreshBookPhotoCharacters(ownerId) {
  void queryClientInstance.invalidateQueries({ queryKey: ['characters', ownerId] });
}

export function bookPhotoName(value) {
  const name = moderateInput(value.trim(), 'name');
  return name.blocked ? '' : name.sanitized?.trim() || '';
}

async function uploadAcceptedDrawing(file, path) {
  const bucket = supabase.storage.from('sipurai-images');
  const { error } = await bucket.upload(path, file, {
    contentType: 'image/png',
    cacheControl: '31536000',
    upsert: false,
  });

  if (error) {
    // A network failure may happen after the insert. The private bucket's
    // owner-only read policy confirms that our stable object path exists.
    const existing = await bucket.exists(path);
    if (!existing.data) throw new PhotoError('saveError');
  }
  return imageProxyUrl(path);
}

/** Save only an accepted drawing. Keep the uploaded URL and insert ID through retry. */
export async function saveBookPhoto(candidate, { name, age, ownerId, draft, attempt }, {
  upload = uploadAcceptedDrawing, entity = Character, currentUser = () => User.me(),
} = {}) {
  const safeName = bookPhotoName(name);
  if (!safeName || !ownerId || !candidate || !photoStyle(candidate.style)
      || !Number.isInteger(age) || age < 0 || age > 120 || (draft?.created_by && draft.created_by !== ownerId)) throw new PhotoError('saveError');
  if ((await currentUser())?.id !== ownerId) throw new PhotoError('auth');
  if (!attempt.url) {
    const base64 = cleanPhotoPng(candidate.base64, 4_000_000);
    if (!base64) throw new PhotoError('saveError');
    const file = base64ToFile(base64, 'image/png', 'illustrated-character.png');
    attempt.path ??= `${PHOTO_ILLUSTRATION_FOLDER}/${crypto.randomUUID()}.png`;
    const url = await upload(file, attempt.path);
    if (!url?.startsWith(`/api/img?p=${encodeURIComponent(PHOTO_ILLUSTRATION_FOLDER + '/')}`)) throw new PhotoError('saveError');
    attempt.url = url;
  }

  const fields = {
    name: safeName,
    age,
    gender: draft?.gender || 'neutral',
    personality: draft?.personality || '',
    appearance: draft?.appearance || '',
    art_style: candidate.style,
    primary_image_url: attempt.url,
    created_by: ownerId,
  };
  if (draft?.id) return entity.update(draft.id, fields);

  attempt.id ??= crypto.randomUUID();
  try {
    return await entity.create({ ...fields, id: attempt.id });
  } catch (error) {
    // An insert can succeed while its response is lost. A retry uses the same
    // primary key, and can recover only our own saved result.
    const existing = await entity.get(attempt.id).catch(() => null);
    if (existing?.created_by === ownerId && existing.primary_image_url === attempt.url) return existing;
    throw error;
  }
}

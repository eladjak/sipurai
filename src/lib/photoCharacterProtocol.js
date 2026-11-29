import { ART_STYLE_OPTIONS } from '../utils/book-translations.js';

export const PHOTO_CHARACTER_PURPOSE = 'photo-character';
export const DEFAULT_PHOTO_STYLE = 'cartoon';
export const PHOTO_CHARACTER_MAX_BASE64 = 3_000_000;

export function photoStyle(style) {
  return ART_STYLE_OPTIONS.find(option => option.value === style);
}

/** @param {{subject?: string, permission?: boolean, guardianApproval?: boolean}} consent */
export function hasPhotoPermission({ subject, permission, guardianApproval } = {}) {
  return permission === true && (subject === 'adult' || (subject === 'child' && guardianApproval === true));
}

const pngSignature = '\x89PNG\r\n\x1a\n';
const imageChunks = new Set(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND']);

/** Keep the PNG image data and drop ancillary chunks, including EXIF/text/profile data. */
export function cleanPhotoPng(base64, maxLength = PHOTO_CHARACTER_MAX_BASE64, maxSide = 1024) {
  if (typeof base64 !== 'string' || base64.length > maxLength || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return null;
  let png;
  try { png = atob(base64); } catch { return null; }
  if (!png.startsWith(pngSignature)) return null;
  let result = pngSignature;
  let offset = pngSignature.length;
  let hasPixels = false;
  const uint32 = index => png.charCodeAt(index) * 0x1000000 + png.charCodeAt(index + 1) * 0x10000
    + png.charCodeAt(index + 2) * 0x100 + png.charCodeAt(index + 3);
  while (offset + 12 <= png.length) {
    const size = uint32(offset);
    const end = offset + 12 + size;
    const type = png.slice(offset + 4, offset + 8);
    if (end > png.length || (offset === 8 && (type !== 'IHDR' || size !== 13))) return null;
    if (type === 'IHDR') {
      const width = uint32(offset + 8);
      const height = uint32(offset + 12);
      if (offset !== 8 || !width || !height || Math.max(width, height) > maxSide) return null;
    }
    if (type === 'IDAT') hasPixels = true;
    if (imageChunks.has(type)) result += png.slice(offset, end);
    if (type === 'IEND') return size === 0 && hasPixels && end === png.length ? btoa(result) : null;
    offset = end;
  }
  return null;
}

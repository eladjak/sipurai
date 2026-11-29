// Synthetic one-pixel PNGs. No photograph or identifying data.
export const SOURCE = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aU2sAAAAASUVORK5CYII=';
export const DRAWING = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
export const STORAGE_URL = '/api/img?p=generated%2Fphoto-characters%2Ffixture.png';

export function withMetadata(base64) {
  const png = atob(base64);
  const sample = 'camera metadata';
  const chunk = '\0\0\0' + String.fromCharCode(sample.length) + 'tEXt' + sample + '\0\0\0\0';
  return btoa(png.slice(0, 33) + chunk + png.slice(33));
}

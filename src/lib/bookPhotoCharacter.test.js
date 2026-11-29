import { describe, expect, it, vi } from 'vitest';
import { DRAWING, SOURCE, STORAGE_URL, withMetadata } from '../test/book-photo-png';
import { drawBookPhoto, saveBookPhoto } from './bookPhotoCharacter';

const photo = new File(['source'], 'private-original.jpg', { type: 'image/jpeg' });
const currentUser = async () => ({ id: 'parent' });
const adult = { subject: 'adult', permission: true };
const response = (body, status = 200) => new Response(JSON.stringify(body), { status });
const drawOptions = { style: 'watercolor', consent: adult };

function doubles(result = response({ base64: DRAWING, mimeType: 'image/png' })) {
  return {
    auth: vi.fn(async () => ({ Authorization: 'Bearer test-session' })),
    encode: vi.fn(async () => withMetadata(SOURCE)),
    request: vi.fn(async () => result),
  };
}

describe('photo character client boundary', () => {
  it.each([
    { subject: 'adult' },
    { subject: 'child', permission: true, guardianApproval: false },
    { permission: true, guardianApproval: true },
  ])('rejects permission that is incomplete (%j)', async consent => {
    const mocked = doubles();
    await expect(drawBookPhoto(photo, { ...drawOptions, consent }, mocked)).rejects.toMatchObject({ code: 'consent' });
    expect(mocked.encode).not.toHaveBeenCalled();
    expect(mocked.request).not.toHaveBeenCalled();
  });

  it('requires a Clerk token before reading the photo for transfer', async () => {
    const mocked = doubles();
    mocked.auth.mockResolvedValueOnce({});
    await expect(drawBookPhoto(photo, drawOptions, mocked)).rejects.toMatchObject({ code: 'auth' });
    expect(mocked.encode).not.toHaveBeenCalled();
    expect(mocked.request).not.toHaveBeenCalled();
  });

  it('sends a metadata-free reference only to the purpose-specific, authenticated app endpoint', async () => {
    const mocked = doubles();
    const browserWrites = vi.spyOn(Storage.prototype, 'setItem');
    try {
      await expect(drawBookPhoto(photo, drawOptions, mocked)).resolves.toEqual({ base64: DRAWING, style: 'watercolor' });
      const [[url, init]] = mocked.request.mock.calls;
      expect(url).toBe('/api/ai/generate');
      expect(init.headers.Authorization).toBe('Bearer test-session');
      expect(init.cache).toBe('no-store');
      expect(JSON.parse(init.body)).toEqual({
        purpose: 'photo-character', style: 'watercolor', subject: 'adult',
        permission: true, guardianApproval: false, referenceImageBase64: SOURCE,
      });
      expect(browserWrites).not.toHaveBeenCalled();
    } finally {
      browserWrites.mockRestore();
    }
  });

  it.each([
    [503, { code: 'photo_unavailable', error: 'private provider text' }, 'unavailable'],
    [502, { error: 'private provider text' }, 'generationError'],
    [200, { mimeType: 'image/png', base64: SOURCE }, 'generationError'],
  ])('does not surface provider text or treat the original as output (%i)', async (status, payload, code) => {
    await expect(drawBookPhoto(photo, drawOptions, doubles(response(payload, status)))).rejects.toMatchObject({ message: code });
  });

  it('uploads only the selected PNG and retries the same entity insert without a second upload', async () => {
    const upload = vi.fn(async () => STORAGE_URL);
    const entity = { create: vi.fn(), get: vi.fn() };
    const dependencies = { upload, entity, currentUser };
    const attempt = {};
    const args = { name: 'Maya', age: 33, ownerId: 'parent', attempt };
    entity.create.mockRejectedValueOnce(new Error('connection lost')).mockImplementationOnce(async row => row);
    entity.get.mockRejectedValueOnce(new Error('temporary read failure'));
    const candidate = { base64: DRAWING, style: 'watercolor' };

    await expect(saveBookPhoto(candidate, args, dependencies)).rejects.toThrow('connection lost');
    const stored = await saveBookPhoto(candidate, args, dependencies);
    expect(upload).toHaveBeenCalledOnce();
    const [[file, path]] = upload.mock.calls;
    expect(path).toMatch(/^generated\/photo-characters\/[a-f0-9-]+\.png$/);
    expect(file.name).toBe('illustrated-character.png');
    const uploadedData = await new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(file);
    });
    expect(uploadedData).toBe(`data:image/png;base64,${DRAWING}`);
    expect(entity.create.mock.calls[0][0].id).toBe(stored.id);
    expect(stored).toMatchObject({ created_by: 'parent', name: 'Maya', age: 33, primary_image_url: STORAGE_URL, art_style: 'watercolor' });
  });


  it('retries the exact same storage object key after an interrupted upload', async () => {
    const upload = vi.fn().mockRejectedValueOnce(new Error('connection lost')).mockResolvedValueOnce(STORAGE_URL);
    const entity = { create: vi.fn(async row => row) };
    const dependencies = { upload, entity, currentUser };
    const args = { name: 'Maya', age: 33, ownerId: 'parent', attempt: {} };
    const candidate = { base64: DRAWING, style: 'watercolor' };
    await expect(saveBookPhoto(candidate, args, dependencies)).rejects.toThrow('connection lost');
    expect(entity.create).not.toHaveBeenCalled();
    await expect(saveBookPhoto(candidate, args, dependencies)).resolves.toMatchObject({ primary_image_url: STORAGE_URL });
    expect(upload.mock.calls[0][1]).toBe(upload.mock.calls[1][1]);
  });

  it('reuses an already-inserted row after a lost response and rejects an unrelated owner before upload', async () => {
    const upload = vi.fn(async () => STORAGE_URL);
    const expected = { id: 'character-id', created_by: 'parent', primary_image_url: STORAGE_URL };
    const entity = {
      create: vi.fn(async () => { throw new Error('response lost'); }),
      get: vi.fn(async () => expected),
    };
    const dependencies = { upload, entity, currentUser };
    const args = { name: 'Maya', age: 33, ownerId: 'parent', attempt: { id: expected.id } };
    const candidate = { base64: DRAWING, style: 'watercolor' };

    await expect(saveBookPhoto(candidate, { ...args, draft: { id: 'other', created_by: 'other' } }, dependencies)).rejects.toMatchObject({ code: 'saveError' });
    expect(upload).not.toHaveBeenCalled();
    await expect(saveBookPhoto(candidate, args, { ...dependencies, currentUser: async () => ({ id: 'other' }) }))
      .rejects.toMatchObject({ code: 'auth' });
    expect(upload).not.toHaveBeenCalled();
    await expect(saveBookPhoto(candidate, args, dependencies)).resolves.toBe(expected);
    expect(entity.create).toHaveBeenCalledOnce();
  });
});

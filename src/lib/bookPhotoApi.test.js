// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import handler from '../../api/ai/generate.js';
import { DRAWING, SOURCE, withMetadata } from '../test/book-photo-png.js';

const version = '2026-11-29';
const valid = {
  purpose: 'photo-character', style: 'watercolor', subject: 'child', permission: true,
  guardianApproval: true, referenceImageBase64: withMetadata(SOURCE),
};
let sequence = 0;
function setup(options = {}) {
  const env = {
    PHOTO_CHARACTER_ENABLED: 'true',
    PHOTO_CHARACTER_PROVIDER: 'openai',
    PHOTO_CHARACTER_OPENAI_API_KEY: 'test-placeholder',
    PHOTO_CHARACTER_APPROVED_POLICY_VERSION: version,
    FREE_QUOTA_ENFORCE: 'true',
    OPENAI_IMAGE_MODEL: 'unapproved-override',
  };
  const consentStore = { has: vi.fn(async () => true) };
  const store = { useCall: vi.fn(async () => ({ status: 'ok' })) };
  const photoFetch = vi.fn(async () => Response.json({ data: [{ b64_json: withMetadata(DRAWING) }] }));
  const res = {
    statusCode: 200,
    body: null,
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  const run = (body = valid) => handler({
    method: 'POST', headers: { 'x-forwarded-for': `fixture-${++sequence}`, 'x-book-key': 'untrusted' }, body,
  }, res, {
    auth: vi.fn(async () => ({ ok: true, payload: { sub: 'parent' } })),
    consentStore, store, photoFetch, photoPolicyVersion: version, ...options, env: { ...env, ...options.env },
  });
  return { run, res, consentStore, store, photoFetch };
}

describe('private photo-purpose API', () => {
  it.each([
    ['disabled feature', { env: { PHOTO_CHARACTER_ENABLED: undefined } }],
    ['disabled quota', { env: { FREE_QUOTA_ENFORCE: 'false' } }],
    ['unapproved provider', { env: { PHOTO_CHARACTER_PROVIDER: 'gemini' } }],
    ['missing dedicated credential', { env: { PHOTO_CHARACTER_OPENAI_API_KEY: undefined, OPENAI_API_KEY: 'generic' } }],
    ['current profile-only policy', { photoPolicyVersion: undefined, env: { PHOTO_CHARACTER_APPROVED_POLICY_VERSION: '2026-11-12' } }],
  ])('fails closed with %s', async (_label, options) => {
    const { run, res, photoFetch } = setup(options);
    await run();
    expect(res.statusCode).toBe(503);
    expect(res.body).toEqual({ code: 'photo_unavailable' });
    expect(photoFetch).not.toHaveBeenCalled();
  });

  it('requires a session and exact approved-version privacy acceptance', async () => {
    const anonymous = setup({ auth: async () => ({ ok: false }) });
    await anonymous.run();
    expect(anonymous.res.statusCode).toBe(401);
    expect(anonymous.photoFetch).not.toHaveBeenCalled();

    const withoutConsent = setup();
    withoutConsent.consentStore.has.mockResolvedValue(false);
    await withoutConsent.run();
    expect(withoutConsent.res.statusCode).toBe(403);
    expect(withoutConsent.consentStore.has).toHaveBeenCalledWith({ userId: 'parent', policyVersion: version });
    expect(withoutConsent.store.useCall).not.toHaveBeenCalled();
    expect(withoutConsent.photoFetch).not.toHaveBeenCalled();
  });

  it.each([
    { permission: false },
    { guardianApproval: false },
    { style: 'arbitrary prompt' },
    { provider: 'gemini' },
    { options: { provider: 'local' } },
    { referenceImageBase64: 'invalid' },
  ])('rejects invalid consent, reference, style, or caller override (%j)', async patch => {
    const { run, res, photoFetch } = setup();
    await run({ ...valid, ...patch });
    expect(res.statusCode).toBe(400);
    expect(photoFetch).not.toHaveBeenCalled();
  });

  it('gates the loose-call quota and sends only the metadata-free reference to the approved provider', async () => {
    const { run, res, store, photoFetch } = setup();
    vi.stubEnv('OPENAI_IMAGE_MODEL', 'unapproved-override');
    try {
      await run({ ...valid, subject: 'adult', guardianApproval: false });
    } finally {
      vi.unstubAllEnvs();
    }
    expect(store.useCall).toHaveBeenCalledWith(expect.objectContaining({ userId: 'parent', bookKey: '' }));
    const [[url, request]] = photoFetch.mock.calls;
    expect(url).toBe('https://api.openai.com/v1/images/edits');
    expect(request.body.get('model')).not.toBe('unapproved-override');
    const image = request.body.get('image');
    expect(image.type).toBe('image/png');
    expect(Buffer.from(await image.arrayBuffer()).toString('base64')).toBe(SOURCE);
    expect(request.body.get('prompt')).toContain('Watercolor Painting');
    expect(res.headers['Cache-Control']).toBe('no-store');
    expect(res.body).toEqual({ base64: DRAWING, mimeType: 'image/png' });
  });

  it('stops at the quota boundary', async () => {
    const { run, res, store, photoFetch } = setup();
    store.useCall.mockResolvedValueOnce({ status: 'loose_cap' });
    await run();
    expect(res.statusCode).toBe(429);
    expect(photoFetch).not.toHaveBeenCalled();
  });

  it('never echoes or logs provider error text and rejects an echoed original', async () => {
    const errorLog = vi.spyOn(console, 'error');
    const log = vi.spyOn(console, 'log');
    try {
      const { run, res, photoFetch } = setup();
      photoFetch.mockRejectedValueOnce(new Error(`provider includes photo: ${SOURCE}`));
      await run();
      expect(res.statusCode).toBe(502);
      expect(res.body).toEqual({ code: 'photo_failed' });
      photoFetch.mockResolvedValueOnce(Response.json({ data: [{ b64_json: SOURCE }] }));
      await run();
      expect(res.body).toEqual({ code: 'photo_failed' });
      expect(errorLog).not.toHaveBeenCalled();
      expect(log).not.toHaveBeenCalled();
    } finally {
      errorLog.mockRestore();
      log.mockRestore();
    }
  });
});

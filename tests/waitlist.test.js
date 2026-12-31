import { describe, it, expect, vi } from 'vitest';
import {
  CONFIRM_TTL_MS,
  RESEND_COOLDOWN_MS,
  WAITLIST_MESSAGES,
  buildConfirmationEmail,
  createMemoryRateLimiter,
  createMemoryWaitlistStore,
  extractClientIp,
  generateToken,
  hashClientIp,
  hashToken,
  isValidEmail,
  normalizeEmail,
  processWaitlistConfirm,
  processWaitlistSignup,
  processWaitlistUnsubscribe,
  sendResendEmail,
} from '../api/_lib/waitlist.js';
import signupHandler from '../api/waitlist/index.js';
import confirmHandler from '../api/waitlist/confirm.js';
import unsubscribeHandler from '../api/waitlist/unsubscribe.js';

function mkRes() {
  const r = { code: 200, body: null, headers: {}, ended: false };
  r.status = (c) => { r.code = c; return r; };
  r.json = (b) => { r.body = b; return r; };
  r.setHeader = (k, v) => { r.headers[k] = v; };
  r.end = () => { r.ended = true; return r; };
  return r;
}

describe('waitlist email validation & normalization', () => {
  it('normalizes whitespace and casing', () => {
    expect(normalizeEmail('  Parent.Name@Example.COM  ')).toBe('parent.name@example.com');
  });

  it('accepts valid synthetic addresses and rejects malformed ones', () => {
    expect(isValidEmail('parent@example.com')).toBe(true);
    expect(isValidEmail('mom+beta@sub.example.co.il')).toBe(true);
    expect(isValidEmail('')).toBe(false);
    expect(isValidEmail('not-an-email')).toBe(false);
    expect(isValidEmail('a@b')).toBe(false);
    expect(isValidEmail('a..b@example.com')).toBe(false);
    expect(isValidEmail('.lead@example.com')).toBe(false);
    expect(isValidEmail('user@-bad.example.com')).toBe(false);
    expect(isValidEmail('user@example.c')).toBe(false);
    expect(isValidEmail(`${'a'.repeat(65)}@example.com`)).toBe(false);
  });
});

describe('waitlist token generation & hashing', () => {
  it('generates 32-byte random tokens and stores only sha256 hex digests', () => {
    const t1 = generateToken(32);
    const t2 = generateToken(32);
    expect(t1).not.toBe(t2);
    expect(t1.length).toBeGreaterThanOrEqual(43);
    const h1 = hashToken(t1);
    expect(h1).toMatch(/^[a-f0-9]{64}$/);
    expect(h1).not.toContain(t1);
    expect(hashToken(t1)).toBe(h1);
  });
});

describe('waitlist rate limiting without raw IP storage', () => {
  it('limits requests per hashed IP and resets after window', () => {
    let clock = 1_700_000_000_000;
    const limiter = createMemoryRateLimiter({
      maxRequests: 3,
      windowMs: 60_000,
      now: () => clock,
    });
    const rawIp = '203.0.113.42';
    const ipHash = hashClientIp(rawIp, 'test-salt');
    expect(ipHash).toMatch(/^[a-f0-9]{64}$/);
    expect(ipHash).not.toContain(rawIp);

    expect(limiter.check(ipHash).allowed).toBe(true);
    expect(limiter.check(ipHash).allowed).toBe(true);
    expect(limiter.check(ipHash).allowed).toBe(true);
    const blocked = limiter.check(ipHash);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);

    // Ensure raw IP is never stored as a key
    for (const key of limiter._hits.keys()) {
      expect(key).not.toContain(rawIp);
    }

    clock += 61_000;
    expect(limiter.check(ipHash).allowed).toBe(true);
  });

  it('extracts first IP from x-forwarded-for', () => {
    expect(extractClientIp({ headers: { 'x-forwarded-for': '198.51.100.7, 10.0.0.1' } })).toBe('198.51.100.7');
  });
});

describe('waitlist double opt-in flow, duplicates, uniform response & hard-delete unsubscribe', () => {
  it('creates pending signup, sends RTL email with List-Unsubscribe, confirms, and hard-deletes on unsubscribe', async () => {
    let clock = Date.parse('2026-12-31T16:00:00.000Z');
    const store = createMemoryWaitlistStore();
    const sent = [];
    const sendEmail = vi.fn(async (payload) => { sent.push(payload); });
    const limiter = createMemoryRateLimiter({ maxRequests: 10, now: () => clock });

    let seq = 0;
    const tokenGenerator = () => `tok_${String(++seq).padStart(40, 'a')}`;

    const res1 = await processWaitlistSignup({
      body: { email: 'Parent@Example.COM', source: 'beta-page' },
      req: { headers: { 'x-forwarded-for': '198.51.100.1' } },
      store,
      sendEmail,
      rateLimiter: limiter,
      env: { WAITLIST_BASE_URL: 'https://www.sipurai.ai', WAITLIST_RATE_LIMIT_SALT: 's1' },
      now: () => clock,
      tokenGenerator,
    });

    expect(res1.http).toBe(200);
    expect(res1.body).toEqual({ ok: true, message: WAITLIST_MESSAGES.uniformSuccess });
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(store._rows).toHaveLength(1);

    const row = store._rows[0];
    expect(row.email).toBe('parent@example.com');
    expect(row.status).toBe('pending');
    expect(row.confirm_token_hash).toBe(hashToken(`tok_${'1'.padStart(40, 'a')}`));
    expect(row.unsubscribe_token_hash).toBe(hashToken(`tok_${'2'.padStart(40, 'a')}`));
    // Plaintext tokens are NOT stored in DB
    expect(row.confirm_token_hash).not.toContain('tok_');
    expect(row.unsubscribe_token_hash).not.toContain('tok_');

    // Verify email has RTL, confirm link, unsubscribe link, and List-Unsubscribe header
    expect(sent[0].html).toContain('dir="rtl"');
    expect(sent[0].html).toContain('/api/waitlist/confirm?token=');
    expect(sent[0].html).toContain('/api/waitlist/unsubscribe?token=');
    expect(sent[0].headers['List-Unsubscribe']).toContain('/api/waitlist/unsubscribe?token=');

    // Duplicate signup within 10-minute cooldown: uniform response, no extra email
    clock += 2 * 60 * 1000;
    const resDupSoon = await processWaitlistSignup({
      body: { email: 'parent@example.com' },
      req: { headers: { 'x-forwarded-for': '198.51.100.2' } },
      store,
      sendEmail,
      rateLimiter: limiter,
      env: { WAITLIST_RATE_LIMIT_SALT: 's1' },
      now: () => clock,
      tokenGenerator,
    });
    expect(resDupSoon.http).toBe(200);
    expect(resDupSoon.body).toEqual(res1.body);
    expect(sendEmail).toHaveBeenCalledTimes(1);

    // Duplicate signup AFTER 10-minute cooldown: rotates tokens & resends
    clock += RESEND_COOLDOWN_MS + 1000;
    const resDupLater = await processWaitlistSignup({
      body: { email: 'parent@example.com' },
      req: { headers: { 'x-forwarded-for': '198.51.100.3' } },
      store,
      sendEmail,
      rateLimiter: limiter,
      env: { WAITLIST_RATE_LIMIT_SALT: 's1' },
      now: () => clock,
      tokenGenerator,
    });
    expect(resDupLater.http).toBe(200);
    expect(resDupLater.body).toEqual(res1.body);
    expect(sendEmail).toHaveBeenCalledTimes(2);

    // Confirm with the newest token
    const latestConfirmToken = `tok_${'3'.padStart(40, 'a')}`;
    const latestUnsubToken = `tok_${'4'.padStart(40, 'a')}`;
    const conf = await processWaitlistConfirm({ store, token: latestConfirmToken, now: () => clock + 5000 });
    expect(conf).toEqual({ ok: true, state: 'confirmed' });
    expect(store._rows[0].status).toBe('confirmed');
    expect(store._rows[0].confirm_token_hash).toBeNull();

    // Confirmed email re-signup: uniform response, zero extra emails
    const resConfirmedDup = await processWaitlistSignup({
      body: { email: 'parent@example.com' },
      req: { headers: { 'x-forwarded-for': '198.51.100.4' } },
      store,
      sendEmail,
      rateLimiter: limiter,
      env: { WAITLIST_RATE_LIMIT_SALT: 's1' },
      now: () => clock + 10_000,
      tokenGenerator,
    });
    expect(resConfirmedDup.http).toBe(200);
    expect(resConfirmedDup.body).toEqual(res1.body);
    expect(sendEmail).toHaveBeenCalledTimes(2);

    // Unsubscribe = FULL HARD DELETE
    const unsub = await processWaitlistUnsubscribe({ store, token: latestUnsubToken });
    expect(unsub).toEqual({ ok: true, state: 'unsubscribed', deleted: true });
    expect(store._rows).toHaveLength(0);

    // Re-signing up after deletion starts fresh as pending with double opt-in
    const resRejoin = await processWaitlistSignup({
      body: { email: 'parent@example.com' },
      req: { headers: { 'x-forwarded-for': '198.51.100.5' } },
      store,
      sendEmail,
      rateLimiter: limiter,
      env: { WAITLIST_RATE_LIMIT_SALT: 's1' },
      now: () => clock + 20_000,
      tokenGenerator,
    });
    expect(resRejoin.http).toBe(200);
    expect(store._rows).toHaveLength(1);
    expect(store._rows[0].status).toBe('pending');
    expect(sendEmail).toHaveBeenCalledTimes(3);
  });

  it('rejects expired confirmation tokens after 48 hours', async () => {
    const start = Date.parse('2026-12-31T16:00:00.000Z');
    const store = createMemoryWaitlistStore();
    const token = generateToken(32);
    await store.insertPending({
      email: 'expired@example.com',
      confirmTokenHash: hashToken(token),
      confirmExpiresAt: new Date(start + CONFIRM_TTL_MS).toISOString(),
      unsubscribeTokenHash: hashToken(generateToken(32)),
      lastEmailSentAt: new Date(start).toISOString(),
    });

    const res = await processWaitlistConfirm({
      store,
      token,
      now: () => start + CONFIRM_TTL_MS + 1000,
    });
    expect(res).toEqual({ ok: false, state: 'expired' });
    expect(store._rows[0].status).toBe('pending');
  });

  it('silently accepts honeypot with uniform response without DB write or email', async () => {
    const store = createMemoryWaitlistStore();
    const sendEmail = vi.fn();
    const res = await processWaitlistSignup({
      body: { email: 'bot@example.com', website: 'https://spam.example.com' },
      req: { headers: { 'x-forwarded-for': '198.51.100.9' } },
      store,
      sendEmail,
      rateLimiter: createMemoryRateLimiter(),
      env: { RESEND_API_KEY: 're_test_dummy' },
    });
    expect(res.http).toBe(200);
    expect(res.body).toEqual({ ok: true, message: WAITLIST_MESSAGES.uniformSuccess });
    expect(store._rows).toHaveLength(0);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('fails closed (503) when RESEND_API_KEY is missing and does not store fake success', async () => {
    const store = createMemoryWaitlistStore();
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await processWaitlistSignup({
      body: { email: 'nokey@example.com' },
      req: { headers: { 'x-forwarded-for': '198.51.100.10' } },
      store,
      rateLimiter: createMemoryRateLimiter(),
      env: {},
    });
    errSpy.mockRestore();
    expect(res.http).toBe(503);
    expect(res.body.ok).toBe(false);
    expect(store._rows).toHaveLength(0);
  });

  it('rolls back newly inserted pending row if email send throws', async () => {
    const store = createMemoryWaitlistStore();
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await processWaitlistSignup({
      body: { email: 'failmail@example.com' },
      req: { headers: { 'x-forwarded-for': '198.51.100.11' } },
      store,
      sendEmail: async () => { throw new Error('Resend API error: HTTP 500'); },
      rateLimiter: createMemoryRateLimiter(),
      env: {},
    });
    errSpy.mockRestore();
    expect(res.http).toBe(503);
    expect(res.body.ok).toBe(false);
    expect(store._rows).toHaveLength(0);
  });
});

describe('waitlist HTTP handlers & Resend payload', () => {
  it('POST /api/waitlist fails closed (503) when Supabase env is missing', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = mkRes();
    await signupHandler(
      { method: 'POST', body: { email: 'test@example.com' }, headers: {} },
      res,
      { env: {} },
    );
    errSpy.mockRestore();
    expect(res.code).toBe(503);
    expect(res.body.ok).toBe(false);
  });

  it('GET /api/waitlist/confirm and unsubscribe redirect to designed state URLs', async () => {
    const store = createMemoryWaitlistStore();
    const cTok = generateToken(32);
    const uTok = generateToken(32);
    await store.insertPending({
      email: 'redirect@example.com',
      confirmTokenHash: hashToken(cTok),
      confirmExpiresAt: new Date(Date.now() + CONFIRM_TTL_MS).toISOString(),
      unsubscribeTokenHash: hashToken(uTok),
      lastEmailSentAt: new Date().toISOString(),
    });

    const resConfirm = mkRes();
    await confirmHandler({ method: 'GET', query: { token: cTok } }, resConfirm, { store });
    expect(resConfirm.code).toBe(302);
    expect(resConfirm.headers.Location).toBe('/waitlist/?state=confirmed');

    const resUnsub = mkRes();
    await unsubscribeHandler({ method: 'GET', query: { token: uTok } }, resUnsub, { store });
    expect(resUnsub.code).toBe(302);
    expect(resUnsub.headers.Location).toBe('/waitlist/?state=unsubscribed');
    expect(store._rows).toHaveLength(0);
  });

  it('sendResendEmail sends correct From, Reply-To, and List-Unsubscribe via mocked fetch', async () => {
    const calls = [];
    const fetchImpl = async (url, opts) => {
      calls.push({ url, opts });
      return { ok: true, status: 200 };
    };
    const msg = buildConfirmationEmail({
      baseUrl: 'https://www.sipurai.ai',
      confirmToken: 'c_tok_123',
      unsubscribeToken: 'u_tok_456',
    });
    await sendResendEmail({
      env: { RESEND_API_KEY: 're_mock_key' },
      fetchImpl,
      to: 'parent@example.com',
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
      headers: msg.headers,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://api.resend.com/emails');
    const body = JSON.parse(calls[0].opts.body);
    expect(body.from).toBe('סיפוראי <hello@sipurai.ai>');
    expect(body.reply_to).toBe('hello@sipurai.ai');
    expect(body.to).toEqual(['parent@example.com']);
    expect(body.headers['List-Unsubscribe']).toBe('<https://www.sipurai.ai/api/waitlist/unsubscribe?token=u_tok_456>');
  });
});

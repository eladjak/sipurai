import { describe, it, expect, vi } from 'vitest';
import {
  CONFIRM_TTL_MS,
  PENDING_PURGE_TTL_MS,
  RESEND_COOLDOWN_MS,
  WAITLIST_MESSAGES,
  buildConfirmationEmail,
  createMemoryRateLimiter,
  createMemoryWaitlistStore,
  deriveUnsubscribeToken,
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
import cleanupHandler from '../api/cron/waitlist-cleanup.js';

const TEST_ENV = {
  WAITLIST_BASE_URL: 'https://www.sipurai.ai',
  WAITLIST_RATE_LIMIT_SALT: 's1',
  WAITLIST_TOKEN_SECRET: 'test-token-secret-32-chars-minimum-ok',
};

function mkRes() {
  const r = { code: 200, body: null, html: null, headers: {}, ended: false };
  r.status = (c) => { r.code = c; return r; };
  r.json = (b) => { r.body = b; return r; };
  r.send = (h) => { r.html = h; r.ended = true; return r; };
  r.setHeader = (k, v) => { r.headers[k] = v; };
  r.end = (h) => { if (h !== undefined) r.html = h; r.ended = true; return r; };
  return r;
}

function extractTokenFromUrl(url) {
  return new URL(url).searchParams.get('token');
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

  it('derives deterministic HMAC unsubscribe token per record and fails closed without secret', () => {
    const a = deriveUnsubscribeToken('rec-1', TEST_ENV.WAITLIST_TOKEN_SECRET);
    const b = deriveUnsubscribeToken('rec-1', TEST_ENV.WAITLIST_TOKEN_SECRET);
    const c = deriveUnsubscribeToken('rec-2', TEST_ENV.WAITLIST_TOKEN_SECRET);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a.length).toBeGreaterThanOrEqual(43);
    expect(() => deriveUnsubscribeToken('rec-1', '')).toThrow(/WAITLIST_TOKEN_SECRET/);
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

describe('waitlist double opt-in flow, stable unsubscribe, uniform response & hard-delete', () => {
  it('creates pending signup, sends RTL email with visible body unsubscribe link, keeps stable unsubscribe token across resend, confirms, and hard-deletes', async () => {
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
      env: TEST_ENV,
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
    expect(row.last_email_sent_at).toBe(new Date(clock).toISOString());
    expect(row.confirm_token_hash).toBe(hashToken(`tok_${'1'.padStart(40, 'a')}`));
    expect(row.confirm_token_hash).not.toContain('tok_');

    // First confirmation email has RTL, confirm link, List-Unsubscribe header, AND visible unsubscribe link in HTML & text
    expect(sent[0].html).toContain('dir="rtl"');
    expect(sent[0].html).toContain('/api/waitlist/confirm?token=');
    expect(sent[0].html).toContain('להסרה מהרשימה:');
    expect(sent[0].html).toContain('/api/waitlist/unsubscribe?token=');
    expect(sent[0].text).toContain('להסרה מהרשימה:');
    expect(sent[0].text).toContain('/api/waitlist/unsubscribe?token=');
    expect(sent[0].headers['List-Unsubscribe']).toContain('/api/waitlist/unsubscribe?token=');
    expect(sent[0].headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');

    const firstUnsubUrl = sent[0].headers['List-Unsubscribe'].replace(/^<|>$/g, '');
    expect(sent[0].html).toContain(`href="${firstUnsubUrl}"`);
    expect(sent[0].text).toContain(`להסרה מהרשימה: ${firstUnsubUrl}`);
    const firstUnsubToken = extractTokenFromUrl(firstUnsubUrl);
    expect(row.unsubscribe_token_hash).toBe(hashToken(firstUnsubToken));

    // Duplicate signup within 10-minute cooldown: uniform response, no extra email
    clock += 2 * 60 * 1000;
    const resDupSoon = await processWaitlistSignup({
      body: { email: 'parent@example.com' },
      req: { headers: { 'x-forwarded-for': '198.51.100.2' } },
      store,
      sendEmail,
      rateLimiter: limiter,
      env: TEST_ENV,
      now: () => clock,
      tokenGenerator,
    });
    expect(resDupSoon.http).toBe(200);
    expect(resDupSoon.body).toEqual(res1.body);
    expect(sendEmail).toHaveBeenCalledTimes(1);

    // Duplicate signup AFTER 10-minute cooldown: rotates confirm token, keeps STABLE unsubscribe token
    clock += RESEND_COOLDOWN_MS + 1000;
    const resDupLater = await processWaitlistSignup({
      body: { email: 'parent@example.com' },
      req: { headers: { 'x-forwarded-for': '198.51.100.3' } },
      store,
      sendEmail,
      rateLimiter: limiter,
      env: TEST_ENV,
      now: () => clock,
      tokenGenerator,
    });
    expect(resDupLater.http).toBe(200);
    expect(resDupLater.body).toEqual(res1.body);
    expect(sendEmail).toHaveBeenCalledTimes(2);

    const secondUnsubUrl = sent[1].headers['List-Unsubscribe'].replace(/^<|>$/g, '');
    const secondUnsubToken = extractTokenFromUrl(secondUnsubUrl);
    expect(secondUnsubToken).toBe(firstUnsubToken);

    // Confirm with the newest confirm token
    const latestConfirmToken = `tok_${'2'.padStart(40, 'a')}`;
    const conf = await processWaitlistConfirm({ store, token: latestConfirmToken, now: () => clock + 5000 });
    expect(conf).toEqual({ ok: true, state: 'confirmed' });
    expect(store._rows[0].status).toBe('confirmed');

    // Second click on the same confirmation link still returns "confirmed", NOT error (QA #4)
    const confSecond = await processWaitlistConfirm({ store, token: latestConfirmToken, now: () => clock + 60_000 });
    expect(confSecond).toEqual({ ok: true, state: 'confirmed' });

    // Confirmed email re-signup: uniform response, zero extra emails
    const resConfirmedDup = await processWaitlistSignup({
      body: { email: 'parent@example.com' },
      req: { headers: { 'x-forwarded-for': '198.51.100.4' } },
      store,
      sendEmail,
      rateLimiter: limiter,
      env: TEST_ENV,
      now: () => clock + 10_000,
      tokenGenerator,
    });
    expect(resConfirmedDup.http).toBe(200);
    expect(resConfirmedDup.body).toEqual(res1.body);
    expect(sendEmail).toHaveBeenCalledTimes(2);

    // Unsubscribe using the FIRST email's unsubscribe link still hard-deletes the row (QA #2)
    const unsub = await processWaitlistUnsubscribe({ store, token: firstUnsubToken });
    expect(unsub).toEqual({ ok: true, state: 'unsubscribed', deleted: true, code: 'deleted' });
    expect(store._rows).toHaveLength(0);

    // Repeating unsubscribe when nothing exists does NOT claim success (QA #2)
    const unsubAgain = await processWaitlistUnsubscribe({ store, token: firstUnsubToken });
    expect(unsubAgain.ok).toBe(false);
    expect(unsubAgain.deleted).toBe(false);
    expect(unsubAgain.state).toBe('unsub-error');

    // Re-signing up after deletion starts fresh as pending with double opt-in
    const resRejoin = await processWaitlistSignup({
      body: { email: 'parent@example.com' },
      req: { headers: { 'x-forwarded-for': '198.51.100.5' } },
      store,
      sendEmail,
      rateLimiter: limiter,
      env: TEST_ENV,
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
      env: { ...TEST_ENV, RESEND_API_KEY: 're_test_dummy' },
    });
    expect(res.http).toBe(200);
    expect(res.body).toEqual({ ok: true, message: WAITLIST_MESSAGES.uniformSuccess });
    expect(store._rows).toHaveLength(0);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('fails closed (503) when WAITLIST_TOKEN_SECRET is missing', async () => {
    const store = createMemoryWaitlistStore();
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await processWaitlistSignup({
      body: { email: 'nosecret@example.com' },
      req: { headers: { 'x-forwarded-for': '198.51.100.10' } },
      store,
      sendEmail: vi.fn(),
      rateLimiter: createMemoryRateLimiter(),
      env: { RESEND_API_KEY: 're_test_dummy' },
    });
    errSpy.mockRestore();
    expect(res.http).toBe(503);
    expect(res.body.ok).toBe(false);
    expect(store._rows).toHaveLength(0);
  });

  it('fails closed (503) when RESEND_API_KEY is missing and does not store fake success', async () => {
    const store = createMemoryWaitlistStore();
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await processWaitlistSignup({
      body: { email: 'nokey@example.com' },
      req: { headers: { 'x-forwarded-for': '198.51.100.10' } },
      store,
      rateLimiter: createMemoryRateLimiter(),
      env: { WAITLIST_TOKEN_SECRET: TEST_ENV.WAITLIST_TOKEN_SECRET },
    });
    errSpy.mockRestore();
    expect(res.http).toBe(503);
    expect(res.body.ok).toBe(false);
    expect(store._rows).toHaveLength(0);
  });

  it('keeps new row pending on Resend failure, returns uniform response, logs error code only (no email/secret), and allows retry', async () => {
    let clock = Date.parse('2026-12-31T16:00:00.000Z');
    const store = createMemoryWaitlistStore();
    const confirmedRow = await store.insertPending({
      email: 'already-confirmed@example.com',
      confirmTokenHash: hashToken(generateToken(32)),
      confirmExpiresAt: new Date(clock + CONFIRM_TTL_MS).toISOString(),
      unsubscribeTokenHash: hashToken(generateToken(32)),
      lastEmailSentAt: new Date(clock - 3600_000).toISOString(),
    });
    await store.markConfirmed(confirmedRow.id, new Date(clock).toISOString());

    const logged = [];
    const errSpy = vi.spyOn(console, 'error').mockImplementation((...args) => {
      logged.push(args.join(' '));
    });
    let shouldFail = true;
    const sendEmail = vi.fn(async () => {
      if (shouldFail) {
        const err = new Error('Resend API error: HTTP 500 for failmail@example.com key=re_secret_do_not_log');
        err.code = 'resend_http_500';
        throw err;
      }
    });
    const limiter = createMemoryRateLimiter({ maxRequests: 10, now: () => clock });

    const resNew = await processWaitlistSignup({
      body: { email: 'failmail@example.com' },
      req: { headers: { 'x-forwarded-for': '198.51.100.11' } },
      store,
      sendEmail,
      rateLimiter: limiter,
      env: TEST_ENV,
      now: () => clock,
    });
    const resConfirmed = await processWaitlistSignup({
      body: { email: 'already-confirmed@example.com' },
      req: { headers: { 'x-forwarded-for': '198.51.100.12' } },
      store,
      sendEmail,
      rateLimiter: limiter,
      env: TEST_ENV,
      now: () => clock,
    });
    errSpy.mockRestore();

    expect(resNew.http).toBe(200);
    expect(resNew.body).toEqual(resConfirmed.body);
    expect(resNew.http).toBe(resConfirmed.http);

    // New row stays pending (NOT deleted) with lock cleared so it can be retried
    expect(store._rows).toHaveLength(2);
    const pendingRow = store._rows.find((r) => r.email === 'failmail@example.com');
    expect(pendingRow).toBeTruthy();
    expect(pendingRow.status).toBe('pending');
    expect(pendingRow.last_email_sent_at).toBeNull();
    expect(pendingRow.sending_started_at).toBeNull();

    // Error log contains ONLY the error code, never the email or any secret
    expect(logged.length).toBe(1);
    expect(logged[0]).toContain('resend_http_500');
    expect(logged[0]).not.toContain('failmail@example.com');
    expect(logged[0]).not.toContain('re_secret_do_not_log');

    // Retry after Resend recovers succeeds immediately
    shouldFail = false;
    clock += 5000;
    const retryRes = await processWaitlistSignup({
      body: { email: 'failmail@example.com' },
      req: { headers: { 'x-forwarded-for': '198.51.100.13' } },
      store,
      sendEmail,
      rateLimiter: limiter,
      env: TEST_ENV,
      now: () => clock,
    });
    expect(retryRes.http).toBe(200);
    expect(sendEmail).toHaveBeenCalledTimes(2);
    expect(store._rows.find((r) => r.email === 'failmail@example.com').last_email_sent_at).toBe(new Date(clock).toISOString());
  });

  it('updates last_email_sent_at ONLY after successful send so retry after failed resend actually sends (QA #3)', async () => {
    let clock = Date.parse('2026-12-31T16:00:00.000Z');
    const store = createMemoryWaitlistStore();
    const limiter = createMemoryRateLimiter({ maxRequests: 10, now: () => clock });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    let shouldFail = false;
    const sendEmail = vi.fn(async () => {
      if (shouldFail) throw new Error('Resend temporary 503');
    });

    await processWaitlistSignup({
      body: { email: 'retry@example.com' },
      req: { headers: { 'x-forwarded-for': '198.51.100.20' } },
      store,
      sendEmail,
      rateLimiter: limiter,
      env: TEST_ENV,
      now: () => clock,
    });
    expect(sendEmail).toHaveBeenCalledTimes(1);
    const firstSentAt = store._rows[0].last_email_sent_at;
    expect(firstSentAt).toBe(new Date(clock).toISOString());

    clock += RESEND_COOLDOWN_MS + 1000;
    shouldFail = true;
    const failedRes = await processWaitlistSignup({
      body: { email: 'retry@example.com' },
      req: { headers: { 'x-forwarded-for': '198.51.100.21' } },
      store,
      sendEmail,
      rateLimiter: limiter,
      env: TEST_ENV,
      now: () => clock,
    });
    expect(failedRes.http).toBe(200);
    expect(sendEmail).toHaveBeenCalledTimes(2);
    expect(store._rows[0].last_email_sent_at).toBe(firstSentAt);

    clock += 5000;
    shouldFail = false;
    await processWaitlistSignup({
      body: { email: 'retry@example.com' },
      req: { headers: { 'x-forwarded-for': '198.51.100.22' } },
      store,
      sendEmail,
      rateLimiter: limiter,
      env: TEST_ENV,
      now: () => clock,
    });
    errSpy.mockRestore();
    expect(sendEmail).toHaveBeenCalledTimes(3);
    expect(store._rows[0].last_email_sent_at).toBe(new Date(clock).toISOString());
  });

  it('enforces global daily email cap uniformly before email lookup (QA #6)', async () => {
    const clock = Date.parse('2026-12-31T16:00:00.000Z');
    const store = createMemoryWaitlistStore();
    const sendEmail = vi.fn(async () => {});
    const limiter = createMemoryRateLimiter({ maxRequests: 20, now: () => clock });
    const envWithCap = { ...TEST_ENV, WAITLIST_DAILY_EMAIL_CAP: '2' };

    for (const addr of ['a@example.com', 'b@example.com']) {
      const r = await processWaitlistSignup({
        body: { email: addr },
        req: { headers: { 'x-forwarded-for': '198.51.100.30' } },
        store,
        sendEmail,
        rateLimiter: limiter,
        env: envWithCap,
        now: () => clock,
      });
      expect(r.http).toBe(200);
    }
    expect(sendEmail).toHaveBeenCalledTimes(2);

    const blocked = await processWaitlistSignup({
      body: { email: 'c@example.com' },
      req: { headers: { 'x-forwarded-for': '198.51.100.31' } },
      store,
      sendEmail,
      rateLimiter: limiter,
      env: envWithCap,
      now: () => clock,
    });
    expect(blocked.http).toBe(429);
    expect(blocked.body.code).toBe('daily_cap_reached');
    expect(sendEmail).toHaveBeenCalledTimes(2);
  });

  it('daily cap counts repeated resends to the same address (not just unique rows)', async () => {
    let clock = Date.parse('2026-12-31T10:00:00.000Z');
    const store = createMemoryWaitlistStore();
    const sendEmail = vi.fn(async () => {});
    const limiter = createMemoryRateLimiter({ maxRequests: 50, now: () => clock });
    const envWithCap = { ...TEST_ENV, WAITLIST_DAILY_EMAIL_CAP: '3' };

    const results = [];
    for (let i = 0; i < 5; i += 1) {
      const r = await processWaitlistSignup({
        body: { email: 'repeat@example.com' },
        req: { headers: { 'x-forwarded-for': `198.51.100.${40 + i}` } },
        store,
        sendEmail,
        rateLimiter: limiter,
        env: envWithCap,
        now: () => clock,
      });
      results.push(r.http);
      clock += RESEND_COOLDOWN_MS + 60_000;
    }

    expect(results).toEqual([200, 200, 200, 429, 429]);
    expect(sendEmail).toHaveBeenCalledTimes(3);
  });

  it('daily cap atomically limits concurrent requests across different addresses', async () => {
    const clock = Date.parse('2026-12-31T16:00:00.000Z');
    const store = createMemoryWaitlistStore();
    const sendEmail = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 15));
    });
    const limiter = createMemoryRateLimiter({ maxRequests: 50, now: () => clock });
    const envWithCap = { ...TEST_ENV, WAITLIST_DAILY_EMAIL_CAP: '2' };

    const addrs = [
      'p1@example.com',
      'p2@example.com',
      'p3@example.com',
      'p4@example.com',
      'p5@example.com',
      'p6@example.com',
    ];
    const results = await Promise.all(
      addrs.map((addr, idx) =>
        processWaitlistSignup({
          body: { email: addr },
          req: { headers: { 'x-forwarded-for': `198.51.100.${60 + idx}` } },
          store,
          sendEmail,
          rateLimiter: limiter,
          env: envWithCap,
          now: () => clock,
        }),
      ),
    );

    const okCount = results.filter((r) => r.http === 200).length;
    const capCount = results.filter((r) => r.http === 429 && r.body.code === 'daily_cap_reached').length;
    expect(okCount).toBe(2);
    expect(capCount).toBe(4);
    expect(sendEmail).toHaveBeenCalledTimes(2);
  });

  it('prevents concurrent signups for the same new email from sending multiple emails or breaking the confirm token', async () => {
    const clock = Date.parse('2026-12-31T16:00:00.000Z');
    const store = createMemoryWaitlistStore();
    const sent = [];
    const sendEmail = vi.fn(async (payload) => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      sent.push(payload);
    });
    const limiter = createMemoryRateLimiter({ maxRequests: 50, now: () => clock });

    const results = await Promise.all(
      Array.from({ length: 5 }, (_, idx) =>
        processWaitlistSignup({
          body: { email: 'race-new@example.com' },
          req: { headers: { 'x-forwarded-for': `198.51.100.${80 + idx}` } },
          store,
          sendEmail,
          rateLimiter: limiter,
          env: TEST_ENV,
          now: () => clock,
        }),
      ),
    );

    expect(results.every((r) => r.http === 200)).toBe(true);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sent).toHaveLength(1);
    expect(store._rows).toHaveLength(1);

    const confirmMatch = sent[0].text.match(/https:\/\/www\.sipurai\.ai\/api\/waitlist\/confirm\?token=[^\s]+/);
    expect(confirmMatch).toBeTruthy();
    const confirmToken = extractTokenFromUrl(confirmMatch[0]);
    const conf = await processWaitlistConfirm({ store, token: confirmToken, now: () => clock + 5000 });
    expect(conf).toEqual({ ok: true, state: 'confirmed' });
  });

  it('prevents concurrent resends for the same pending email after cooldown from sending multiple emails or overwriting the token', async () => {
    let clock = Date.parse('2026-12-31T16:00:00.000Z');
    const store = createMemoryWaitlistStore();
    const sent = [];
    const sendEmail = vi.fn(async (payload) => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      sent.push(payload);
    });
    const limiter = createMemoryRateLimiter({ maxRequests: 50, now: () => clock });

    await processWaitlistSignup({
      body: { email: 'race-pending@example.com' },
      req: { headers: { 'x-forwarded-for': '198.51.100.90' } },
      store,
      sendEmail,
      rateLimiter: limiter,
      env: TEST_ENV,
      now: () => clock,
    });
    expect(sendEmail).toHaveBeenCalledTimes(1);

    clock += RESEND_COOLDOWN_MS + 1000;
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, idx) =>
        processWaitlistSignup({
          body: { email: 'race-pending@example.com' },
          req: { headers: { 'x-forwarded-for': `198.51.100.${91 + idx}` } },
          store,
          sendEmail,
          rateLimiter: limiter,
          env: TEST_ENV,
          now: () => clock,
        }),
      ),
    );

    expect(results.every((r) => r.http === 200)).toBe(true);
    expect(sendEmail).toHaveBeenCalledTimes(2);
    expect(sent).toHaveLength(2);

    const confirmMatch = sent[1].text.match(/https:\/\/www\.sipurai\.ai\/api\/waitlist\/confirm\?token=[^\s]+/);
    expect(confirmMatch).toBeTruthy();
    const confirmToken = extractTokenFromUrl(confirmMatch[0]);
    const conf = await processWaitlistConfirm({ store, token: confirmToken, now: () => clock + 5000 });
    expect(conf).toEqual({ ok: true, state: 'confirmed' });
  });
});

describe('waitlist HTTP handlers, scanner protection (QA #1), cron cleanup (QA #5) & Resend payload', () => {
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

  it('GET /confirm and GET /unsubscribe only render RTL confirmation pages without mutating DB; POST executes (QA #1)', async () => {
    const store = createMemoryWaitlistStore();
    const recordId = '11111111-1111-4111-8111-111111111111';
    const cTok = generateToken(32);
    const uTok = deriveUnsubscribeToken(recordId, TEST_ENV.WAITLIST_TOKEN_SECRET);
    await store.insertPending({
      id: recordId,
      email: 'scanner@example.com',
      confirmTokenHash: hashToken(cTok),
      confirmExpiresAt: new Date(Date.now() + CONFIRM_TTL_MS).toISOString(),
      unsubscribeTokenHash: hashToken(uTok),
      lastEmailSentAt: new Date().toISOString(),
    });

    // Simulate an email security scanner prefetching BOTH GET URLs in order
    const getConfirmRes = mkRes();
    await confirmHandler({ method: 'GET', query: { token: cTok } }, getConfirmRes, { store });
    expect(getConfirmRes.code).toBe(200);
    expect(getConfirmRes.headers['Content-Type']).toContain('text/html');
    expect(getConfirmRes.html).toContain('dir="rtl"');
    expect(getConfirmRes.html).toContain('method="POST"');
    expect(getConfirmRes.html).toContain('action="/api/waitlist/confirm"');
    expect(store._rows).toHaveLength(1);
    expect(store._rows[0].status).toBe('pending');

    const getUnsubRes = mkRes();
    await unsubscribeHandler({ method: 'GET', query: { token: uTok } }, getUnsubRes, { store });
    expect(getUnsubRes.code).toBe(200);
    expect(getUnsubRes.headers['Content-Type']).toContain('text/html');
    expect(getUnsubRes.html).toContain('dir="rtl"');
    expect(getUnsubRes.html).toContain('method="POST"');
    expect(getUnsubRes.html).toContain('action="/api/waitlist/unsubscribe"');
    expect(store._rows).toHaveLength(1);
    expect(store._rows[0].status).toBe('pending');

    // Real user submits the confirmation button (POST)
    const postConfirmRes = mkRes();
    await confirmHandler(
      { method: 'POST', body: { token: cTok, confirm: '1' }, headers: { accept: 'text/html' } },
      postConfirmRes,
      { store },
    );
    expect(postConfirmRes.code).toBe(303);
    expect(postConfirmRes.headers.Location).toBe('/waitlist/?state=confirmed');
    expect(store._rows[0].status).toBe('confirmed');

    // Second POST confirmation click still redirects to confirmed (QA #4)
    const postConfirmAgain = mkRes();
    await confirmHandler(
      { method: 'POST', body: { token: cTok, confirm: '1' }, headers: { accept: 'text/html' } },
      postConfirmAgain,
      { store },
    );
    expect(postConfirmAgain.code).toBe(303);
    expect(postConfirmAgain.headers.Location).toBe('/waitlist/?state=confirmed');

    // Real user clicks unsubscribe button (POST browser form)
    const postUnsubRes = mkRes();
    await unsubscribeHandler(
      { method: 'POST', body: { token: uTok, confirm: '1' }, headers: { accept: 'text/html' } },
      postUnsubRes,
      { store },
    );
    expect(postUnsubRes.code).toBe(303);
    expect(postUnsubRes.headers.Location).toBe('/waitlist/?state=unsubscribed');
    expect(store._rows).toHaveLength(0);

    // Repeating POST browser form after deletion redirects to unsub-error, NOT unsubscribed (QA #2)
    const postUnsubMissing = mkRes();
    await unsubscribeHandler(
      { method: 'POST', body: { token: uTok, confirm: '1' }, headers: { accept: 'text/html' } },
      postUnsubMissing,
      { store },
    );
    expect(postUnsubMissing.code).toBe(303);
    expect(postUnsubMissing.headers.Location).toBe('/waitlist/?state=unsub-error');
  });

  it('supports RFC 8058 List-Unsubscribe-Post one-click POST and returns 404 when not found', async () => {
    const store = createMemoryWaitlistStore();
    const recordId = '22222222-2222-4222-8222-222222222222';
    const uTok = deriveUnsubscribeToken(recordId, TEST_ENV.WAITLIST_TOKEN_SECRET);
    await store.insertPending({
      id: recordId,
      email: 'oneclick@example.com',
      confirmTokenHash: hashToken(generateToken(32)),
      confirmExpiresAt: new Date(Date.now() + CONFIRM_TTL_MS).toISOString(),
      unsubscribeTokenHash: hashToken(uTok),
      lastEmailSentAt: new Date().toISOString(),
    });

    const res1 = mkRes();
    await unsubscribeHandler(
      {
        method: 'POST',
        query: { token: uTok },
        body: 'List-Unsubscribe=One-Click',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
      },
      res1,
      { store },
    );
    expect(res1.code).toBe(200);
    expect(res1.body).toEqual({ ok: true, deleted: true });
    expect(store._rows).toHaveLength(0);

    const res2 = mkRes();
    await unsubscribeHandler(
      {
        method: 'POST',
        query: { token: uTok },
        body: 'List-Unsubscribe=One-Click',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
      },
      res2,
      { store },
    );
    expect(res2.code).toBe(404);
    expect(res2.body).toEqual({ ok: false, deleted: false });
  });

  it('cron /api/cron/waitlist-cleanup requires CRON_SECRET and purges only pending rows older than 30 days (QA #5)', async () => {
    const nowMs = Date.parse('2026-12-31T16:00:00.000Z');
    const store = createMemoryWaitlistStore();

    await store.insertPending({
      email: 'old-pending@example.com',
      confirmTokenHash: hashToken(generateToken(32)),
      confirmExpiresAt: new Date(nowMs - 29 * 86400_000).toISOString(),
      unsubscribeTokenHash: hashToken(generateToken(32)),
      createdAt: new Date(nowMs - PENDING_PURGE_TTL_MS - 86400_000).toISOString(),
    });
    await store.insertPending({
      email: 'fresh-pending@example.com',
      confirmTokenHash: hashToken(generateToken(32)),
      confirmExpiresAt: new Date(nowMs - 3 * 86400_000).toISOString(),
      unsubscribeTokenHash: hashToken(generateToken(32)),
      createdAt: new Date(nowMs - 5 * 86400_000).toISOString(),
    });
    const oldConfirmed = await store.insertPending({
      email: 'old-confirmed@example.com',
      confirmTokenHash: hashToken(generateToken(32)),
      confirmExpiresAt: new Date(nowMs - 43 * 86400_000).toISOString(),
      unsubscribeTokenHash: hashToken(generateToken(32)),
      createdAt: new Date(nowMs - 45 * 86400_000).toISOString(),
    });
    await store.markConfirmed(oldConfirmed.id, new Date(nowMs - 44 * 86400_000).toISOString());

    const unauth1 = mkRes();
    await cleanupHandler({ method: 'GET', headers: {} }, unauth1, { store, env: { CRON_SECRET: 'cron-s3cr3t' }, now: () => nowMs });
    expect(unauth1.code).toBe(401);

    const unauth2 = mkRes();
    await cleanupHandler({ method: 'GET', headers: { authorization: 'Bearer wrong' } }, unauth2, { store, env: { CRON_SECRET: 'cron-s3cr3t' }, now: () => nowMs });
    expect(unauth2.code).toBe(401);

    const unauth3 = mkRes();
    await cleanupHandler({ method: 'GET', headers: { authorization: 'Bearer cron-s3cr3t' } }, unauth3, { store, env: {}, now: () => nowMs });
    expect(unauth3.code).toBe(401);

    const okRes = mkRes();
    await cleanupHandler(
      { method: 'GET', headers: { authorization: 'Bearer cron-s3cr3t' } },
      okRes,
      { store, env: { CRON_SECRET: 'cron-s3cr3t' }, now: () => nowMs },
    );
    expect(okRes.code).toBe(200);
    expect(okRes.body.ok).toBe(true);
    expect(okRes.body.deleted).toBe(1);
    expect(store._rows.map((r) => r.email).sort()).toEqual(['fresh-pending@example.com', 'old-confirmed@example.com']);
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

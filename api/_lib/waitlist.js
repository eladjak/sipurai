/**
 * Sipurai Beta Waitlist — server-side double opt-in & hard-delete unsubscribe logic.
 *
 * Security & privacy invariants:
 * - Only parent email is stored (no raw IP, no name, no phone, no child details).
 * - Confirm & unsubscribe tokens are 32 random bytes, stored ONLY as SHA-256 hex digests.
 * - POST /api/waitlist always returns the exact same 200 response for new, pending,
 *   confirmed, and honeypot submissions so existence of an address is never leaked.
 * - Unsubscribe permanently deletes the row from waitlist_signups.
 * - Fails closed (503) if Supabase service-role credentials or RESEND_API_KEY are missing.
 * - Logs never contain email addresses, tokens, or API keys.
 */
import crypto from 'node:crypto';

export const CONFIRM_TTL_MS = 48 * 60 * 60 * 1000; // 48 hours
export const RESEND_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes
export const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
export const RATE_LIMIT_MAX_REQUESTS = 5;
export const DEFAULT_BASE_URL = 'https://www.sipurai.ai';
export const DEFAULT_FROM_EMAIL = 'סיפוראי <hello@sipurai.ai>';
export const DEFAULT_REPLY_TO = 'hello@sipurai.ai';

export const WAITLIST_MESSAGES = {
  uniformSuccess: 'שלחנו לכם מייל. לחצו על הקישור שבו כדי לאשר.',
  invalidEmail: 'כדאי לבדוק את כתובת המייל ולנסות שוב.',
  rateLimited: 'נשלחו יותר מדי בקשות בזמן קצר. נסו שוב בעוד כמה דקות.',
  unavailable: 'לא הצלחנו להשלים את ההרשמה כרגע. נסו שוב בעוד כמה דקות.',
  methodNotAllowed: 'שיטת הבקשה אינה נתמכת.',
};

const EPHEMERAL_SALT = crypto.randomBytes(32).toString('hex');
const ALLOWED_LOCALES = new Set(['he', 'en', 'yi']);

export function normalizeEmail(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase();
}

export function isValidEmail(raw) {
  const email = normalizeEmail(raw);
  if (email.length < 3 || email.length > 254) return false;
  if (/[\s\u0000-\u001f\u007f]/.test(email)) return false;
  const at = email.indexOf('@');
  if (at <= 0 || at !== email.lastIndexOf('@')) return false;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (local.length > 64 || domain.length < 3 || domain.length > 253) return false;
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false;
  if (domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) return false;
  if (!domain.includes('.')) return false;
  const labels = domain.split('.');
  if (labels.some((l) => !l || l.startsWith('-') || l.endsWith('-') || !/^[a-z0-9-]+$/i.test(l))) {
    return false;
  }
  const tld = labels[labels.length - 1];
  if (tld.length < 2 || !/^[a-z]{2,}$/i.test(tld)) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export function sanitizeSource(raw) {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 120);
  return cleaned || null;
}

export function sanitizeLocale(raw) {
  if (typeof raw === 'string' && ALLOWED_LOCALES.has(raw.trim().toLowerCase())) {
    return raw.trim().toLowerCase();
  }
  return 'he';
}

export function generateToken(byteLength = 32) {
  return crypto.randomBytes(byteLength).toString('base64url');
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export function isValidTokenFormat(token) {
  return typeof token === 'string' && /^[A-Za-z0-9_-]{32,128}$/.test(token);
}

export function extractClientIp(req) {
  const xff = req?.headers?.['x-forwarded-for'] || req?.headers?.['X-Forwarded-For'];
  if (typeof xff === 'string' && xff.trim()) return xff.split(',')[0].trim();
  const realIp = req?.headers?.['x-real-ip'] || req?.headers?.['X-Real-Ip'];
  if (typeof realIp === 'string' && realIp.trim()) return realIp.trim();
  if (req?.socket?.remoteAddress) return String(req.socket.remoteAddress);
  return 'unknown';
}

export function hashClientIp(ip, salt = process.env.WAITLIST_RATE_LIMIT_SALT || EPHEMERAL_SALT) {
  return crypto.createHmac('sha256', String(salt)).update(String(ip || 'unknown')).digest('hex');
}

export function createMemoryRateLimiter({
  maxRequests = RATE_LIMIT_MAX_REQUESTS,
  windowMs = RATE_LIMIT_WINDOW_MS,
  now = () => Date.now(),
} = {}) {
  const hits = new Map();
  function prune(current) {
    if (hits.size < 500) return;
    const cutoff = current - windowMs;
    for (const [key, timestamps] of hits.entries()) {
      const fresh = timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) hits.delete(key);
      else hits.set(key, fresh);
    }
  }
  return {
    _hits: hits,
    check(ipHash) {
      const current = now();
      prune(current);
      const cutoff = current - windowMs;
      const prev = (hits.get(ipHash) || []).filter((t) => t > cutoff);
      if (prev.length >= maxRequests) {
        hits.set(ipHash, prev);
        const retryAfterSeconds = Math.max(1, Math.ceil((prev[0] + windowMs - current) / 1000));
        return { allowed: false, remaining: 0, retryAfterSeconds };
      }
      prev.push(current);
      hits.set(ipHash, prev);
      return { allowed: true, remaining: Math.max(0, maxRequests - prev.length), retryAfterSeconds: 0 };
    },
  };
}

const defaultRateLimiter = createMemoryRateLimiter();

export function getBaseUrl(env = process.env) {
  const raw = env.WAITLIST_BASE_URL || env.PUBLIC_SITE_URL || DEFAULT_BASE_URL;
  return String(raw).trim().replace(/\/+$/, '');
}

export function buildConfirmationEmail({
  baseUrl = DEFAULT_BASE_URL,
  confirmToken,
  unsubscribeToken,
}) {
  const cleanBase = String(baseUrl).replace(/\/+$/, '');
  const confirmUrl = `${cleanBase}/api/waitlist/confirm?token=${encodeURIComponent(confirmToken)}`;
  const unsubscribeUrl = `${cleanBase}/api/waitlist/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`;

  const subject = 'אישור הצטרפות לרשימת ההמתנה של סיפוראי';

  const text = [
    'שלום,',
    '',
    'ביקשתם להצטרף לרשימת ההמתנה לבטא של סיפוראי.',
    'כדי לאשר את כתובת המייל ולהיכנס לרשימה, לחצו על הקישור:',
    confirmUrl,
    '',
    'הקישור בתוקף ל-48 שעות.',
    'אם לא ביקשתם להירשם, אפשר פשוט להתעלם מהמייל הזה או להסיר את הכתובת מיד:',
    unsubscribeUrl,
    '',
    'המייל ישמש רק לעדכונים על הבטא של סיפוראי. לשאלות או הסרה: hello@sipurai.ai',
    'סיפוראי',
  ].join('\n');

  const html = `<!doctype html>
<html lang="he" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${subject}</title>
</head>
<body style="margin:0;padding:0;background-color:#fffbf0;font-family:Rubik,Heebo,Arial,sans-serif;color:#231942;direction:rtl;text-align:right;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#fffbf0;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;background-color:#ffffff;border:1px solid #ece6f5;border-radius:24px;overflow:hidden;">
          <tr>
            <td style="background-color:#1e0b3a;padding:28px 32px;text-align:center;">
              <div style="font-size:26px;font-weight:700;color:#fef3c7;">סיפוראי</div>
              <div style="font-size:13px;color:#cdbef0;margin-top:4px;">רשימת ההמתנה לבטא</div>
            </td>
          </tr>
          <tr>
            <td style="padding:32px 28px 28px;direction:rtl;text-align:right;">
              <h1 style="margin:0 0 14px;font-size:22px;line-height:1.35;color:#231942;">עוד לחיצה אחת ואתם ברשימה</h1>
              <p style="margin:0 0 18px;font-size:16px;line-height:1.65;color:#5b5478;">
                שמחנו שביקשתם להצטרף לבטא של סיפוראי. כדי לאשר שכתובת המייל הזו באמת שלכם, לחצו על הכפתור למטה:
              </p>
              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:24px 0;">
                <tr>
                  <td align="center" style="border-radius:14px;background-color:#7c3aed;">
                    <a href="${confirmUrl}" target="_blank" rel="noopener noreferrer"
                       style="display:inline-block;padding:14px 28px;font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:14px;">
                      מאשרים הצטרפות לבטא
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 12px;font-size:13px;line-height:1.6;color:#6e6889;">
                הקישור בתוקף ל-48 שעות. אם הכפתור לא נפתח, העתיקו את הכתובת לדפדפן:
              </p>
              <p style="margin:0 0 22px;font-size:12px;line-height:1.5;color:#5b5478;word-break:break-all;direction:ltr;text-align:left;">
                <a href="${confirmUrl}" style="color:#6d28d9;text-decoration:underline;">${confirmUrl}</a>
              </p>
              <hr style="border:0;border-top:1px solid #ece6f5;margin:22px 0;">
              <p style="margin:0;font-size:12px;line-height:1.6;color:#6e6889;">
                המייל ישמש רק לעדכונים על הבטא של סיפוראי. לא ביקשתם להירשם? אפשר להתעלם מהמייל הזה או
                <a href="${unsubscribeUrl}" style="color:#6d28d9;text-decoration:underline;">להסיר את הכתובת מרשימת ההמתנה</a>
                בכל רגע, או לכתוב ל־<a href="mailto:hello@sipurai.ai" style="color:#6d28d9;text-decoration:underline;">hello@sipurai.ai</a>.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    subject,
    html,
    text,
    confirmUrl,
    unsubscribeUrl,
    headers: {
      'List-Unsubscribe': `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  };
}

export async function sendResendEmail({
  env = process.env,
  fetchImpl = globalThis.fetch,
  to,
  subject,
  html,
  text,
  headers,
}) {
  const apiKey = env.RESEND_API_KEY;
  if (!apiKey) {
    throw new Error('RESEND_API_KEY is not configured');
  }
  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch is not available');
  }
  const res = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: env.WAITLIST_FROM_EMAIL || DEFAULT_FROM_EMAIL,
      reply_to: env.WAITLIST_REPLY_TO || DEFAULT_REPLY_TO,
      to: [to],
      subject,
      html,
      text,
      headers,
    }),
  });
  if (!res.ok) {
    throw new Error(`Resend API error: HTTP ${res.status}`);
  }
  return { ok: true };
}

export function createMemoryWaitlistStore() {
  const rows = [];
  let seq = 1;
  return {
    _rows: rows,
    async findByEmail(email) {
      return rows.find((r) => r.email === email) || null;
    },
    async insertPending({
      email,
      confirmTokenHash,
      confirmExpiresAt,
      unsubscribeTokenHash,
      lastEmailSentAt,
      locale = 'he',
      source = null,
    }) {
      if (rows.some((r) => r.email === email)) {
        const err = new Error('duplicate email');
        err.code = '23505';
        throw err;
      }
      const row = {
        id: `mem-${seq++}`,
        email,
        status: 'pending',
        confirm_token_hash: confirmTokenHash,
        confirm_expires_at: confirmExpiresAt,
        unsubscribe_token_hash: unsubscribeTokenHash,
        last_email_sent_at: lastEmailSentAt,
        created_at: lastEmailSentAt,
        confirmed_at: null,
        locale,
        source,
      };
      rows.push(row);
      return { ...row };
    },
    async updatePendingTokens(id, { confirmTokenHash, confirmExpiresAt, unsubscribeTokenHash, lastEmailSentAt }) {
      const row = rows.find((r) => r.id === id && r.status === 'pending');
      if (!row) return null;
      row.confirm_token_hash = confirmTokenHash;
      row.confirm_expires_at = confirmExpiresAt;
      row.unsubscribe_token_hash = unsubscribeTokenHash;
      row.last_email_sent_at = lastEmailSentAt;
      return { ...row };
    },
    async deleteById(id) {
      const idx = rows.findIndex((r) => r.id === id);
      if (idx >= 0) {
        rows.splice(idx, 1);
        return true;
      }
      return false;
    },
    async findByConfirmTokenHash(hash) {
      return rows.find((r) => r.confirm_token_hash === hash) || null;
    },
    async markConfirmed(id, confirmedAt) {
      const row = rows.find((r) => r.id === id);
      if (!row) return null;
      row.status = 'confirmed';
      row.confirmed_at = confirmedAt;
      row.confirm_token_hash = null;
      row.confirm_expires_at = null;
      return { ...row };
    },
    async deleteByUnsubscribeTokenHash(hash) {
      const idx = rows.findIndex((r) => r.unsubscribe_token_hash === hash);
      if (idx >= 0) {
        rows.splice(idx, 1);
        return { deleted: true };
      }
      return { deleted: false };
    },
  };
}

export function createSupabaseWaitlistStore(db) {
  return {
    async findByEmail(email) {
      const { data, error } = await db
        .from('waitlist_signups')
        .select('*')
        .eq('email', email)
        .maybeSingle();
      if (error) throw new Error(`waitlist lookup failed: ${error.code || 'db_error'}`);
      return data || null;
    },
    async insertPending({
      email,
      confirmTokenHash,
      confirmExpiresAt,
      unsubscribeTokenHash,
      lastEmailSentAt,
      locale = 'he',
      source = null,
    }) {
      const { data, error } = await db
        .from('waitlist_signups')
        .insert({
          email,
          status: 'pending',
          confirm_token_hash: confirmTokenHash,
          confirm_expires_at: confirmExpiresAt,
          unsubscribe_token_hash: unsubscribeTokenHash,
          last_email_sent_at: lastEmailSentAt,
          locale,
          source,
        })
        .select('*')
        .single();
      if (error) {
        const err = new Error(`waitlist insert failed: ${error.code || 'db_error'}`);
        err.code = error.code;
        throw err;
      }
      return data;
    },
    async updatePendingTokens(id, { confirmTokenHash, confirmExpiresAt, unsubscribeTokenHash, lastEmailSentAt }) {
      const { data, error } = await db
        .from('waitlist_signups')
        .update({
          confirm_token_hash: confirmTokenHash,
          confirm_expires_at: confirmExpiresAt,
          unsubscribe_token_hash: unsubscribeTokenHash,
          last_email_sent_at: lastEmailSentAt,
        })
        .eq('id', id)
        .eq('status', 'pending')
        .select('*')
        .maybeSingle();
      if (error) throw new Error(`waitlist update failed: ${error.code || 'db_error'}`);
      return data || null;
    },
    async deleteById(id) {
      const { error } = await db.from('waitlist_signups').delete().eq('id', id);
      if (error) throw new Error(`waitlist rollback delete failed: ${error.code || 'db_error'}`);
      return true;
    },
    async findByConfirmTokenHash(hash) {
      const { data, error } = await db
        .from('waitlist_signups')
        .select('*')
        .eq('confirm_token_hash', hash)
        .maybeSingle();
      if (error) throw new Error(`waitlist confirm lookup failed: ${error.code || 'db_error'}`);
      return data || null;
    },
    async markConfirmed(id, confirmedAt) {
      const { data, error } = await db
        .from('waitlist_signups')
        .update({
          status: 'confirmed',
          confirmed_at: confirmedAt,
          confirm_token_hash: null,
          confirm_expires_at: null,
        })
        .eq('id', id)
        .select('*')
        .maybeSingle();
      if (error) throw new Error(`waitlist confirm update failed: ${error.code || 'db_error'}`);
      return data || null;
    },
    async deleteByUnsubscribeTokenHash(hash) {
      const { data, error } = await db
        .from('waitlist_signups')
        .delete()
        .eq('unsubscribe_token_hash', hash)
        .select('id');
      if (error) throw new Error(`waitlist unsubscribe delete failed: ${error.code || 'db_error'}`);
      return { deleted: Array.isArray(data) && data.length > 0 };
    },
  };
}

export async function defaultWaitlistStore(env = process.env) {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('supabase service role not configured');
  }
  const { createClient } = await import('@supabase/supabase-js');
  const db = createClient(url, key, { auth: { persistSession: false } });
  return createSupabaseWaitlistStore(db);
}

export async function processWaitlistSignup({
  body,
  req,
  store,
  sendEmail,
  rateLimiter = defaultRateLimiter,
  env = process.env,
  now = () => Date.now(),
  tokenGenerator = generateToken,
}) {
  const ipHash = hashClientIp(extractClientIp(req), env.WAITLIST_RATE_LIMIT_SALT || EPHEMERAL_SALT);
  const limit = rateLimiter.check(ipHash);
  if (!limit.allowed) {
    return {
      http: 429,
      headers: { 'Retry-After': String(limit.retryAfterSeconds) },
      body: { ok: false, code: 'rate_limited', message: WAITLIST_MESSAGES.rateLimited },
    };
  }

  // Honeypot: silently succeed with uniform response without touching storage or email.
  const honeypot = body?.website ?? body?.company ?? '';
  if (typeof honeypot === 'string' && honeypot.trim().length > 0) {
    return {
      http: 200,
      body: { ok: true, message: WAITLIST_MESSAGES.uniformSuccess },
    };
  }

  const email = normalizeEmail(body?.email);
  if (!isValidEmail(email)) {
    return {
      http: 400,
      body: { ok: false, code: 'invalid_email', message: WAITLIST_MESSAGES.invalidEmail },
    };
  }

  // Fail closed before writing if default Resend sender lacks RESEND_API_KEY.
  if (!sendEmail && !env.RESEND_API_KEY) {
    console.error('[waitlist] email sender not configured (RESEND_API_KEY missing)');
    return {
      http: 503,
      body: { ok: false, code: 'email_unavailable', message: WAITLIST_MESSAGES.unavailable },
    };
  }

  const mailer = sendEmail || ((payload) => sendResendEmail({ env, ...payload }));
  const currentMs = now();
  const currentIso = new Date(currentMs).toISOString();
  const expiresIso = new Date(currentMs + CONFIRM_TTL_MS).toISOString();
  const locale = sanitizeLocale(body?.locale);
  const source = sanitizeSource(body?.source);
  const baseUrl = getBaseUrl(env);

  let existing = await store.findByEmail(email);

  if (!existing) {
    const confirmToken = tokenGenerator(32);
    const unsubscribeToken = tokenGenerator(32);
    let inserted;
    try {
      inserted = await store.insertPending({
        email,
        confirmTokenHash: hashToken(confirmToken),
        confirmExpiresAt: expiresIso,
        unsubscribeTokenHash: hashToken(unsubscribeToken),
        lastEmailSentAt: currentIso,
        locale,
        source,
      });
    } catch (err) {
      if (err?.code === '23505') {
        existing = await store.findByEmail(email);
      } else {
        throw err;
      }
    }

    if (inserted) {
      const msg = buildConfirmationEmail({ baseUrl, confirmToken, unsubscribeToken });
      try {
        await mailer({ to: email, subject: msg.subject, html: msg.html, text: msg.text, headers: msg.headers });
      } catch (err) {
        console.error('[waitlist] confirmation email failed:', String(err?.message || 'send_error').slice(0, 80));
        try {
          await store.deleteById(inserted.id);
        } catch {
          console.error('[waitlist] rollback delete failed after email error');
        }
        return {
          http: 503,
          body: { ok: false, code: 'email_send_failed', message: WAITLIST_MESSAGES.unavailable },
        };
      }
      return {
        http: 200,
        body: { ok: true, message: WAITLIST_MESSAGES.uniformSuccess },
      };
    }
  }

  // Existing record: never reveal status to caller.
  if (existing?.status === 'confirmed') {
    return {
      http: 200,
      body: { ok: true, message: WAITLIST_MESSAGES.uniformSuccess },
    };
  }

  if (existing?.status === 'pending') {
    const lastSentMs = Date.parse(existing.last_email_sent_at || existing.created_at || 0);
    const expiresMs = Date.parse(existing.confirm_expires_at || 0);
    const isExpired = !Number.isFinite(expiresMs) || expiresMs <= currentMs;
    const withinCooldown = Number.isFinite(lastSentMs) && currentMs - lastSentMs < RESEND_COOLDOWN_MS;

    if (!withinCooldown || isExpired) {
      const confirmToken = tokenGenerator(32);
      const unsubscribeToken = tokenGenerator(32);
      const msg = buildConfirmationEmail({ baseUrl, confirmToken, unsubscribeToken });

      await store.updatePendingTokens(existing.id, {
        confirmTokenHash: hashToken(confirmToken),
        confirmExpiresAt: expiresIso,
        unsubscribeTokenHash: hashToken(unsubscribeToken),
        lastEmailSentAt: currentIso,
      });

      try {
        await mailer({ to: email, subject: msg.subject, html: msg.html, text: msg.text, headers: msg.headers });
      } catch (err) {
        console.error('[waitlist] resend confirmation email failed:', String(err?.message || 'send_error').slice(0, 80));
        return {
          http: 503,
          body: { ok: false, code: 'email_send_failed', message: WAITLIST_MESSAGES.unavailable },
        };
      }
    }
  }

  return {
    http: 200,
    body: { ok: true, message: WAITLIST_MESSAGES.uniformSuccess },
  };
}

export async function processWaitlistConfirm({ store, token, now = () => Date.now() }) {
  if (!isValidTokenFormat(token)) {
    return { ok: false, state: 'error' };
  }
  const row = await store.findByConfirmTokenHash(hashToken(token));
  if (!row) {
    return { ok: false, state: 'error' };
  }
  if (row.status === 'confirmed') {
    return { ok: true, state: 'confirmed' };
  }
  const expiresMs = Date.parse(row.confirm_expires_at || '');
  if (!Number.isFinite(expiresMs) || expiresMs <= now()) {
    return { ok: false, state: 'expired' };
  }
  await store.markConfirmed(row.id, new Date(now()).toISOString());
  return { ok: true, state: 'confirmed' };
}

export async function processWaitlistUnsubscribe({ store, token }) {
  if (!isValidTokenFormat(token)) {
    return { ok: false, state: 'error', deleted: false };
  }
  const { deleted } = await store.deleteByUnsubscribeTokenHash(hashToken(token));
  return { ok: true, state: 'unsubscribed', deleted };
}

export function getQueryToken(req) {
  if (typeof req?.query?.token === 'string') return req.query.token;
  if (typeof req?.url === 'string') {
    try {
      const u = new URL(req.url, 'http://localhost');
      return u.searchParams.get('token') || '';
    } catch {
      return '';
    }
  }
  return '';
}

export function redirectWaitlistState(res, state) {
  const safeState = encodeURIComponent(state);
  res.setHeader?.('Cache-Control', 'no-store');
  res.setHeader?.('Referrer-Policy', 'no-referrer');
  res.setHeader?.('Location', `/waitlist/?state=${safeState}`);
  return res.status(302).end();
}

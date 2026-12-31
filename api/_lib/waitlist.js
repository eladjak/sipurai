/**
 * Sipurai Beta Waitlist — server-side double opt-in & hard-delete unsubscribe logic.
 *
 * Security & privacy invariants:
 * - Only parent email is stored (no raw IP, no name, no phone, no child details).
 * - Confirm tokens are 32 random bytes; unsubscribe tokens are stable HMAC-SHA256
 *   derived from the record ID and WAITLIST_TOKEN_SECRET. Both are stored ONLY as
 *   SHA-256 hex digests (never plaintext).
 * - GET /api/waitlist/confirm and GET /api/waitlist/unsubscribe NEVER mutate state
 *   (safe against email link scanners / prefetchers); mutations happen only on POST.
 * - POST /api/waitlist returns the exact same 200 response for new, pending,
 *   confirmed, honeypot, and transient send-failure cases so existence of an address
 *   is never leaked.
 * - Unsubscribe permanently deletes the row from waitlist_signups and never claims
 *   success if no row was deleted.
 * - Fails closed (503) if Supabase service-role credentials, RESEND_API_KEY, or
 *   WAITLIST_TOKEN_SECRET are missing.
 * - Logs never contain email addresses, tokens, or secrets.
 */
import crypto from 'node:crypto';

export const CONFIRM_TTL_MS = 48 * 60 * 60 * 1000; // 48 hours
export const RESEND_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes
export const SEND_IN_FLIGHT_TTL_MS = 2 * 60 * 1000; // 2 minutes
export const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
export const RATE_LIMIT_MAX_REQUESTS = 5;
export const PENDING_PURGE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const DAILY_CAP_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 hours
export const DEFAULT_DAILY_EMAIL_CAP = 80;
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

export function getTokenSecret(env = process.env) {
  const secret = typeof env?.WAITLIST_TOKEN_SECRET === 'string' ? env.WAITLIST_TOKEN_SECRET.trim() : '';
  return secret || null;
}

export function deriveUnsubscribeToken(recordId, secret) {
  if (!secret || typeof secret !== 'string' || !secret.trim()) {
    throw new Error('WAITLIST_TOKEN_SECRET is not configured');
  }
  if (!recordId || typeof recordId !== 'string') {
    throw new Error('recordId is required to derive unsubscribe token');
  }
  return crypto
    .createHmac('sha256', secret.trim())
    .update(`waitlist:unsubscribe:${recordId}`)
    .digest('base64url');
}

export function isValidTokenFormat(token) {
  return typeof token === 'string' && /^[A-Za-z0-9_-]{32,128}$/.test(token);
}

export function getDailyEmailCap(env = process.env) {
  const raw = env?.WAITLIST_DAILY_EMAIL_CAP;
  if (raw === undefined || raw === null || raw === '') return DEFAULT_DAILY_EMAIL_CAP;
  const parsed = Number.parseInt(String(raw), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return DEFAULT_DAILY_EMAIL_CAP;
  return parsed;
}

export function getUtcDayKey(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

export function extractSafeErrorCode(err) {
  if (typeof err?.code === 'string' && /^[a-z0-9_:-]{1,48}$/i.test(err.code)) {
    return err.code;
  }
  if (Number.isInteger(err?.status) && err.status >= 100 && err.status <= 599) {
    return `http_${err.status}`;
  }
  const statusMatch = /\bHTTP\s+(\d{3})\b/i.exec(String(err?.message || ''));
  if (statusMatch) {
    return `resend_http_${statusMatch[1]}`;
  }
  return 'send_error';
}

export function verifyCronSecret(authHeader, secret) {
  if (!secret || typeof secret !== 'string') return false;
  const match = /^Bearer\s+(.+)$/i.exec(String(authHeader || ''));
  if (!match) return false;
  const provided = Buffer.from(match[1]);
  const expected = Buffer.from(secret);
  return provided.length === expected.length && crypto.timingSafeEqual(provided, expected);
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

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderActionConfirmationPage({
  title,
  eyebrow,
  heading,
  intro,
  hint,
  actionPath,
  buttonLabel,
  token,
  badgeVariant = 'badge-violet',
  badgeIconSvg,
  secondaryHref = '/',
  secondaryLabel = 'חזרה לאתר סיפוראי',
}) {
  const safeToken = escapeHtml(token);
  const safeAction = escapeHtml(actionPath);
  return `<!doctype html>
<html lang="he" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, noarchive">
  <title>${escapeHtml(title)}</title>
  <meta name="theme-color" content="#1e0b3a">
  <link rel="icon" type="image/svg+xml" href="/icons/storybook-favicon.svg">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&family=Rubik:wght@400;500;600;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/waitlist/style.css">
</head>
<body>
  <div class="sky-backdrop" aria-hidden="true">
    <span class="sparkle sparkle-1">✦</span>
    <span class="sparkle sparkle-2">✧</span>
    <span class="sparkle sparkle-3">✦</span>
    <span class="sparkle sparkle-4">✧</span>
    <div class="glow glow-top"></div>
    <div class="glow glow-bottom"></div>
  </div>

  <div class="page-shell">
    <header class="brand-header">
      <a href="/" class="brand-link" aria-label="חזרה לאתר סיפוראי">
        <img src="/images/brand/storybook-emblem.webp" alt="" class="brand-emblem" width="44" height="44">
        <img src="/images/brand/sipurai-he-light.svg" alt="סיפוראי" class="brand-wordmark" width="128" height="27">
      </a>
    </header>

    <main class="card">
      <div class="card-banner" aria-hidden="true">
        <div class="banner-stars">
          <span class="b-star b-star-1">✦</span>
          <span class="b-star b-star-2">✧</span>
          <span class="b-star b-star-3">✦</span>
        </div>
        <div class="banner-moon-book">
          <svg viewBox="0 0 120 76" width="120" height="76" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="88" cy="22" r="13" fill="#fcd34d" opacity="0.95"/>
            <circle cx="94" cy="19" r="11" fill="#231048"/>
            <path d="M60 44c-10-8-24-11-38-9l-7 24c16-2 31 0 45 9 14-9 29-11 45-9l-7-24c-14-2-28 1-38 9Z" fill="#fffbf0" stroke="#fcd34d" stroke-width="2.5" stroke-linejoin="round"/>
            <path d="M60 44v24" stroke="#d49d58" stroke-width="2.2" stroke-linecap="round"/>
            <path d="M31 44c7-1 14 0 21 4M89 44c-7-1-14 0-21 4" stroke="#d49d58" stroke-width="1.6" stroke-linecap="round" opacity="0.65"/>
            <circle cx="34" cy="22" r="2.2" fill="#fde38a"/>
            <circle cx="52" cy="14" r="1.6" fill="#cdbef0"/>
            <circle cx="67" cy="24" r="2" fill="#fcd34d"/>
          </svg>
        </div>
      </div>

      <div class="card-body">
        <section class="view is-active">
          <div class="state-badge ${escapeHtml(badgeVariant)}" aria-hidden="true">
            ${badgeIconSvg}
          </div>
          <p class="eyebrow">${escapeHtml(eyebrow)}</p>
          <h1>${escapeHtml(heading)}</h1>
          <p class="intro">${escapeHtml(intro)}</p>
          <p class="hint">${escapeHtml(hint)}</p>

          <form method="POST" action="${safeAction}" class="waitlist-form">
            <input type="hidden" name="token" value="${safeToken}">
            <input type="hidden" name="confirm" value="1">
            <button type="submit" class="btn-primary">
              <span class="btn-label">${escapeHtml(buttonLabel)}</span>
              <span class="btn-arrow" aria-hidden="true">←</span>
            </button>
          </form>

          <div class="actions">
            <a href="${escapeHtml(secondaryHref)}" class="btn-secondary">${escapeHtml(secondaryLabel)}</a>
          </div>
        </section>
      </div>
    </main>

    <footer class="page-footer">
      <p>חלומות קטנים. סיפורים גדולים.</p>
    </footer>
  </div>
</body>
</html>`;
}

export function renderConfirmActionPage(token) {
  return renderActionConfirmationPage({
    title: 'אישור הצטרפות לבטא של סיפוראי',
    eyebrow: 'בטא סגורה · סיפוראי',
    heading: 'לחיצה אחת להשלמת האישור',
    intro: 'כדי להבטיח שרק אתם מאשרים את כתובת המייל שלכם (ולא סורק קישורים אוטומטי), לחצו על הכפתור למטה.',
    hint: 'המייל ישמש רק לעדכונים על הבטא של סיפוראי, ואפשר להסיר את עצמכם בכל רגע.',
    actionPath: '/api/waitlist/confirm',
    buttonLabel: 'מאשרים הצטרפות לבטא',
    token,
    badgeVariant: 'badge-success',
    badgeIconSvg: `<svg viewBox="0 0 48 48" width="32" height="32" fill="none">
      <circle cx="24" cy="24" r="18" stroke="currentColor" stroke-width="2.6"/>
      <path d="M16 24.5l5.5 5.5 11-12" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
  });
}

export function renderUnsubscribeActionPage(token) {
  return renderActionConfirmationPage({
    title: 'הסרה מרשימת ההמתנה של סיפוראי',
    eyebrow: 'הסרה מרשימת ההמתנה · סיפוראי',
    heading: 'להסיר את הכתובת מהרשימה?',
    intro: 'לחיצה על הכפתור למטה תמחק לצמיתות את כתובת המייל שלכם מרשימת ההמתנה לבטא של סיפוראי.',
    hint: 'אם הגעתם לכאן בטעות, אפשר פשוט לסגור את הדף והכתובת תישאר ברשימה.',
    actionPath: '/api/waitlist/unsubscribe',
    buttonLabel: 'כן, להסיר אותי מהרשימה',
    token,
    badgeVariant: 'badge-neutral',
    badgeIconSvg: `<svg viewBox="0 0 48 48" width="32" height="32" fill="none">
      <circle cx="24" cy="24" r="18" stroke="currentColor" stroke-width="2.6"/>
      <path d="M17 24h14" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/>
    </svg>`,
  });
}

export function sendHtmlPage(res, html, status = 200) {
  res.setHeader?.('Content-Type', 'text/html; charset=utf-8');
  res.setHeader?.('Cache-Control', 'no-store');
  res.setHeader?.('Referrer-Policy', 'no-referrer');
  res.setHeader?.('X-Robots-Tag', 'noindex, noarchive');
  const s = res.status(status);
  if (typeof s.send === 'function') return s.send(html);
  return s.end(html);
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
    'אם לא ביקשתם להירשם, אפשר פשוט להתעלם מהמייל הזה — הכתובת לא תיכנס לרשימה ללא אישור.',
    '',
    `להסרה מהרשימה: ${unsubscribeUrl}`,
    '',
    'המייל ישמש רק לעדכונים על הבטא של סיפוראי. לשאלות: hello@sipurai.ai',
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
              <p style="margin:0 0 10px;font-size:12px;line-height:1.6;color:#6e6889;">
                המייל ישמש רק לעדכונים על הבטא של סיפוראי. לא ביקשתם להירשם? אפשר פשוט להתעלם מהמייל הזה — הכתובת לא תיכנס לרשימה ללא אישור. לשאלות: <a href="mailto:hello@sipurai.ai" style="color:#6d28d9;text-decoration:underline;">hello@sipurai.ai</a>.
              </p>
              <p style="margin:0;font-size:12px;line-height:1.6;color:#6e6889;">
                להסרה מהרשימה: <a href="${unsubscribeUrl}" target="_blank" rel="noopener noreferrer" style="color:#6d28d9;text-decoration:underline;word-break:break-all;">${unsubscribeUrl}</a>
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
    const err = new Error(`Resend API error: HTTP ${res.status}`);
    err.code = `resend_http_${res.status}`;
    err.status = res.status;
    throw err;
  }
  return { ok: true };
}

export function createMemoryWaitlistStore() {
  const rows = [];
  const dailyCounts = new Map();
  return {
    _rows: rows,
    _dailyCounts: dailyCounts,
    async findByEmail(email) {
      const row = rows.find((r) => r.email === email);
      return row ? { ...row } : null;
    },
    async insertPending({
      id,
      email,
      confirmTokenHash,
      confirmExpiresAt,
      unsubscribeTokenHash,
      lastEmailSentAt = null,
      sendingStartedAt = null,
      createdAt,
      locale = 'he',
      source = null,
    }) {
      if (rows.some((r) => r.email === email)) {
        const err = new Error('duplicate email');
        err.code = '23505';
        throw err;
      }
      const row = {
        id: id || crypto.randomUUID(),
        email,
        status: 'pending',
        confirm_token_hash: confirmTokenHash,
        confirm_expires_at: confirmExpiresAt,
        unsubscribe_token_hash: unsubscribeTokenHash,
        last_email_sent_at: lastEmailSentAt,
        sending_started_at: sendingStartedAt,
        created_at: createdAt || lastEmailSentAt || new Date().toISOString(),
        confirmed_at: null,
        locale,
        source,
      };
      rows.push(row);
      return { ...row };
    },
    async claimPendingSend(
      id,
      {
        confirmTokenHash,
        confirmExpiresAt,
        sendingStartedAt,
        cooldownCutoffIso,
        lockCutoffIso,
        currentIso,
      },
    ) {
      const row = rows.find((r) => r.id === id && r.status === 'pending');
      if (!row) return false;
      const lockCutoffMs = Date.parse(lockCutoffIso);
      const cooldownCutoffMs = Date.parse(cooldownCutoffIso);
      const nowMs = Date.parse(currentIso);
      const inFlightMs = row.sending_started_at ? Date.parse(row.sending_started_at) : NaN;
      if (Number.isFinite(inFlightMs) && inFlightMs > lockCutoffMs) {
        return false;
      }
      const lastSentMs = row.last_email_sent_at ? Date.parse(row.last_email_sent_at) : NaN;
      const expiresMs = row.confirm_expires_at ? Date.parse(row.confirm_expires_at) : NaN;
      const eligible =
        !Number.isFinite(lastSentMs)
        || lastSentMs <= cooldownCutoffMs
        || !Number.isFinite(expiresMs)
        || expiresMs <= nowMs;
      if (!eligible) return false;
      row.confirm_token_hash = confirmTokenHash;
      row.confirm_expires_at = confirmExpiresAt;
      row.sending_started_at = sendingStartedAt;
      return true;
    },
    async releasePendingSend(id, { confirmTokenHash, confirmExpiresAt }) {
      const row = rows.find((r) => r.id === id && r.status === 'pending');
      if (!row) return null;
      row.confirm_token_hash = confirmTokenHash;
      row.confirm_expires_at = confirmExpiresAt;
      row.sending_started_at = null;
      return { ...row };
    },
    async clearSendInFlight(id) {
      const row = rows.find((r) => r.id === id);
      if (!row) return null;
      row.sending_started_at = null;
      return { ...row };
    },
    async markEmailSent(id, lastEmailSentAt) {
      const row = rows.find((r) => r.id === id);
      if (!row) return null;
      row.last_email_sent_at = lastEmailSentAt;
      row.sending_started_at = null;
      return { ...row };
    },
    async getDailyEmailCount(dayUtc) {
      return dailyCounts.get(dayUtc) || 0;
    },
    async claimDailyEmailSlot(dayUtc, cap) {
      const current = dailyCounts.get(dayUtc) || 0;
      if (current >= cap) return false;
      dailyCounts.set(dayUtc, current + 1);
      return true;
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
      // Keep confirm_token_hash so a second click on the confirm link still shows "confirmed".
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
    async deleteExpiredPending(cutoffIso) {
      const cutoffMs = Date.parse(cutoffIso);
      if (!Number.isFinite(cutoffMs)) return { deleted: 0 };
      let deleted = 0;
      for (let i = rows.length - 1; i >= 0; i -= 1) {
        const r = rows[i];
        if (r.status === 'pending' && Date.parse(r.created_at) < cutoffMs) {
          rows.splice(i, 1);
          deleted += 1;
        }
      }
      return { deleted };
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
      id,
      email,
      confirmTokenHash,
      confirmExpiresAt,
      unsubscribeTokenHash,
      lastEmailSentAt = null,
      sendingStartedAt = null,
      locale = 'he',
      source = null,
    }) {
      const payload = {
        email,
        status: 'pending',
        confirm_token_hash: confirmTokenHash,
        confirm_expires_at: confirmExpiresAt,
        unsubscribe_token_hash: unsubscribeTokenHash,
        last_email_sent_at: lastEmailSentAt,
        sending_started_at: sendingStartedAt,
        locale,
        source,
      };
      if (id) payload.id = id;
      const { data, error } = await db
        .from('waitlist_signups')
        .insert(payload)
        .select('*')
        .single();
      if (error) {
        const err = new Error(`waitlist insert failed: ${error.code || 'db_error'}`);
        err.code = error.code;
        throw err;
      }
      return data;
    },
    async claimPendingSend(
      id,
      {
        confirmTokenHash,
        confirmExpiresAt,
        sendingStartedAt,
        cooldownCutoffIso,
        lockCutoffIso,
        currentIso,
      },
    ) {
      const { data, error } = await db.rpc('waitlist_claim_pending_send', {
        p_id: id,
        p_confirm_token_hash: confirmTokenHash,
        p_confirm_expires_at: confirmExpiresAt,
        p_now: sendingStartedAt || currentIso,
        p_cooldown_cutoff: cooldownCutoffIso,
        p_lock_cutoff: lockCutoffIso,
      });
      if (error) throw new Error(`waitlist claim pending send failed: ${error.code || 'db_error'}`);
      return data === true;
    },
    async releasePendingSend(id, { confirmTokenHash, confirmExpiresAt }) {
      const { data, error } = await db
        .from('waitlist_signups')
        .update({
          confirm_token_hash: confirmTokenHash,
          confirm_expires_at: confirmExpiresAt,
          sending_started_at: null,
        })
        .eq('id', id)
        .eq('status', 'pending')
        .select('*')
        .maybeSingle();
      if (error) throw new Error(`waitlist release pending send failed: ${error.code || 'db_error'}`);
      return data || null;
    },
    async clearSendInFlight(id) {
      const { data, error } = await db
        .from('waitlist_signups')
        .update({ sending_started_at: null })
        .eq('id', id)
        .select('*')
        .maybeSingle();
      if (error) throw new Error(`waitlist clear send lock failed: ${error.code || 'db_error'}`);
      return data || null;
    },
    async markEmailSent(id, lastEmailSentAt) {
      const { data, error } = await db
        .from('waitlist_signups')
        .update({ last_email_sent_at: lastEmailSentAt, sending_started_at: null })
        .eq('id', id)
        .select('*')
        .maybeSingle();
      if (error) throw new Error(`waitlist sent-time update failed: ${error.code || 'db_error'}`);
      return data || null;
    },
    async getDailyEmailCount(dayUtc) {
      const { data, error } = await db
        .from('waitlist_daily_email_counts')
        .select('sent_count')
        .eq('day_utc', dayUtc)
        .maybeSingle();
      if (error) throw new Error(`waitlist daily count failed: ${error.code || 'db_error'}`);
      return typeof data?.sent_count === 'number' ? data.sent_count : 0;
    },
    async claimDailyEmailSlot(dayUtc, cap) {
      const { data, error } = await db.rpc('waitlist_claim_daily_email_slot', {
        p_day: dayUtc,
        p_cap: cap,
      });
      if (error) throw new Error(`waitlist daily slot claim failed: ${error.code || 'db_error'}`);
      return data === true;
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
    async deleteExpiredPending(cutoffIso) {
      const { data, error } = await db
        .from('waitlist_signups')
        .delete()
        .eq('status', 'pending')
        .lt('created_at', cutoffIso)
        .select('id');
      if (error) throw new Error(`waitlist cleanup delete failed: ${error.code || 'db_error'}`);
      return { deleted: Array.isArray(data) ? data.length : 0 };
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

  // Fail closed BEFORE looking up the email if required secrets are missing.
  const tokenSecret = getTokenSecret(env);
  if (!tokenSecret) {
    console.error('[waitlist] WAITLIST_TOKEN_SECRET is not configured');
    return {
      http: 503,
      body: { ok: false, code: 'service_unavailable', message: WAITLIST_MESSAGES.unavailable },
    };
  }

  if (!sendEmail && !env.RESEND_API_KEY) {
    console.error('[waitlist] email sender not configured (RESEND_API_KEY missing)');
    return {
      http: 503,
      body: { ok: false, code: 'email_unavailable', message: WAITLIST_MESSAGES.unavailable },
    };
  }

  const currentMs = now();
  const currentIso = new Date(currentMs).toISOString();
  const dailyCap = getDailyEmailCap(env);
  const dayUtc = getUtcDayKey(currentMs);

  // Global daily email cap pre-check BEFORE email lookup so existence is never leaked.
  if (typeof store.getDailyEmailCount === 'function') {
    const sentToday = await store.getDailyEmailCount(dayUtc);
    if (sentToday >= dailyCap) {
      return {
        http: 429,
        headers: { 'Retry-After': '3600' },
        body: { ok: false, code: 'daily_cap_reached', message: WAITLIST_MESSAGES.rateLimited },
      };
    }
  }

  const mailer = sendEmail || ((payload) => sendResendEmail({ env, ...payload }));
  const expiresIso = new Date(currentMs + CONFIRM_TTL_MS).toISOString();
  const locale = sanitizeLocale(body?.locale);
  const source = sanitizeSource(body?.source);
  const baseUrl = getBaseUrl(env);

  let existing = await store.findByEmail(email);

  if (!existing) {
    const recordId = crypto.randomUUID();
    const confirmToken = tokenGenerator(32);
    const unsubscribeToken = deriveUnsubscribeToken(recordId, tokenSecret);
    let inserted;
    try {
      inserted = await store.insertPending({
        id: recordId,
        email,
        confirmTokenHash: hashToken(confirmToken),
        confirmExpiresAt: expiresIso,
        unsubscribeTokenHash: hashToken(unsubscribeToken),
        lastEmailSentAt: null,
        sendingStartedAt: currentIso,
        createdAt: currentIso,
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
      if (typeof store.claimDailyEmailSlot === 'function') {
        const slotClaimed = await store.claimDailyEmailSlot(dayUtc, dailyCap);
        if (!slotClaimed) {
          try {
            await store.clearSendInFlight?.(inserted.id);
          } catch {
            console.error('[waitlist] clear_send_lock_failed');
          }
          return {
            http: 429,
            headers: { 'Retry-After': '3600' },
            body: { ok: false, code: 'daily_cap_reached', message: WAITLIST_MESSAGES.rateLimited },
          };
        }
      }

      const msg = buildConfirmationEmail({ baseUrl, confirmToken, unsubscribeToken });
      try {
        await mailer({ to: email, subject: msg.subject, html: msg.html, text: msg.text, headers: msg.headers });
        await store.markEmailSent(inserted.id, currentIso);
      } catch (err) {
        // Log error code only (never email, token, or secret); keep row pending so resend works.
        console.error('[waitlist] confirmation_email_failed', extractSafeErrorCode(err));
        try {
          await store.clearSendInFlight?.(inserted.id);
        } catch {
          console.error('[waitlist] clear_send_lock_failed');
        }
        // Return the same uniform 200 response so send failures never reveal address existence.
        return {
          http: 200,
          body: { ok: true, message: WAITLIST_MESSAGES.uniformSuccess },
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
    const lastSentMs = existing.last_email_sent_at ? Date.parse(existing.last_email_sent_at) : NaN;
    const sendingStartedMs = existing.sending_started_at ? Date.parse(existing.sending_started_at) : NaN;
    const expiresMs = Date.parse(existing.confirm_expires_at || 0);
    const isExpired = !Number.isFinite(expiresMs) || expiresMs <= currentMs;
    const withinCooldown = Number.isFinite(lastSentMs) && currentMs - lastSentMs < RESEND_COOLDOWN_MS;
    const isInFlight = Number.isFinite(sendingStartedMs) && currentMs - sendingStartedMs < SEND_IN_FLIGHT_TTL_MS;

    if (!isInFlight && (!withinCooldown || isExpired)) {
      const confirmToken = tokenGenerator(32);
      const unsubscribeToken = deriveUnsubscribeToken(existing.id, tokenSecret);
      const prevConfirmHash = existing.confirm_token_hash;
      const prevExpiresAt = existing.confirm_expires_at;
      const cooldownCutoffIso = new Date(currentMs - RESEND_COOLDOWN_MS).toISOString();
      const lockCutoffIso = new Date(currentMs - SEND_IN_FLIGHT_TTL_MS).toISOString();

      const claimedSend = await store.claimPendingSend(existing.id, {
        confirmTokenHash: hashToken(confirmToken),
        confirmExpiresAt: expiresIso,
        sendingStartedAt: currentIso,
        cooldownCutoffIso,
        lockCutoffIso,
        currentIso,
      });

      if (!claimedSend) {
        return {
          http: 200,
          body: { ok: true, message: WAITLIST_MESSAGES.uniformSuccess },
        };
      }

      if (typeof store.claimDailyEmailSlot === 'function') {
        const slotClaimed = await store.claimDailyEmailSlot(dayUtc, dailyCap);
        if (!slotClaimed) {
          try {
            await store.releasePendingSend(existing.id, {
              confirmTokenHash: prevConfirmHash,
              confirmExpiresAt: prevExpiresAt,
            });
          } catch {
            console.error('[waitlist] release_pending_send_failed');
          }
          return {
            http: 429,
            headers: { 'Retry-After': '3600' },
            body: { ok: false, code: 'daily_cap_reached', message: WAITLIST_MESSAGES.rateLimited },
          };
        }
      }

      const msg = buildConfirmationEmail({ baseUrl, confirmToken, unsubscribeToken });
      try {
        await mailer({ to: email, subject: msg.subject, html: msg.html, text: msg.text, headers: msg.headers });
        await store.markEmailSent(existing.id, currentIso);
      } catch (err) {
        // Log error code only (never email, token, or secret).
        console.error('[waitlist] resend_confirmation_email_failed', extractSafeErrorCode(err));
        try {
          await store.releasePendingSend(existing.id, {
            confirmTokenHash: prevConfirmHash,
            confirmExpiresAt: prevExpiresAt,
          });
        } catch {
          console.error('[waitlist] release_pending_send_failed');
        }
        // Return the same uniform 200 response so send failures never reveal address existence.
        return {
          http: 200,
          body: { ok: true, message: WAITLIST_MESSAGES.uniformSuccess },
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
    return { ok: false, state: 'unsub-error', deleted: false, code: 'invalid_token' };
  }
  const { deleted } = await store.deleteByUnsubscribeTokenHash(hashToken(token));
  if (!deleted) {
    return { ok: false, state: 'unsub-error', deleted: false, code: 'not_found' };
  }
  return { ok: true, state: 'unsubscribed', deleted: true, code: 'deleted' };
}

export async function processWaitlistCleanup({ store, now = () => Date.now() }) {
  const cutoffIso = new Date(now() - PENDING_PURGE_TTL_MS).toISOString();
  const { deleted } = await store.deleteExpiredPending(cutoffIso);
  return { ok: true, deleted, cutoffIso };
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

export function parseRequestBody(req) {
  const raw = req?.body;
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return {};
    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
      } catch {
        return {};
      }
    }
    try {
      return Object.fromEntries(new URLSearchParams(trimmed).entries());
    } catch {
      return {};
    }
  }
  return {};
}

export function redirectWaitlistState(res, state, status = 302) {
  const safeState = encodeURIComponent(state);
  res.setHeader?.('Cache-Control', 'no-store');
  res.setHeader?.('Referrer-Policy', 'no-referrer');
  res.setHeader?.('Location', `/waitlist/?state=${safeState}`);
  return res.status(status).end();
}

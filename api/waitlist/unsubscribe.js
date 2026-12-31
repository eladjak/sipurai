// GET /api/waitlist/unsubscribe?token=...  — renders confirmation button page (no deletion, safe for email scanners).
// POST /api/waitlist/unsubscribe           — permanently deletes the waitlist signup row (supports browser form & RFC 8058 one-click).
import {
  defaultWaitlistStore,
  getQueryToken,
  isValidTokenFormat,
  parseRequestBody,
  processWaitlistUnsubscribe,
  redirectWaitlistState,
  renderUnsubscribeActionPage,
  sendHtmlPage,
} from '../_lib/waitlist.js';

export default async function handler(req, res, overrides = {}) {
  res.setHeader?.('Cache-Control', 'no-store');
  res.setHeader?.('Referrer-Policy', 'no-referrer');

  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader?.('Allow', 'GET, POST');
    return res.status(405).end();
  }

  if (req.method === 'GET') {
    const token = getQueryToken(req);
    if (!isValidTokenFormat(token)) {
      return redirectWaitlistState(res, 'unsub-error', 302);
    }
    return sendHtmlPage(res, renderUnsubscribeActionPage(token), 200);
  }

  const bodyObj = parseRequestBody(req);
  const token = (typeof bodyObj.token === 'string' && bodyObj.token) || getQueryToken(req);
  const isOneClick =
    bodyObj['List-Unsubscribe'] === 'One-Click' ||
    (typeof req.body === 'string' && req.body.includes('List-Unsubscribe=One-Click'));
  const accept = String(req.headers?.accept || req.headers?.Accept || '');
  const isBrowserForm = !isOneClick && (bodyObj.confirm === '1' || accept.includes('text/html'));

  const env = overrides.env || process.env;
  try {
    const store = overrides.store || (await defaultWaitlistStore(env));
    const result = await processWaitlistUnsubscribe({ store, token });
    if (isBrowserForm) {
      return redirectWaitlistState(res, result.state, 303);
    }
    const status = result.ok ? 200 : (result.code === 'not_found' ? 404 : 400);
    return res.status(status).json({ ok: result.ok, deleted: result.deleted });
  } catch (err) {
    console.error('[waitlist/unsubscribe] failed closed:', String(err?.message || 'error').slice(0, 80));
    if (isBrowserForm) {
      return redirectWaitlistState(res, 'unsub-error', 303);
    }
    return res.status(503).json({ ok: false });
  }
}

// GET /api/waitlist/confirm?token=...  — renders confirmation button page (no mutation, safe for email scanners).
// POST /api/waitlist/confirm           — confirms a pending beta waitlist signup and redirects to state page.
import {
  defaultWaitlistStore,
  getQueryToken,
  isValidTokenFormat,
  parseRequestBody,
  processWaitlistConfirm,
  redirectWaitlistState,
  renderConfirmActionPage,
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
      return redirectWaitlistState(res, 'error', 302);
    }
    return sendHtmlPage(res, renderConfirmActionPage(token), 200);
  }

  const bodyObj = parseRequestBody(req);
  const token = (typeof bodyObj.token === 'string' && bodyObj.token) || getQueryToken(req);
  const env = overrides.env || process.env;
  try {
    const store = overrides.store || (await defaultWaitlistStore(env));
    const result = await processWaitlistConfirm({ store, token, now: overrides.now });
    return redirectWaitlistState(res, result.state, 303);
  } catch (err) {
    console.error('[waitlist/confirm] failed closed:', String(err?.message || 'error').slice(0, 80));
    return redirectWaitlistState(res, 'error', 303);
  }
}

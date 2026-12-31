// GET/POST /api/waitlist/unsubscribe?token=... — permanently deletes the waitlist signup row.
import {
  defaultWaitlistStore,
  getQueryToken,
  processWaitlistUnsubscribe,
  redirectWaitlistState,
} from '../_lib/waitlist.js';

export default async function handler(req, res, overrides = {}) {
  res.setHeader?.('Cache-Control', 'no-store');
  res.setHeader?.('Referrer-Policy', 'no-referrer');

  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader?.('Allow', 'GET, POST');
    return res.status(405).end();
  }

  const token = getQueryToken(req) || (typeof req.body?.token === 'string' ? req.body.token : '');
  const env = overrides.env || process.env;
  try {
    const store = overrides.store || (await defaultWaitlistStore(env));
    const result = await processWaitlistUnsubscribe({ store, token });
    if (req.method === 'POST') {
      return res.status(result.ok ? 200 : 400).json({ ok: result.ok });
    }
    return redirectWaitlistState(res, result.state);
  } catch (err) {
    console.error('[waitlist/unsubscribe] failed closed:', String(err?.message || 'error').slice(0, 80));
    if (req.method === 'POST') {
      return res.status(503).json({ ok: false });
    }
    return redirectWaitlistState(res, 'error');
  }
}

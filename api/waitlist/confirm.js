// GET /api/waitlist/confirm?token=... — confirms a pending beta waitlist signup.
import {
  defaultWaitlistStore,
  getQueryToken,
  processWaitlistConfirm,
  redirectWaitlistState,
} from '../_lib/waitlist.js';

export default async function handler(req, res, overrides = {}) {
  res.setHeader?.('Cache-Control', 'no-store');
  res.setHeader?.('Referrer-Policy', 'no-referrer');

  if (req.method !== 'GET') {
    res.setHeader?.('Allow', 'GET');
    return res.status(405).end();
  }

  const token = getQueryToken(req);
  const env = overrides.env || process.env;
  try {
    const store = overrides.store || (await defaultWaitlistStore(env));
    const result = await processWaitlistConfirm({ store, token, now: overrides.now });
    return redirectWaitlistState(res, result.state);
  } catch (err) {
    console.error('[waitlist/confirm] failed closed:', String(err?.message || 'error').slice(0, 80));
    return redirectWaitlistState(res, 'error');
  }
}

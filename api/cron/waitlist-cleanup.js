// Daily cron (see vercel.json) — purges pending waitlist signups older than 30 days.
// Protected by Bearer CRON_SECRET (fail closed).
import {
  defaultWaitlistStore,
  processWaitlistCleanup,
  verifyCronSecret,
} from '../_lib/waitlist.js';

export default async function handler(req, res, overrides = {}) {
  res.setHeader?.('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader?.('Allow', 'GET, POST');
    return res.status(405).json({ ok: false, code: 'method_not_allowed' });
  }

  const env = overrides.env || process.env;
  const authHeader = req.headers?.authorization || req.headers?.Authorization;
  if (!verifyCronSecret(authHeader, env.CRON_SECRET)) {
    return res.status(401).json({ ok: false, code: 'unauthorized' });
  }

  try {
    const store = overrides.store || (await defaultWaitlistStore(env));
    const result = await processWaitlistCleanup({ store, now: overrides.now });
    return res.status(200).json(result);
  } catch (err) {
    console.error('[cron/waitlist-cleanup] failed closed:', String(err?.message || 'error').slice(0, 80));
    return res.status(503).json({ ok: false, code: 'service_unavailable' });
  }
}

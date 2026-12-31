// POST /api/waitlist — double opt-in beta waitlist signup.
import {
  WAITLIST_MESSAGES,
  defaultWaitlistStore,
  processWaitlistSignup,
} from '../_lib/waitlist.js';

export default async function handler(req, res, overrides = {}) {
  res.setHeader?.('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader?.('Allow', 'POST');
    return res.status(405).json({
      ok: false,
      code: 'method_not_allowed',
      message: WAITLIST_MESSAGES.methodNotAllowed,
    });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({
        ok: false,
        code: 'invalid_json',
        message: WAITLIST_MESSAGES.invalidEmail,
      });
    }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({
      ok: false,
      code: 'invalid_body',
      message: WAITLIST_MESSAGES.invalidEmail,
    });
  }

  const env = overrides.env || process.env;
  try {
    const store = overrides.store || (await defaultWaitlistStore(env));
    const result = await processWaitlistSignup({
      body,
      req,
      store,
      sendEmail: overrides.sendEmail,
      rateLimiter: overrides.rateLimiter,
      env,
      now: overrides.now,
      tokenGenerator: overrides.tokenGenerator,
    });
    if (result.headers) {
      for (const [k, v] of Object.entries(result.headers)) {
        res.setHeader?.(k, v);
      }
    }
    return res.status(result.http).json(result.body);
  } catch (err) {
    console.error('[waitlist] failed closed:', String(err?.message || 'error').slice(0, 80));
    return res.status(503).json({
      ok: false,
      code: 'service_unavailable',
      message: WAITLIST_MESSAGES.unavailable,
    });
  }
}

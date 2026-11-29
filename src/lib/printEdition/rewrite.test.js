// @vitest-environment node
import { generateKeyPairSync, sign } from 'node:crypto';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { setApiTokenGetter } from '@/lib/apiAuth';
import { suggestEditionMatter } from './rewrite';
import generate from '../../../api/ai/generate.js';
import { createMemoryConsentStore, recordConsent } from '../../../api/_lib/consent.js';
import { CURRENT_POLICY_VERSION } from '../../../api/_lib/policyVersion.js';

vi.mock('@/lib/supabaseClient', () => ({ uploadFileToSupabase: vi.fn() }));

const issuer = 'https://clerk.print-test.invalid';
const origin = 'https://sipurai.ai';
const userId = 'user_print_test';
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const kid = 'print-edition-test';
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');

function authToken() {
  const body = `${encode({ alg: 'RS256', kid })}.${encode({ iss: issuer, sub: userId, azp: origin, exp: Math.floor(Date.now() / 1000) + 60 })}`;
  return `${body}.${sign('RSA-SHA256', Buffer.from(body), privateKey).toString('base64url')}`;
}

let upstream;
let consentStore;
beforeEach(async () => {
  vi.stubEnv('VITE_GEMINI_API_KEY', '');
  vi.stubEnv('GEMINI_API_KEY', 'fixture-only');
  vi.stubEnv('CLERK_ISSUER', issuer);
  vi.stubEnv('CLERK_JWKS_URL', `${issuer}/.well-known/jwks.json`);
  vi.stubEnv('CLERK_AUTHORIZED_PARTIES', origin);
  consentStore = createMemoryConsentStore();
  await recordConsent({ store: consentStore, userId, userAgent: 'fixture', body: {
    policyVersion: CURRENT_POLICY_VERSION,
    items: { guardian_18: true, privacy_children_abroad: true, terms: true },
    locale: 'he',
  } });
  setApiTokenGetter(async () => authToken());
  upstream = vi.fn();
  vi.stubGlobal('fetch', async (url, request) => {
    if (String(url) === `${issuer}/.well-known/jwks.json`) {
      return Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid }] });
    }
    if (String(url) === '/api/ai/generate') {
      let status = 200;
      let result;
      const response = {
        setHeader() {},
        status(code) { status = code; return response; },
        json(body) { result = body; return response; },
      };
      const headers = Object.fromEntries(new Headers(request.headers));
      await generate({ method: request.method, headers, body: JSON.parse(request.body) }, response, { consentStore, env: {} });
      return Response.json(result, { status });
    }
    return upstream(String(url), JSON.parse(request.body));
  });
});
afterEach(() => {
  setApiTokenGetter(null);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test.each([
  ['blurb', 'ילדה וינשוף מחפשים כוכב.', 'כשהינשוף מוצא כוכב, הלילה הופך להרפתקה.'],
  ['aboutAuthor', 'עדן כהן', 'את הספר יצר עדן כהן.'],
])('%s uses the authenticated proxy and reserves the complete output budget for JSON', async (field, seed, text) => {
  upstream.mockImplementation((url, { generationConfig }) => {
    expect(url).toMatch(/generativelanguage\.googleapis\.com/);
    const canFinish = generationConfig.thinkingConfig?.thinkingBudget === 0 || generationConfig.maxOutputTokens >= 2000;
    return Response.json({ candidates: [canFinish
      ? { finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ text }) }] } }
      : { finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{"text":"' }] } }] });
  });
  await expect(suggestEditionMatter({ field, text: '', seed, language: 'hebrew' })).resolves.toBe(text);
  const [, request] = upstream.mock.calls[0];
  expect(request.generationConfig).toMatchObject({
    thinkingConfig: { thinkingBudget: 0 },
    responseMimeType: 'application/json',
    responseSchema: { required: ['text'] },
  });
  expect(request.contents[0].parts[0].text).toContain(seed);
});

test('an unsigned client cannot reach the Gemini request', async () => {
  setApiTokenGetter(null);
  await expect(suggestEditionMatter({ field: 'aboutAuthor', text: '', seed: 'עדן כהן', language: 'hebrew' }))
    .rejects.toMatchObject({ status: 401 });
  expect(upstream).not.toHaveBeenCalled();
});

// Proves the service worker never caches/serves the HTML fallback for JS/CSS URLs.
// public/sw.js is a plain script, so we evaluate it against fake self/caches/fetch.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const SW_SOURCE = readFileSync(path.resolve(__dirname, '../../public/sw.js'), 'utf8');
const ORIGIN = 'https://sipurai.test';

function loadSw(fetchImpl) {
  const stores = new Map(); // cacheName -> Map(url -> Response)
  const listeners = {};
  const bucket = (n) => stores.get(n) || stores.set(n, new Map()).get(n);
  const caches = {
    open: async (name) => ({
      match: async (req) => bucket(name).get(req.url ?? req),
      put: async (req, res) => { bucket(name).set(req.url ?? req, res); },
      delete: async (req) => bucket(name).delete(req.url ?? req),
      addAll: async () => {},
    }),
    keys: async () => [...stores.keys()],
    delete: async () => true,
  };
  const self = {
    addEventListener: (n, fn) => { listeners[n] = fn; },
    skipWaiting: () => Promise.resolve(),
    clients: { claim: () => Promise.resolve() },
  };
  new Function('self', 'caches', 'fetch', 'location', SW_SOURCE)(
    self, caches, fetchImpl, { origin: ORIGIN, hostname: 'sipurai.test' },
  );
  const pending = [];
  async function request(pathname) {
    const req = new Request(ORIGIN + pathname);
    let out;
    listeners.fetch({
      request: req,
      respondWith: (p) => { out = p; },
      waitUntil: (p) => pending.push(p),
    });
    const response = await out;
    await Promise.all(pending);
    return response;
  }
  const cachedUrls = () => [...stores.values()].flatMap((m) => [...m.keys()]);
  return { stores, bucket, request, cachedUrls };
}

const res = (body, type) => new Response(body, { status: 200, headers: { 'content-type': type } });

describe('service worker asset caching', () => {
  it('does not cache text/html answered for a JS URL', async () => {
    const sw = loadSw(async () => res('<html></html>', 'text/html; charset=utf-8'));
    await sw.request('/assets/index-abc.js');
    expect(sw.cachedUrls()).toEqual([]);
  });

  it('does not cache a non-CSS type answered for a CSS URL', async () => {
    const sw = loadSw(async () => res('{}', 'application/json'));
    await sw.request('/assets/index-abc.css');
    expect(sw.cachedUrls()).toEqual([]);
  });

  it('caches a real JS response', async () => {
    const sw = loadSw(async () => res('console.log(1)', 'application/javascript'));
    await sw.request('/assets/index-abc.js');
    expect(sw.cachedUrls()).toEqual([ORIGIN + '/assets/index-abc.js']);
  });

  it('caches a real CSS response', async () => {
    const sw = loadSw(async () => res('a{}', 'text/css'));
    await sw.request('/assets/index-abc.css');
    expect(sw.cachedUrls()).toEqual([ORIGIN + '/assets/index-abc.css']);
  });

  it('evicts a poisoned cached html entry and serves the network answer', async () => {
    let calls = 0;
    const sw = loadSw(async () => { calls++; return res('console.log(1)', 'text/javascript'); });
    const url = ORIGIN + '/assets/index-abc.js';
    sw.bucket('sipurai-v7-static').set(url, res('<html></html>', 'text/html'));
    sw.bucket('sipurai-v6-static').set(url, res('<html></html>', 'text/html'));
    const out = await sw.request('/assets/index-abc.js');
    expect(calls).toBe(1);
    expect(out.headers.get('content-type')).toContain('javascript');
    expect(sw.bucket('sipurai-v7-static').get(url).headers.get('content-type')).toContain('javascript');
  });
});

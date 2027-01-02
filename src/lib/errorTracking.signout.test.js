import { describe, expect, it, vi } from 'vitest';

const setUserSpy = vi.fn();
vi.mock('@sentry/react', () => ({
  init: vi.fn(),
  setUser: setUserSpy,
  captureException: vi.fn(),
}));

describe('errorTracking setUser on sign-out', () => {
  it('clears the Sentry user when setUser(null) is called', async () => {
    vi.stubEnv('VITE_SENTRY_DSN', 'https://public@example.ingest.sentry.io/1');
    try {
      const mod = await import('./errorTracking.js?signout-test');
      await mod.initErrorTracking();
      mod.setUser({ id: 'user-a', email: 'a@example.com' });
      expect(setUserSpy).toHaveBeenLastCalledWith({ id: 'user-a' });
      mod.setUser(null);
      expect(setUserSpy).toHaveBeenLastCalledWith(null);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

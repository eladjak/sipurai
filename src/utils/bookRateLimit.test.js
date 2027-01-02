import { beforeEach, describe, expect, it } from 'vitest';
import { canCreateBook, recordBookCreation } from './bookRateLimit';

describe('bookRateLimit Asia/Jerusalem day and privacy', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('uses Asia/Jerusalem calendar day so 21:30 UTC (00:30 Israel next day) starts a fresh day', () => {
    // 2026-06-15 20:30 UTC = 2026-06-15 23:30 Asia/Jerusalem (UTC+3)
    const beforeIsraelMidnight = new Date('2026-06-15T20:30:00Z');
    // 2026-06-15 21:30 UTC = 2026-06-16 00:30 Asia/Jerusalem (next day in Israel, same day in UTC)
    const afterIsraelMidnight = new Date('2026-06-15T21:30:00Z');

    recordBookCreation('user_123', beforeIsraelMidnight);
    expect(canCreateBook('user_123', beforeIsraelMidnight).used).toBe(1);
    expect(canCreateBook('user_123', afterIsraelMidnight).used).toBe(0);
  });

  it('does not persist raw email key when keyed by opaque user id', () => {
    recordBookCreation('user_opaque_99', new Date('2026-06-15T10:00:00Z'));
    const raw = localStorage.getItem('book_creation_log') || '';
    expect(raw).not.toContain('"email"');
  });
});

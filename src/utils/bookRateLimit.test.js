import { beforeEach, describe, expect, it } from 'vitest';
import { canCreateBook, recordBookCreation } from './bookRateLimit';
import { saveParentalControls } from './content-moderation';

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
  it("counts today legacy email-keyed creations after upgrade and scrubs the email from storage", () => {
    const now = new Date("2026-06-15T10:00:00Z");
    localStorage.setItem(
      "book_creation_log",
      JSON.stringify([{ email: "tal.family@example.test", timestamp: now.getTime() }])
    );

    const check = canCreateBook({ id: "user_tal_1", email: "tal.family@example.test" }, now);
    expect(check.used).toBe(1);
    const raw = localStorage.getItem("book_creation_log") || "";
    expect(raw).not.toContain("tal.family@example.test");
    expect(raw).not.toContain("\"email\"");
    expect(raw).toContain("user_tal_1");
  });

  it("scopes parental daily limit per account and does not apply one family limit to another account", () => {
    const now = new Date("2026-06-15T10:00:00Z");
    localStorage.setItem("parentalControls", JSON.stringify({ maxDailyBooks: 1 }));
    saveParentalControls({ maxDailyBooks: 2 }, "user_family_a");

    expect(canCreateBook("user_family_a", now).limit).toBe(2);
    expect(canCreateBook("user_family_b", now).limit).toBe(5);
  });

  it("counts legacy entries that stored the email in userId and rewrites them without the email", () => {
    const now = new Date("2026-06-15T10:00:00Z");
    localStorage.setItem(
      "book_creation_log",
      JSON.stringify([
        { userId: "Tal.Family@example.test", timestamp: now.getTime() },
        { userId: "other.family@example.test", timestamp: now.getTime() },
      ])
    );

    const check = canCreateBook({ id: "user_tal_1", email: "tal.family@example.test" }, now);
    expect(check.used).toBe(1);
    const raw = localStorage.getItem("book_creation_log") || "";
    expect(raw.toLowerCase()).not.toContain("tal.family@example.test");
    expect(raw).toContain("user_tal_1");
    expect(raw).toContain("other.family@example.test");
  });
});

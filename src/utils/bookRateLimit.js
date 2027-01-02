/**
 * Client-side rate limiting for book creation.
 * Enforces parental control daily limits and tracks creation history
 * using the Asia/Jerusalem calendar day and opaque user IDs.
 */

const DAILY_LIMIT_DEFAULT = 5;
const STORAGE_KEY = "book_creation_log";

export function israelDayKey(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jerusalem",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/**
 * Check whether the current user is allowed to create another book today.
 *
 * @param {string} userKey - Opaque user ID (or legacy email fallback)
 * @param {Date} [now] - Injectable clock for tests
 * @returns {{ allowed: boolean, remaining: number, limit: number, used: number }}
 */
export function canCreateBook(userKey, now = new Date()) {
  if (!userKey) {
    return { allowed: false, remaining: 0, limit: DAILY_LIMIT_DEFAULT, used: 0 };
  }

  let log = [];
  try {
    log = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  } catch {
    log = [];
  }

  const today = israelDayKey(now);
  const todayCreations = log.filter((entry) => {
    const entryUser = entry.userId || entry.email;
    const entryDay = entry.day || (typeof entry.timestamp === "number" ? israelDayKey(new Date(entry.timestamp)) : null);
    return entryUser === userKey && entryDay === today;
  });

  let limit = DAILY_LIMIT_DEFAULT;
  try {
    const controls = JSON.parse(localStorage.getItem("parentalControls") || "{}");
    if (typeof controls.maxDailyBooks === "number" && controls.maxDailyBooks > 0) {
      limit = controls.maxDailyBooks;
    }
  } catch {
    // use default
  }

  const used = todayCreations.length;
  return {
    allowed: used < limit,
    remaining: Math.max(0, limit - used),
    limit,
    used,
  };
}

/**
 * Record a successful book creation for the given user.
 * Automatically prunes entries older than 30 days.
 *
 * @param {string} userKey - Opaque user ID (never raw email when id is available)
 * @param {Date} [now] - Injectable clock for tests
 */
export function recordBookCreation(userKey, now = new Date()) {
  if (!userKey) return;

  let log = [];
  try {
    log = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  } catch {
    log = [];
  }

  const nowMs = now.getTime();
  log.push({
    userId: userKey,
    day: israelDayKey(now),
    timestamp: nowMs,
  });

  const thirtyDaysAgo = nowMs - 30 * 24 * 60 * 60 * 1000;
  const cleaned = log.filter((e) => e.timestamp > thirtyDaysAgo);

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cleaned));
  } catch {
    // Ignore storage quota errors
  }
}

export function getRemainingBooks(userKey, now = new Date()) {
  return canCreateBook(userKey, now);
}

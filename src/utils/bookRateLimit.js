/**
 * Client-side rate limiting for book creation.
 * Enforces per-account parental control daily limits and tracks creation history
 * using the Asia/Jerusalem calendar day and opaque user IDs.
 */

import { parentalControlsStorageKey } from "./content-moderation";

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

function resolveUserKeys(userOrKey) {
  if (typeof userOrKey === "string") {
    return { primaryKey: userOrKey, legacyEmail: null };
  }
  if (userOrKey && typeof userOrKey === "object") {
    const id = typeof userOrKey.id === "string" && userOrKey.id ? userOrKey.id : null;
    const email = typeof userOrKey.email === "string" && userOrKey.email ? userOrKey.email : null;
    return { primaryKey: id || email || "", legacyEmail: id && email ? email : null };
  }
  return { primaryKey: "", legacyEmail: null };
}

function migrateLegacyEmailEntries(log, primaryKey, legacyEmail) {
  if (!primaryKey || !legacyEmail || !Array.isArray(log) || log.length === 0) {
    return { log, migrated: false };
  }
  const normalizedEmail = legacyEmail.trim().toLowerCase();
  let migrated = false;
  const nextLog = log.map((entry) => {
    if (!entry || typeof entry !== "object") return entry;
    const emailMatches =
      typeof entry.email === "string" &&
      entry.email.trim().toLowerCase() === normalizedEmail;
    const userIdMatchesEmail =
      typeof entry.userId === "string" &&
      entry.userId.trim().toLowerCase() === normalizedEmail;
    if (
      userIdMatchesEmail ||
      (emailMatches && (!entry.userId || entry.userId === primaryKey))
    ) {
      migrated = true;
      const day =
        entry.day ||
        (typeof entry.timestamp === "number" ? israelDayKey(new Date(entry.timestamp)) : undefined);
      return {
        userId: primaryKey,
        ...(day ? { day } : {}),
        timestamp: entry.timestamp,
      };
    }
    return entry;
  });
  return { log: nextLog, migrated };
}

/**
 * Check whether the current user is allowed to create another book today.
 *
 * @param {string|{ id?: string, email?: string }} userOrKey - Opaque user ID or user object
 * @param {Date} [now] - Injectable clock for tests
 * @returns {{ allowed: boolean, remaining: number, limit: number, used: number }}
 */
export function canCreateBook(userOrKey, now = new Date()) {
  const { primaryKey, legacyEmail } = resolveUserKeys(userOrKey);
  if (!primaryKey) {
    return { allowed: false, remaining: 0, limit: DAILY_LIMIT_DEFAULT, used: 0 };
  }

  let log = [];
  try {
    log = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  } catch {
    log = [];
  }

  const migration = migrateLegacyEmailEntries(log, primaryKey, legacyEmail);
  log = migration.log;
  if (migration.migrated) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(log));
    } catch {
      // Ignore storage quota errors
    }
  }

  const today = israelDayKey(now);
  const todayCreations = log.filter((entry) => {
    const entryUser = entry.userId || entry.email;
    const entryDay =
      entry.day || (typeof entry.timestamp === "number" ? israelDayKey(new Date(entry.timestamp)) : null);
    return entryUser === primaryKey && entryDay === today;
  });

  let limit = DAILY_LIMIT_DEFAULT;
  try {
    const controls = JSON.parse(localStorage.getItem(parentalControlsStorageKey(primaryKey)) || "{}");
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
 * Automatically prunes entries older than 30 days and migrates legacy email entries.
 *
 * @param {string|{ id?: string, email?: string }} userOrKey - Opaque user ID or user object
 * @param {Date} [now] - Injectable clock for tests
 */
export function recordBookCreation(userOrKey, now = new Date()) {
  const { primaryKey, legacyEmail } = resolveUserKeys(userOrKey);
  if (!primaryKey) return;

  let log = [];
  try {
    log = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  } catch {
    log = [];
  }

  log = migrateLegacyEmailEntries(log, primaryKey, legacyEmail).log;

  const nowMs = now.getTime();
  log.push({
    userId: primaryKey,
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

export function getRemainingBooks(userOrKey, now = new Date()) {
  return canCreateBook(userOrKey, now);
}

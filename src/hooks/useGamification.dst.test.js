import { describe, expect, it } from 'vitest';
import { israelStreakDays } from './useGamification';

describe('useGamification Asia/Jerusalem DST streak calendar', () => {
  it('computes yesterday in Asia/Jerusalem across Israel spring-forward DST without skipping a day', () => {
    const afterSpringForward = new Date('2026-03-27T21:30:00Z');
    const { today, yesterday } = israelStreakDays(afterSpringForward);
    expect(today).toBe('2026-03-28');
    expect(yesterday).toBe('2026-03-27');
  });
});

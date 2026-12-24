import { describe, expect, it } from 'vitest';
import { formatCalendarClock } from './calendarTime.ts';

describe('calendarTime', () => {
  it('shows BoJ 02:30 UTC as 05:30 in Moscow', () => {
    const iso = '2026-09-18T02:30:00.000Z';
    expect(formatCalendarClock(iso, 'ru', 'UTC')).toBe('02:30');
    expect(formatCalendarClock(iso, 'ru', 'Europe/Moscow')).toBe('05:30');
  });
});

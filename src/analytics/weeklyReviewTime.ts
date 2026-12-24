import { GOALS_LIMITS_TZ } from '@/goalsLimitsTypes';

export type WeeklyReviewWeekId = 'current' | 'previous';

const WEEKDAY_TO_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function toDateKeyInTimeZone(timeMs: number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(timeMs));
}

export function zonedWeekdayIndex(timeMs: number, timeZone: string): number {
  const weekday =
    new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' }).format(new Date(timeMs));
  return WEEKDAY_TO_INDEX[weekday] ?? 0;
}

/** Monday 00:00:00 in the timezone (calendar week, ISO-style). */
export function startOfCalendarWeekMs(
  timeMs: number,
  timeZone: string,
  week: WeeklyReviewWeekId,
): number {
  const weekday = zonedWeekdayIndex(timeMs, timeZone);
  const daysFromMonday = (weekday + 6) % 7;
  const dayStart = startOfZonedDayMs(timeMs, timeZone);
  let mondayStart = dayStart;
  for (let i = 0; i < daysFromMonday; i += 1) {
    mondayStart = startOfZonedDayMs(mondayStart - 36e5, timeZone);
  }
  if (week === 'previous') {
    mondayStart = startOfZonedDayMs(mondayStart - 36e5, timeZone);
    const prevWeekday = zonedWeekdayIndex(mondayStart, timeZone);
    const prevDaysFromMonday = (prevWeekday + 6) % 7;
    for (let i = 0; i < prevDaysFromMonday; i += 1) {
      mondayStart = startOfZonedDayMs(mondayStart - 36e5, timeZone);
    }
  }
  return mondayStart;
}

export function nextZonedDayStartMs(timeMs: number, timeZone: string): number {
  const key = toDateKeyInTimeZone(timeMs, timeZone);
  let probe = timeMs + 36e5;
  while (toDateKeyInTimeZone(probe, timeZone) === key) {
    probe += 36e5;
  }
  return startOfZonedDayMs(probe, timeZone);
}

export function startOfZonedDayMs(timeMs: number, timeZone: string): number {
  const key = toDateKeyInTimeZone(timeMs, timeZone);
  let low = timeMs - 48 * 36e5;
  let high = timeMs + 48 * 36e5;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (toDateKeyInTimeZone(mid, timeZone) < key) low = mid + 1;
    else high = mid;
  }
  return low;
}

export function calendarWeekRangeMs(
  week: WeeklyReviewWeekId,
  nowMs: number,
  timeZone: string = GOALS_LIMITS_TZ,
): { startMs: number; endMsExclusive: number } {
  const weeksAgo = week === 'current' ? 0 : 1;
  return calendarWeekRangeByOffset(nowMs, weeksAgo, timeZone);
}

export function calendarWeekRangeByOffset(
  nowMs: number,
  weeksAgo: number,
  timeZone: string = GOALS_LIMITS_TZ,
): { startMs: number; endMsExclusive: number } {
  let startMs = startOfCalendarWeekMs(nowMs, timeZone, 'current');
  for (let i = 0; i < weeksAgo; i += 1) {
    startMs = startOfCalendarWeekMs(startMs - 36e5, timeZone, 'previous');
  }
  let endMsExclusive = startMs;
  for (let i = 0; i < 7; i += 1) {
    endMsExclusive = nextZonedDayStartMs(endMsExclusive, timeZone);
  }
  return { startMs, endMsExclusive };
}
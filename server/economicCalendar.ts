import {
  calendarTitleScore,
  type InvestingCalendarRow,
} from './investingCalendar.ts';

export type CalendarImpact = 'high' | 'medium' | 'low';

export type CalendarEventKind = 'rate' | 'cpi' | 'nfp' | 'high' | 'other';

export type EconomicCalendarEvent = {
  id: string;
  title: string;
  country: string;
  at: string;
  impact: CalendarImpact;
  kind: CalendarEventKind;
  actual: string;
  forecast: string;
  previous: string;
};

export type EarningsEvent = {
  symbol: string;
  at: string | null;
  epsEstimate: string;
};

type FfRawEvent = {
  title?: unknown;
  country?: unknown;
  date?: unknown;
  impact?: unknown;
  forecast?: unknown;
  previous?: unknown;
  actual?: unknown;
};

const MAJOR_CPI_COUNTRIES = new Set(['USD', 'EUR', 'GBP', 'JPY', 'CNY', 'CAD', 'AUD', 'CHF']);

function asText(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeImpact(raw: string): CalendarImpact {
  const value = raw.toLowerCase();
  if (value === 'high') return 'high';
  if (value === 'medium') return 'medium';
  return 'low';
}

export function classifyCalendarEvent(title: string): CalendarEventKind {
  const t = title.toLowerCase();
  if (
    /\bnfp\b|non-farm|nonfarm|payroll/.test(t)
  ) {
    return 'nfp';
  }
  if (/\bcpi\b|core inflation|inflation rate/.test(t)) return 'cpi';
  if (
    /interest rate|policy rate|federal funds|bank rate|official bank rate|boj policy|rate decision|monetary policy statement|monetary policy summary/.test(
      t,
    )
  ) {
    return 'rate';
  }
  return 'other';
}

export function isPriorityCalendarEvent(event: {
  title: string;
  country: string;
  impact: CalendarImpact;
}): boolean {
  const title = event.title.toLowerCase();
  // Skip noisy filler that floods "today".
  if (/cftc|speculative net positions|baker hughes|bond auction/i.test(title)) return false;

  if (event.impact === 'high' || event.impact === 'medium') return true;
  const kind = classifyCalendarEvent(event.title);
  if (kind === 'rate' || kind === 'nfp') return true;
  if (kind === 'cpi' && MAJOR_CPI_COUNTRIES.has(event.country.toUpperCase())) return true;
  return false;
}

function toEvent(raw: FfRawEvent): EconomicCalendarEvent | null {
  const title = asText(raw.title);
  const date = asText(raw.date);
  if (!title || !date) return null;
  const at = new Date(date);
  if (Number.isNaN(at.getTime())) return null;
  const country = asText(raw.country) || '—';
  const impact = normalizeImpact(asText(raw.impact));
  const classified = classifyCalendarEvent(title);
  const kind: CalendarEventKind = classified === 'other' && impact === 'high' ? 'high' : classified;
  const event: EconomicCalendarEvent = {
    title,
    country,
    impact,
    kind,
    actual: asText(raw.actual),
    forecast: asText(raw.forecast),
    previous: asText(raw.previous),
    at: at.toISOString(),
    id: `${country}|${at.toISOString()}|${title}`,
  };
  if (!isPriorityCalendarEvent(event)) return null;
  return event;
}

export function eventsFromInvestingRows(rows: InvestingCalendarRow[]): EconomicCalendarEvent[] {
  const events: EconomicCalendarEvent[] = [];
  for (const row of rows) {
    const classified = classifyCalendarEvent(row.title);
    const impact: CalendarImpact = row.impact;
    const kind: CalendarEventKind =
      classified === 'other' && (impact === 'high' || impact === 'medium') ? 'high' : classified;
    const event: EconomicCalendarEvent = {
      title: row.title,
      country: row.country,
      impact,
      kind,
      actual: row.actual,
      forecast: row.forecast,
      previous: row.previous,
      at: row.at,
      id: `${row.country}|${row.at}|${row.title}`,
    };
    if (!isPriorityCalendarEvent(event)) continue;
    events.push(event);
  }
  events.sort((a, b) => a.at.localeCompare(b.at));
  return events;
}

export function parseFfCalendar(raw: unknown): EconomicCalendarEvent[] {
  if (!Array.isArray(raw)) return [];
  const events = raw
    .map((item) => (item && typeof item === 'object' ? toEvent(item as FfRawEvent) : null))
    .filter((item): item is EconomicCalendarEvent => item != null);
  events.sort((a, b) => a.at.localeCompare(b.at));
  return events;
}

function eventExpectsActual(event: EconomicCalendarEvent): boolean {
  if (event.kind === 'cpi' || event.kind === 'nfp' || event.kind === 'rate') return true;
  return false;
}

export function needsActualRefresh(events: EconomicCalendarEvent[], now = Date.now()): boolean {
  return events.some((event) => {
    if (event.actual || !eventExpectsActual(event)) return false;
    const at = new Date(event.at).getTime();
    if (!Number.isFinite(at)) return false;
    return at <= now && now - at < 12 * 60 * 60 * 1000;
  });
}

export function mergeInvestingActuals(
  events: EconomicCalendarEvent[],
  rows: InvestingCalendarRow[],
): EconomicCalendarEvent[] {
  if (rows.length === 0) return events;
  return events.map((event) => {
    const eventAt = new Date(event.at).getTime();
    let best: { row: InvestingCalendarRow; score: number; delta: number } | null = null;
    for (const row of rows) {
      if (row.country.toUpperCase() !== event.country.toUpperCase()) continue;
      const delta = Math.abs(new Date(row.at).getTime() - eventAt);
      if (delta > 90 * 60_000) continue;
      const score = calendarTitleScore(event.title, row.title);
      if (score < 2) continue;
      if (
        !best ||
        score > best.score ||
        (score === best.score && Boolean(row.actual) && !best.row.actual) ||
        (score === best.score && Boolean(row.actual) === Boolean(best.row.actual) && delta < best.delta)
      ) {
        best = { row, score, delta };
      }
    }
    if (!best) return event;
    return {
      ...event,
      actual: event.actual || best.row.actual,
      forecast: event.forecast || best.row.forecast,
      previous: event.previous || best.row.previous,
    };
  });
}

export function eventsForLocalDay(
  events: EconomicCalendarEvent[],
  now = new Date(),
): EconomicCalendarEvent[] {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return events.filter((event) => {
    const at = new Date(event.at).getTime();
    return at >= start.getTime() && at < end.getTime();
  });
}

export function upcomingTodayEvents(
  events: EconomicCalendarEvent[],
  now = new Date(),
  limit = 4,
): EconomicCalendarEvent[] {
  const today = eventsForLocalDay(events, now);
  return today.filter((event) => new Date(event.at).getTime() >= now.getTime() - 30 * 60_000).slice(0, limit);
}

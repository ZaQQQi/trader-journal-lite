import type { Trade } from '@/types';

/** Parse journal date (YYYY-MM-DD or ISO) to ms; NaN if invalid. */
export function parseTradeTimeMs(value: string | undefined): number {
  if (!value || !value.trim()) return Number.NaN;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : Number.NaN;
}

/** Closed trades: prefer exitDate, else entryDate. */
export function closedTradeTimeMs(trade: Trade): number {
  const exitMs = parseTradeTimeMs(trade.exitDate);
  if (Number.isFinite(exitMs)) return exitMs;
  return parseTradeTimeMs(trade.entryDate);
}

export function toDateKeyLocal(timeMs: number): string {
  const d = new Date(timeMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

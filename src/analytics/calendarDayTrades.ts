import { getTradePnl, isTradeClosed, type Trade } from '@/types';
import { closedTradeTimeMs, toDateKeyLocal } from '@/analytics/tradeTime';
import type { ClosedTradePoint } from '@/analytics/types';

export function closedTradesForDateKey(
  points: ClosedTradePoint[],
  dateKey: string,
): ClosedTradePoint[] {
  return points.filter((p) => toDateKeyLocal(p.timeMs) === dateKey);
}

export function closedTradesForDateKeyFromTrades(
  trades: Trade[],
  dateKey: string,
): Trade[] {
  const out: Trade[] = [];
  for (const trade of trades) {
    if (!isTradeClosed(trade)) continue;
    const timeMs = closedTradeTimeMs(trade);
    if (!Number.isFinite(timeMs)) continue;
    if (toDateKeyLocal(timeMs) !== dateKey) continue;
    out.push(trade);
  }
  out.sort((a, b) => closedTradeTimeMs(a) - closedTradeTimeMs(b));
  return out;
}

export function formatCalendarTradeTime(trade: Trade): string {
  const ms = closedTradeTimeMs(trade);
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms);
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function calendarTradePnl(trade: Trade): number {
  return getTradePnl(trade).pnl;
}
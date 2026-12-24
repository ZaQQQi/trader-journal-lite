import { describe, expect, it } from 'vitest';
import { aggregateWeeklyReview } from '@/analytics/weeklyReview';
import { calendarWeekRangeByOffset } from '@/analytics/weeklyReviewTime';
import { getTradePnl, type Trade } from '@/types';

const monday = Date.parse('2026-03-02T12:00:00+03:00');

function trade(id: string, exitDate: string, exitPrice: number): Trade {
  return {
    id,
    asset: id === '1' ? 'BTC' : 'ETH',
    side: 'long',
    entryDate: '2026-02-01',
    exitDate,
    entryPrice: 1,
    exitPrice,
    size: 1,
    venue: 'Hyperliquid',
  } as Trade;
}

describe('weeklyReview', () => {
  it('aggregates closed trades for current Minsk week', () => {
    const weekTrades = [
      trade('1', '2026-03-02', 2),
      trade('2', '2026-03-03', 0.6),
    ];
    const trades = [...weekTrades, trade('3', '2026-02-20', 6)];
    const summary = aggregateWeeklyReview(trades, 'current', monday);
    const expectedPnl = weekTrades.reduce((sum, row) => sum + getTradePnl(row).pnl, 0);
    expect(summary.closedCount).toBe(2);
    expect(summary.totalPnl).toBe(expectedPnl);
    expect(summary.winRate).toBe(50);
    expect(summary.profitFactor).toBeGreaterThan(0);
    expect(summary.byCoin.map((r) => r.asset).sort()).toEqual(['BTC', 'ETH']);
  });

  it('builds calendar week offsets', () => {
    const current = calendarWeekRangeByOffset(monday, 0, 'Europe/Minsk');
    const previous = calendarWeekRangeByOffset(monday, 1, 'Europe/Minsk');
    expect(previous.endMsExclusive).toBeLessThanOrEqual(current.startMs + 1);
  });
});
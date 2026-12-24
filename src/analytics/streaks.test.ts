import { describe, expect, it } from 'vitest';
import { computeStreaks } from '@/analytics/streaks';
import type { ClosedTradePoint } from '@/analytics/types';
import { makeTrade } from '@/analytics/testFixtures';

function pt(id: string, pnl: number, iso: string): ClosedTradePoint {
  return {
    trade: makeTrade({ id, exitDate: iso, exitPrice: 1, entryPrice: 1 }),
    pnl,
    pnlPct: 0,
    timeMs: Date.parse(iso),
    rMultiple: null,
    riskKind: null,
  };
}

describe('computeStreaks', () => {
  it('breakeven breaks streak', () => {
    const points = [pt('1', 10, '2026-01-01'), pt('2', 0, '2026-01-02'), pt('3', 5, '2026-01-03')];
    expect(computeStreaks(points).maxWinStreak).toBe(1);
    expect(computeStreaks(points).currentKind).toBe('win');
    expect(computeStreaks(points).currentStreak).toBe(1);
  });

  it('tracks max loss streak', () => {
    const points = [
      pt('1', -1, '2026-01-01'),
      pt('2', -2, '2026-01-02'),
      pt('3', 5, '2026-01-03'),
      pt('4', -1, '2026-01-04'),
    ];
    expect(computeStreaks(points).maxLossStreak).toBe(2);
    expect(computeStreaks(points).currentKind).toBe('loss');
  });
});
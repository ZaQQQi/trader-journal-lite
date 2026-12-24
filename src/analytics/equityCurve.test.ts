import { describe, expect, it } from 'vitest';
import { buildEquityCurve, computeMaxDrawdown } from '@/analytics/equityCurve';
import type { ClosedTradePoint } from '@/analytics/types';
import { makeTrade } from '@/analytics/testFixtures';

function pt(id: string, day: string, pnl: number): ClosedTradePoint {
  const trade = makeTrade({
    id,
    exitDate: day,
    exitPrice: 100,
    entryPrice: 100,
  });
  return {
    trade,
    pnl,
    pnlPct: 0,
    timeMs: Date.parse(day),
    rMultiple: null,
    riskKind: null,
  };
}

describe('buildEquityCurve / computeMaxDrawdown', () => {
  it('handles empty', () => {
    expect(buildEquityCurve([])).toEqual([]);
    const dd = computeMaxDrawdown([]);
    expect(dd.maxDrawdown).toBe(0);
    expect(dd.durationMs).toBeNull();
  });

  it('accumulates equity and tracks drawdown', () => {
    const curve = buildEquityCurve([
      pt('a', '2026-01-01', 100),
      pt('b', '2026-01-02', -40),
      pt('c', '2026-01-03', -30),
      pt('d', '2026-01-04', 50),
    ]);
    expect(curve.map((p) => p.equity)).toEqual([100, 60, 30, 80]);
    expect(curve[2]?.drawdown).toBe(-70);
    expect(curve[2]?.drawdownPct).toBeCloseTo(-70);

    const dd = computeMaxDrawdown(curve);
    expect(dd.maxDrawdown).toBeCloseTo(70);
    expect(dd.maxDrawdownPct).toBeCloseTo(70);
    expect(dd.durationMs).toBeGreaterThan(0);
  });

  it('drawdown duration spans underwater period', () => {
    const curve = buildEquityCurve([
      pt('a', '2026-01-01T00:00:00Z', 50),
      pt('b', '2026-01-02T00:00:00Z', -20),
      pt('c', '2026-01-05T00:00:00Z', -10),
      pt('d', '2026-01-06T00:00:00Z', 40),
    ]);
    const dd = computeMaxDrawdown(curve);
    // underwater from day2 through recovery on day6
    expect(dd.durationMs).toBe(Date.parse('2026-01-06T00:00:00Z') - Date.parse('2026-01-02T00:00:00Z'));
  });
});

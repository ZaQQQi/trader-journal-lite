import { describe, expect, it } from 'vitest';
import { collectClosedPoints, summarizePerformance } from '@/analytics/performance';
import { makeTrade } from '@/analytics/testFixtures';

describe('summarizePerformance', () => {
  it('returns empty-safe summary', () => {
    const s = summarizePerformance([]);
    expect(s.closedCount).toBe(0);
    expect(s.openCount).toBe(0);
    expect(s.winRate).toBeNull();
    expect(s.expectancy).toBeNull();
    expect(s.profitFactor).toBeNull();
    expect(s.avgR).toBeNull();
  });

  it('ignores open positions in closed metrics but counts them', () => {
    const trades = [
      makeTrade({
        id: 'open',
        entryPrice: 100,
        size: 1,
        // open — no exit
      }),
      makeTrade({
        id: 'win',
        entryPrice: 100,
        exitPrice: 110,
        exitDate: '2026-01-02',
        size: 1,
        fee: 0,
      }),
    ];
    const s = summarizePerformance(trades);
    expect(s.openCount).toBe(1);
    expect(s.closedCount).toBe(1);
    expect(s.totalPnl).toBe(10);
    expect(s.winRate).toBe(100);
    expect(s.expectancy).toBe(10);
  });

  it('computes win rate, avg win/loss, expectancy, profit factor', () => {
    const trades = [
      makeTrade({
        id: 'w1',
        entryPrice: 100,
        exitPrice: 120,
        exitDate: '2026-01-02',
        size: 1,
        fee: 0,
      }), // +20
      makeTrade({
        id: 'w2',
        entryPrice: 100,
        exitPrice: 110,
        exitDate: '2026-01-03',
        size: 1,
        fee: 0,
      }), // +10
      makeTrade({
        id: 'l1',
        entryPrice: 100,
        exitPrice: 90,
        exitDate: '2026-01-04',
        size: 1,
        fee: 0,
      }), // -10
    ];
    const s = summarizePerformance(trades);
    expect(s.wins).toBe(2);
    expect(s.losses).toBe(1);
    expect(s.totalPnl).toBe(20);
    expect(s.winRate).toBeCloseTo((2 / 3) * 100);
    expect(s.avgWin).toBeCloseTo(15);
    expect(s.avgLoss).toBeCloseTo(-10);
    expect(s.expectancy).toBeCloseTo(20 / 3);
    expect(s.profitFactor).toBeCloseTo(30 / 10);
  });

  it('R-multiple prefers riskAmount; margin is fallback with count', () => {
    const withRiskAmount = makeTrade({
      id: 'r0',
      entryPrice: 100,
      exitPrice: 110,
      exitDate: '2026-01-01',
      size: 1,
      riskAmount: 5,
      margin: 50,
      fee: 0,
    }); // +10 / 5 = 2R
    const withMargin = makeTrade({
      id: 'r1',
      entryPrice: 100,
      exitPrice: 110,
      exitDate: '2026-01-02',
      size: 1,
      margin: 5,
      fee: 0,
    }); // +10 / 5 = 2R (margin fallback)
    const noRisk = makeTrade({
      id: 'r2',
      entryPrice: 100,
      exitPrice: 110,
      exitDate: '2026-01-03',
      size: 1,
      fee: 0,
    });
    const points = collectClosedPoints([withRiskAmount, withMargin, noRisk]);
    expect(points[0]?.rMultiple).toBeCloseTo(2);
    expect(points[0]?.riskKind).toBe('riskAmount');
    expect(points[1]?.rMultiple).toBeCloseTo(2);
    expect(points[1]?.riskKind).toBe('margin');
    expect(points[2]?.rMultiple).toBeNull();
    const s = summarizePerformance([withRiskAmount, withMargin, noRisk]);
    expect(s.avgR).toBeCloseTo(2);
    expect(s.rSampleCount).toBe(2);
    expect(s.marginFallbackCount).toBe(1);
  });

  it('profit factor null when only wins (no losses)', () => {
    const s = summarizePerformance([
      makeTrade({
        id: 'w',
        entryPrice: 1,
        exitPrice: 2,
        exitDate: '2026-01-02',
        size: 1,
        fee: 0,
      }),
    ]);
    expect(s.profitFactor).toBeNull();
  });

  it('uses realizedPnl when present without closeFillPnl', () => {
    const s = summarizePerformance([
      makeTrade({
        id: 'hl',
        entryPrice: 100,
        exitPrice: 100,
        exitDate: '2026-01-02',
        size: 1,
        realizedPnl: 42,
      }),
    ]);
    expect(s.totalPnl).toBe(42);
  });
});

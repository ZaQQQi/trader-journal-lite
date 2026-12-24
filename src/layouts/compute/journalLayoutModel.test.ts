import { describe, expect, it } from 'vitest';
import { DEFAULT_GOALS_LIMITS } from '@/goalsLimitsTypes';
import type { Trade } from '@/types';
import {
  buildDayFeed,
  buildJournalLayoutModel,
  closedEquitySeries,
  computePeriodSummary,
  distanceToLiquidationPct,
  formatLiqDistancePct,
  estimateIsolatedLiquidationPrice,
  formatHmsCountdown,
  groupTrades,
  leverageGaugeRatio,
  miniChartValues,
  nextFundingSettlementUtc,
  paginateGroups,
  rBarWidthPct,
  relativeDayKind,
  resolveCapitalUsd,
  resolvePositionLiquidation,
  riskBarFillPct,
  riskLevelFromLiqPct,
  shortDealId,
  upnlPercent,
  weightedLeverage,
} from '@/layouts/compute/journalLayoutModel';
import type { JournalLiveData } from '@/useJournalLivePositions';

function trade(overrides: Partial<Trade> = {}): Trade {
  return {
    id: overrides.id ?? 't1',
    market: 'crypto',
    instrumentType: 'perp',
    asset: 'BTC',
    venue: 'Bybit',
    dex: '',
    side: 'long',
    entryDate: '2026-05-20',
    entryPrice: 100,
    size: 1,
    quoteUnit: 'usdt',
    margin: 50,
    leverage: 10,
    ...overrides,
  };
}

const emptyLive: Pick<
  JournalLiveData,
  'hlPositions' | 'asterPositions' | 'hlBalances' | 'asterBalances'
> = {
  hlPositions: [],
  asterPositions: [],
  hlBalances: [],
  asterBalances: [],
};

describe('distanceToLiquidationPct', () => {
  it('computes long remaining distance', () => {
    expect(distanceToLiquidationPct('long', 100, 90)).toBeCloseTo(10);
    expect(distanceToLiquidationPct('long', 80, 90)).toBe(0);
  });
  it('computes short remaining distance', () => {
    expect(distanceToLiquidationPct('short', 100, 115)).toBeCloseTo(15);
  });
  it('returns null without prices', () => {
    expect(distanceToLiquidationPct('long', undefined, 90)).toBeNull();
  });
  it('caps displayed distance above 100%', () => {
    expect(formatLiqDistancePct(12.3)).toBe('12.30%');
    expect(formatLiqDistancePct(350)).toBe('>100%');
    expect(formatLiqDistancePct(525, true)).toBe('≈ >100%');
    expect(formatLiqDistancePct(null)).toBe('—');
  });
});

describe('riskLevelFromLiqPct / riskBarFillPct / uPnL %', () => {
  it('flags critical below 10%', () => {
    expect(riskLevelFromLiqPct(8)).toBe('critical');
    expect(riskLevelFromLiqPct(12)).toBe('high');
    expect(riskLevelFromLiqPct(20)).toBe('medium');
    expect(riskLevelFromLiqPct(30)).toBe('low');
  });
  it('fills bar from remaining distance cap 40', () => {
    expect(riskBarFillPct(40)).toBe(100);
    expect(riskBarFillPct(20)).toBe(50);
    expect(riskBarFillPct(0)).toBe(0);
  });
  it('uPnL percent vs margin', () => {
    expect(upnlPercent(10, 50, 500)).toBeCloseTo(20);
  });
});

describe('group totals', () => {
  it('aggregates winrate and pnl by venue', () => {
    const groups = groupTrades([
      trade({ id: 'a', venue: 'Bybit', exitDate: '2026-05-20', exitPrice: 110 }),
      trade({ id: 'b', asset: 'ETH', venue: 'Bybit', exitDate: '2026-05-20', exitPrice: 90 }),
      trade({ id: 'c', venue: 'OKX', exitDate: '2026-05-20', exitPrice: 120 }),
    ], 'venue');
    const bybit = groups.find((g) => g.id === 'Bybit')!;
    expect(bybit.count).toBe(2);
    expect(bybit.pnl).toBeCloseTo(0);
    expect(bybit.winrate).toBeCloseTo(50);
  });
});

describe('day feed totals', () => {
  it('groups closed trades by exit day', () => {
    const days = buildDayFeed([
      trade({ id: 'a', exitDate: '2026-05-20', exitPrice: 110 }),
      trade({ id: 'b', asset: 'ETH', exitDate: '2026-05-20', exitPrice: 90 }),
      trade({ id: 'c', exitDate: '2026-05-19', exitPrice: 130 }),
    ]);
    expect(days[0]?.dateKey).toBe('2026-05-20');
    expect(days[0]?.pnl).toBeCloseTo(0);
    expect(days[1]?.pnl).toBeCloseTo(30);
  });
});

describe('weighted leverage', () => {
  it('is notional / margin', () => {
    expect(
      weightedLeverage([
        { margin: 100, leverage: 10, positionValue: 1000 },
        { margin: 50, leverage: 4, positionValue: 200 },
      ]),
    ).toBeCloseTo(1200 / 150);
  });
});

describe('period summary', () => {
  it('computes winrate, avg R and profit factor', () => {
    const s = computePeriodSummary([
      trade({ id: 'a', exitDate: '2026-05-20', exitPrice: 110, riskAmount: 5 }),
      trade({ id: 'b', asset: 'ETH', exitDate: '2026-05-20', exitPrice: 90, riskAmount: 10 }),
    ]);
    expect(s.total).toBe(2);
    expect(s.wins).toBe(1);
    expect(s.winrate).toBe(50);
    expect(s.netPnl).toBeCloseTo(0);
  });
});

describe('closedEquitySeries / miniChart / pagination', () => {
  it('builds a cumulative equity sparkline', () => {
    const series = closedEquitySeries([
      trade({ id: 'a', exitDate: '2026-05-20', exitPrice: 110 }),
      trade({ id: 'b', asset: 'ETH', exitDate: '2026-05-21', exitPrice: 90 }),
    ]);
    expect(series[0]).toBe(0);
    expect(series[1]).toBeCloseTo(10);
    expect(series[2]).toBeCloseTo(0);
  });

  it('builds a mini-chart path from entry/stop/take/exit', () => {
    const pts = miniChartValues(
      trade({ stopLoss: 95, takeProfit: 120, exitPrice: 110 }),
    );
    expect(pts.length).toBeGreaterThanOrEqual(4);
    expect(pts[0]).toBe(100);
    expect(pts[pts.length - 1]).toBe(110);
  });

  it('paginates grouped trades and keeps original group totals', () => {
    const groups = groupTrades(
      [
        trade({ id: 'a', venue: 'Bybit', exitDate: '2026-05-20', exitPrice: 110 }),
        trade({ id: 'b', asset: 'ETH', venue: 'Bybit', exitDate: '2026-05-20', exitPrice: 90 }),
        trade({ id: 'c', venue: 'OKX', exitDate: '2026-05-20', exitPrice: 120 }),
      ],
      'venue',
    );
    const page1 = paginateGroups(groups, 1, 1);
    expect(page1.total).toBe(3);
    expect(page1.pageCount).toBe(3);
    expect(page1.groups[0]?.trades).toHaveLength(1);
    expect(page1.groups[0]?.count).toBeGreaterThanOrEqual(1);
  });

  it('maps relative days, deal ids, R-bar and leverage gauge', () => {
    expect(relativeDayKind('2026-05-20', '2026-05-20')).toBe('today');
    expect(relativeDayKind('2026-05-19', '2026-05-20')).toBe('yesterday');
    expect(relativeDayKind('2026-05-01', '2026-05-20')).toBe('other');
    expect(shortDealId('abc-123xyz')).toBe('ABC123');
    expect(rBarWidthPct(3)).toBe(100);
    expect(rBarWidthPct(1.5)).toBe(50);
    expect(leverageGaugeRatio(10, 20)).toBe(0.5);
    expect(leverageGaugeRatio(null)).toBe(0);
  });
});

describe('isolated liquidation estimate / capital / funding slots', () => {
  it('estimates isolated long liq from entry and leverage', () => {
    expect(estimateIsolatedLiquidationPrice('long', 100, 10)).toBeCloseTo(90);
    expect(estimateIsolatedLiquidationPrice('short', 100, 10)).toBeCloseTo(110);
    expect(estimateIsolatedLiquidationPrice('long', 100, 1)).toBeNull();
  });

  it('prefers live liq and marks estimate otherwise', () => {
    expect(resolvePositionLiquidation({ side: 'long', entryPrice: 100, liquidationPrice: 80, leverage: 10 })).toEqual({
      price: 80,
      estimated: false,
    });
    const est = resolvePositionLiquidation({ side: 'long', entryPrice: 100, leverage: 5 });
    expect(est.estimated).toBe(true);
    expect(est.price).toBeCloseTo(80);
    expect(resolvePositionLiquidation({ side: 'long', entryPrice: 100 }).price).toBeUndefined();
  });

  it('uses live equity over deposit and hides when neither exists', () => {
    expect(resolveCapitalUsd(1000, 5000)).toBe(5000);
    expect(resolveCapitalUsd(1000, 0)).toBe(1000);
    expect(resolveCapitalUsd(null, 0)).toBeNull();
  });

  it('counts down to the next 00/08/16 UTC funding slot', () => {
    const beforeEight = new Date('2026-05-20T07:00:00Z');
    expect(nextFundingSettlementUtc(beforeEight).toISOString()).toBe('2026-05-20T08:00:00.000Z');
    const afterSixteen = new Date('2026-05-20T16:00:00Z');
    expect(nextFundingSettlementUtc(afterSixteen).toISOString()).toBe('2026-05-21T00:00:00.000Z');
    expect(formatHmsCountdown(2 * 3600_000 + 14 * 60_000 + 37_000)).toBe('02:14:37');
  });
});

describe('buildJournalLayoutModel', () => {
  it('sums uPnL from open journal trades and period cards', () => {
    const model = buildJournalLayoutModel({
      trades: [
        trade({ id: 'open', exchangeUnrealizedPnl: 12, liquidationPrice: 80 }),
        trade({
          id: 'closed',
          exitDate: '2026-05-20',
          exitPrice: 110,
        }),
      ],
      prices: new Map(),
      live: emptyLive,
      myWallets: [],
      goalsLimits: { ...DEFAULT_GOALS_LIMITS, depositUsd: 1000, dailyLossLimitValue: 100 },
      now: new Date('2026-05-20T12:00:00+03:00'),
    });
    expect(model.openPositions.length).toBe(1);
    expect(model.period.total).toBe(1);
    expect(model.pult.todayPnl).toBeCloseTo(10);
    expect(model.lossLimit.limitUsd).toBe(100);
    expect(model.riskPanel.atRiskPctOfDeposit).toBeCloseTo(5);
    expect(model.openPositions[0]?.liqEstimated).toBe(false);
  });

  it('estimates liq distance when price is missing and uses live equity for capital %', () => {
    const model = buildJournalLayoutModel({
      trades: [trade({ id: 'open', leverage: 10, margin: 50, liquidationPrice: undefined })],
      prices: new Map(),
      live: {
        ...emptyLive,
        hlBalances: [
          {
            address: '0xabc',
            name: 'test',
            venue: 'hyperliquid',
            spotUsd: 0,
            summary: {
              accountValue: 2000,
              dexAccountValue: 0,
              totalEquity: 2000,
              perpUpnl: 0,
              withdrawable: 0,
              marginUsed: 50,
              spotUsd: 0,
            },
          },
        ],
      },
      myWallets: [],
      goalsLimits: { ...DEFAULT_GOALS_LIMITS, depositUsd: 1000 },
      now: new Date('2026-05-20T12:00:00+03:00'),
    });
    expect(model.openPositions[0]?.liqEstimated).toBe(true);
    expect(model.openPositions[0]?.liqDistancePct).toBeCloseTo(10);
    expect(model.riskPanel.distances[0]?.estimated).toBe(true);
    expect(model.riskPanel.atRiskPctOfDeposit).toBeCloseTo(2.5);
  });
});

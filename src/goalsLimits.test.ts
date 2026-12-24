import { describe, expect, it } from 'vitest';
import type { Trade } from '@/types';
import {
  computeGoalsLimitsSnapshot,
  computeLosingStreak,
  dateKeyInTimeZone,
  primaryTradeFormLimitWarning,
  resolveDailyLossLimitUsd,
  timeHmInTimeZone,
} from '@/goalsLimits';
import { DEFAULT_GOALS_LIMITS, GOALS_LIMITS_TZ } from '@/goalsLimitsTypes';

function trade(partial: Partial<Trade> & Pick<Trade, 'id' | 'entryDate'>): Trade {
  return {
    market: 'crypto',
    instrumentType: 'perp',
    asset: 'BTC',
    venue: 'test',
    dex: '',
    side: 'long',
    entryPrice: 100,
    size: 1,
    quoteUnit: 'usd',
    margin: 100,
    leverage: 1,
    ...partial,
  };
}

describe('goalsLimits Europe/Minsk day', () => {
  it('dateKeyInTimeZone uses Minsk calendar (UTC+3)', () => {
    // 2026-03-15 22:30 UTC = 2026-03-16 01:30 Minsk
    const d = new Date('2026-03-15T22:30:00.000Z');
    expect(dateKeyInTimeZone(d, GOALS_LIMITS_TZ)).toBe('2026-03-16');
    expect(timeHmInTimeZone(d, GOALS_LIMITS_TZ)).toBe('01:30');
  });

  it('resolves daily loss $ and % of deposit', () => {
    expect(
      resolveDailyLossLimitUsd({
        ...DEFAULT_GOALS_LIMITS,
        dailyLossLimitValue: 200,
        dailyLossLimitMode: 'usd',
      }),
    ).toBe(200);
    expect(
      resolveDailyLossLimitUsd({
        ...DEFAULT_GOALS_LIMITS,
        dailyLossLimitValue: 2,
        dailyLossLimitMode: 'percent',
        depositUsd: 5000,
      }),
    ).toBe(100);
    expect(
      resolveDailyLossLimitUsd({
        ...DEFAULT_GOALS_LIMITS,
        dailyLossLimitValue: 2,
        dailyLossLimitMode: 'percent',
        depositUsd: null,
      }),
    ).toBeNull();
  });

  it('flags daily loss and trade-form warning without blocking semantics', () => {
    const now = new Date('2026-06-10T12:00:00+03:00');
    const trades = [
      trade({
        id: '1',
        entryDate: '2026-06-10',
        exitDate: '2026-06-10',
        exitPrice: 90,
        realizedPnl: -150,
      }),
    ];
    const snap = computeGoalsLimitsSnapshot(
      trades,
      {
        ...DEFAULT_GOALS_LIMITS,
        dailyLossLimitValue: 100,
        dailyLossLimitMode: 'usd',
      },
      now,
    );
    expect(snap.dateKey).toBe('2026-06-10');
    expect(snap.dailyLossBreached).toBe(true);
    expect(primaryTradeFormLimitWarning(snap)).toBe('dailyLoss');
  });

  it('counts max trades per day by entry date', () => {
    const now = new Date('2026-06-10T18:00:00+03:00');
    const trades = [
      trade({ id: 'a', entryDate: '2026-06-10' }),
      trade({ id: 'b', entryDate: '2026-06-10' }),
      trade({ id: 'c', entryDate: '2026-06-09' }),
    ];
    const snap = computeGoalsLimitsSnapshot(
      trades,
      { ...DEFAULT_GOALS_LIMITS, maxTradesPerDay: 2 },
      now,
    );
    expect(snap.tradesOpenedToday).toBe(2);
    expect(snap.maxTradesBreached).toBe(true);
  });

  it('computes consecutive losing streak', () => {
    const trades = [
      trade({
        id: '1',
        entryDate: '2026-06-01',
        exitDate: '2026-06-01',
        exitPrice: 110,
        realizedPnl: 10,
      }),
      trade({
        id: '2',
        entryDate: '2026-06-02',
        exitDate: '2026-06-02',
        exitPrice: 90,
        realizedPnl: -5,
      }),
      trade({
        id: '3',
        entryDate: '2026-06-03',
        exitDate: '2026-06-03',
        exitPrice: 80,
        realizedPnl: -7,
      }),
    ];
    expect(computeLosingStreak(trades)).toBe(2);
  });

  it('tracks monthly profit goal progress', () => {
    const now = new Date('2026-06-15T12:00:00+03:00');
    const trades = [
      trade({
        id: '1',
        entryDate: '2026-06-01',
        exitDate: '2026-06-05',
        exitPrice: 120,
        realizedPnl: 500,
      }),
    ];
    const snap = computeGoalsLimitsSnapshot(
      trades,
      { ...DEFAULT_GOALS_LIMITS, monthlyProfitGoalUsd: 400 },
      now,
    );
    expect(snap.monthRealizedPnl).toBeGreaterThanOrEqual(400);
    expect(snap.monthlyGoalReached).toBe(true);
  });
});

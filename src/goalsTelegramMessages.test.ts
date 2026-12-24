import { describe, expect, it, vi } from 'vitest';
import { formatDaySummaryTelegram, formatLimitBreachTelegram } from '@/goalsTelegramMessages';
import type { GoalsLimitsSnapshot } from '@/goalsLimitsTypes';

vi.mock('@/goalsTelegramApi', () => ({
  sendGoalsTelegramMessage: vi.fn(async () => ({ ok: true })),
}));

const baseSnap: GoalsLimitsSnapshot = {
  dateKey: '2026-06-10',
  monthKey: '2026-06',
  dayRealizedPnl: -120,
  dailyLossLimitUsd: 100,
  dailyLossBreached: true,
  tradesOpenedToday: 3,
  maxTradesPerDay: 2,
  maxTradesBreached: true,
  losingStreak: 0,
  maxLosingStreak: null,
  losingStreakBreached: false,
  monthRealizedPnl: 50,
  monthlyProfitGoalUsd: 1000,
  monthlyGoalReached: false,
  activeLimitKinds: ['dailyLoss', 'maxTradesPerDay'],
};

describe('goals telegram messages (no network)', () => {
  it('formats limit breach text', () => {
    const text = formatLimitBreachTelegram(baseSnap);
    expect(text).toContain('лимит');
    expect(text).toContain('2026-06-10');
    expect(text).toContain('убытка');
  });

  it('formats day summary', () => {
    const text = formatDaySummaryTelegram(baseSnap, []);
    expect(text).toContain('итог дня');
    expect(text).toContain('PnL дня');
  });
});

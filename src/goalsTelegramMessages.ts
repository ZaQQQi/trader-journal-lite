import type { GoalsLimitsSnapshot } from '@/goalsLimitsTypes';
import type { Trade } from '@/types';
import { getTradePnl, isTradeClosed } from '@/types';

export function formatLimitBreachTelegram(snapshot: GoalsLimitsSnapshot): string {
  const lines = ['⚠️ Trader Journal — лимит', `День (Minsk): ${snapshot.dateKey}`];
  if (snapshot.dailyLossBreached && snapshot.dailyLossLimitUsd != null) {
    lines.push(
      `Лимит убытка на сегодня: −$${snapshot.dailyLossLimitUsd.toFixed(2)} (факт ${snapshot.dayRealizedPnl.toFixed(2)}$)`,
    );
  }
  if (snapshot.maxTradesBreached && snapshot.maxTradesPerDay != null) {
    lines.push(
      `Макс. сделок в день: ${snapshot.maxTradesPerDay} (сегодня ${snapshot.tradesOpenedToday})`,
    );
  }
  if (snapshot.losingStreakBreached && snapshot.maxLosingStreak != null) {
    lines.push(
      `Убыточных подряд: ${snapshot.losingStreak} (лимит ${snapshot.maxLosingStreak})`,
    );
  }
  if (snapshot.monthlyGoalReached && snapshot.monthlyProfitGoalUsd != null) {
    lines.push(
      `Цель месяца достигнута: $${snapshot.monthlyProfitGoalUsd.toFixed(2)} (факт ${snapshot.monthRealizedPnl.toFixed(2)}$)`,
    );
  }
  return lines.join('\n');
}

export function formatDaySummaryTelegram(
  snapshot: GoalsLimitsSnapshot,
  trades: Trade[],
): string {
  const closedToday = trades.filter((t) => {
    if (!isTradeClosed(t)) return false;
    return (t.exitDate || '').slice(0, 10) === snapshot.dateKey;
  });
  let wins = 0;
  let losses = 0;
  for (const t of closedToday) {
    const { pnl } = getTradePnl(t);
    if (pnl > 0) wins += 1;
    else if (pnl < 0) losses += 1;
  }
  return [
    '📊 Trader Journal — итог дня',
    `День (Minsk): ${snapshot.dateKey}`,
    `Сделок открыто: ${snapshot.tradesOpenedToday}`,
    `Закрыто: ${closedToday.length} (W ${wins} / L ${losses})`,
    `PnL дня: ${snapshot.dayRealizedPnl.toFixed(2)}$`,
    `PnL месяца: ${snapshot.monthRealizedPnl.toFixed(2)}$`,
  ].join('\n');
}

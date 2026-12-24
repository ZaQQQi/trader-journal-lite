import { getTradePnl, isTradeClosed, type Trade } from '@/types';
import { closedTradeTimeMs } from '@/analytics/tradeTime';
import {
  DEFAULT_GOALS_LIMITS,
  GOALS_LIMITS_TZ,
  type GoalsLimitsConfig,
  type GoalsLimitsSnapshot,
  type LimitKind,
} from '@/goalsLimitsTypes';

/** YYYY-MM-DD in the given IANA zone (default Europe/Minsk). */
export function dateKeyInTimeZone(date: Date, timeZone: string = GOALS_LIMITS_TZ): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/** YYYY-MM in the given zone. */
export function monthKeyInTimeZone(date: Date, timeZone: string = GOALS_LIMITS_TZ): string {
  return dateKeyInTimeZone(date, timeZone).slice(0, 7);
}

/** HH:mm in zone. */
export function timeHmInTimeZone(date: Date, timeZone: string = GOALS_LIMITS_TZ): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const hour = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`;
}

function normalizeOptionalPositive(n: unknown): number | null {
  if (n == null || n === '') return null;
  const v = typeof n === 'number' ? n : Number(n);
  if (!Number.isFinite(v) || v <= 0) return null;
  return v;
}

function normalizeOptionalNonNeg(n: unknown): number | null {
  if (n == null || n === '') return null;
  const v = typeof n === 'number' ? n : Number(n);
  if (!Number.isFinite(v) || v < 0) return null;
  return v;
}

export function parseGoalsLimits(raw: unknown): GoalsLimitsConfig {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_GOALS_LIMITS };
  const o = raw as Record<string, unknown>;
  const mode = o.dailyLossLimitMode === 'percent' ? 'percent' : 'usd';
  return {
    monthlyProfitGoalUsd: normalizeOptionalPositive(o.monthlyProfitGoalUsd),
    dailyLossLimitValue: normalizeOptionalPositive(o.dailyLossLimitValue),
    dailyLossLimitMode: mode,
    depositUsd: normalizeOptionalPositive(o.depositUsd),
    maxTradesPerDay:
      normalizeOptionalPositive(o.maxTradesPerDay) != null
        ? Math.floor(normalizeOptionalPositive(o.maxTradesPerDay)!)
        : null,
    maxLosingStreak:
      normalizeOptionalPositive(o.maxLosingStreak) != null
        ? Math.floor(normalizeOptionalPositive(o.maxLosingStreak)!)
        : null,
  };
}

export function resolveDailyLossLimitUsd(config: GoalsLimitsConfig): number | null {
  const value = config.dailyLossLimitValue;
  if (value == null || value <= 0) return null;
  if (config.dailyLossLimitMode === 'percent') {
    const dep = config.depositUsd;
    if (dep == null || dep <= 0) return null;
    return (dep * value) / 100;
  }
  return value;
}

/** Calendar day key for a trade's entry (YYYY-MM-DD as stored = Minsk calendar day). */
export function tradeEntryDateKey(trade: Trade): string {
  return (trade.entryDate || '').slice(0, 10);
}

/** Calendar day key for close; falls back to entry if missing. */
export function tradeCloseDateKey(trade: Trade, timeZone: string = GOALS_LIMITS_TZ): string | null {
  if (!isTradeClosed(trade)) return null;
  if (trade.exitDate && /^\d{4}-\d{2}-\d{2}/.test(trade.exitDate)) {
    return trade.exitDate.slice(0, 10);
  }
  const ms = closedTradeTimeMs(trade);
  if (!Number.isFinite(ms)) return tradeEntryDateKey(trade) || null;
  return dateKeyInTimeZone(new Date(ms), timeZone);
}

/** Current consecutive losing streak ending at the latest closed trade. */
export function computeLosingStreak(trades: Trade[]): number {
  const closed = trades
    .filter(isTradeClosed)
    .map((trade) => ({ trade, timeMs: closedTradeTimeMs(trade) }))
    .filter((x) => Number.isFinite(x.timeMs))
    .sort((a, b) => a.timeMs - b.timeMs || a.trade.id.localeCompare(b.trade.id));

  let streak = 0;
  for (let i = closed.length - 1; i >= 0; i--) {
    const { pnl } = getTradePnl(closed[i].trade);
    if (pnl < 0) streak += 1;
    else break;
  }
  return streak;
}

export function computeGoalsLimitsSnapshot(
  trades: Trade[],
  config: GoalsLimitsConfig,
  now: Date = new Date(),
  timeZone: string = GOALS_LIMITS_TZ,
): GoalsLimitsSnapshot {
  const dateKey = dateKeyInTimeZone(now, timeZone);
  const monthKey = monthKeyInTimeZone(now, timeZone);
  const dailyLossLimitUsd = resolveDailyLossLimitUsd(config);

  let dayRealizedPnl = 0;
  let monthRealizedPnl = 0;
  let tradesOpenedToday = 0;

  for (const trade of trades) {
    if (tradeEntryDateKey(trade) === dateKey) tradesOpenedToday += 1;
    if (!isTradeClosed(trade)) continue;
    const closeKey = tradeCloseDateKey(trade, timeZone);
    if (!closeKey) continue;
    const { pnl } = getTradePnl(trade);
    if (closeKey === dateKey) dayRealizedPnl += pnl;
    if (closeKey.startsWith(monthKey)) monthRealizedPnl += pnl;
  }

  const losingStreak = computeLosingStreak(trades);
  const dailyLossBreached =
    dailyLossLimitUsd != null && dayRealizedPnl <= -dailyLossLimitUsd;
  const maxTradesBreached =
    config.maxTradesPerDay != null && tradesOpenedToday >= config.maxTradesPerDay;
  const losingStreakBreached =
    config.maxLosingStreak != null && losingStreak >= config.maxLosingStreak;
  const monthlyGoalReached =
    config.monthlyProfitGoalUsd != null &&
    monthRealizedPnl >= config.monthlyProfitGoalUsd;

  const activeLimitKinds: LimitKind[] = [];
  if (dailyLossBreached) activeLimitKinds.push('dailyLoss');
  if (maxTradesBreached) activeLimitKinds.push('maxTradesPerDay');
  if (losingStreakBreached) activeLimitKinds.push('losingStreak');
  if (monthlyGoalReached) activeLimitKinds.push('monthlyGoalReached');

  return {
    dateKey,
    monthKey,
    dayRealizedPnl,
    dailyLossLimitUsd,
    dailyLossBreached,
    tradesOpenedToday,
    maxTradesPerDay: config.maxTradesPerDay,
    maxTradesBreached,
    losingStreak,
    maxLosingStreak: config.maxLosingStreak,
    losingStreakBreached,
    monthRealizedPnl,
    monthlyProfitGoalUsd: config.monthlyProfitGoalUsd,
    monthlyGoalReached,
    activeLimitKinds,
  };
}

/** Primary trade-form warning when a hard limit is active (does not block). */
export function primaryTradeFormLimitWarning(snapshot: GoalsLimitsSnapshot): LimitKind | null {
  if (snapshot.dailyLossBreached) return 'dailyLoss';
  if (snapshot.maxTradesBreached) return 'maxTradesPerDay';
  if (snapshot.losingStreakBreached) return 'losingStreak';
  return null;
}

export function clampGoalsLimitsDraft(partial: Partial<GoalsLimitsConfig>): GoalsLimitsConfig {
  return parseGoalsLimits({ ...DEFAULT_GOALS_LIMITS, ...partial });
}

export function optionalNumberFromInput(raw: string): number | null {
  const t = raw.trim().replace(',', '.');
  if (!t) return null;
  return normalizeOptionalNonNeg(Number(t));
}

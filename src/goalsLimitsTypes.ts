/** Goals & risk limits (all optional). Day boundary: Europe/Minsk. */

export const GOALS_LIMITS_TZ = 'Europe/Minsk';

export type DailyLossMode = 'usd' | 'percent';

export type GoalsLimitsConfig = {
  /** Monthly profit target in USD (closed PnL). Empty/0 = off. */
  monthlyProfitGoalUsd: number | null;
  /** Daily loss limit amount; null = off. */
  dailyLossLimitValue: number | null;
  dailyLossLimitMode: DailyLossMode;
  /**
   * Deposit used when dailyLossLimitMode === 'percent'.
   * Required for % mode to be active.
   */
  depositUsd: number | null;
  /** Max new trades (by entry date) per Minsk calendar day. */
  maxTradesPerDay: number | null;
  /** Max consecutive closed losses (by exit time). */
  maxLosingStreak: number | null;
};

export type GoalsTelegramConfig = {
  /** Notify when a configured limit is reached/exceeded. */
  notifyLimits: boolean;
  /** Optional end-of-day summary. */
  notifyDaySummary: boolean;
  /** HH:mm in Europe/Minsk. */
  daySummaryTime: string;
  /** Id from telegram-bots.json (read-only). */
  botId: string;
};

export const DEFAULT_GOALS_LIMITS: GoalsLimitsConfig = {
  monthlyProfitGoalUsd: null,
  dailyLossLimitValue: null,
  dailyLossLimitMode: 'usd',
  depositUsd: null,
  maxTradesPerDay: null,
  maxLosingStreak: null,
};

export const DEFAULT_GOALS_TELEGRAM: GoalsTelegramConfig = {
  notifyLimits: false,
  notifyDaySummary: false,
  daySummaryTime: '21:00',
  botId: '',
};

export type LimitKind =
  | 'dailyLoss'
  | 'maxTradesPerDay'
  | 'losingStreak'
  | 'monthlyGoalReached';

export type GoalsLimitsSnapshot = {
  dateKey: string;
  monthKey: string;
  /** Realized PnL for closed trades with exit on dateKey (Minsk). */
  dayRealizedPnl: number;
  /** Absolute daily loss limit in USD (resolved from $ or %). null if off. */
  dailyLossLimitUsd: number | null;
  dailyLossBreached: boolean;
  tradesOpenedToday: number;
  maxTradesPerDay: number | null;
  maxTradesBreached: boolean;
  losingStreak: number;
  maxLosingStreak: number | null;
  losingStreakBreached: boolean;
  monthRealizedPnl: number;
  monthlyProfitGoalUsd: number | null;
  monthlyGoalReached: boolean;
  /** Human-readable warnings for trade form (RU default keys resolved by UI). */
  activeLimitKinds: LimitKind[];
};

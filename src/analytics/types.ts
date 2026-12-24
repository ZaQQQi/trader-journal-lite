import type { Trade } from '@/types';
import type { TradeRiskKind } from '@/analytics/risk';

/** Period filter for the analytics screen (aligned with cashflow ranges). */
export type AnalyticsRangeId = '7d' | '30d' | '90d' | '180d' | 'ytd' | 'all';

export type AnalyticsFilters = {
  range: AnalyticsRangeId;
  /** Empty / 'all' = no venue filter. Matches venue or dex (case-insensitive). */
  venue: string;
  /** Empty / 'all' = no asset filter. */
  asset: string;
  /** 'all' = all wallets; `__none__` = без кошелька; else normalized address. */
  wallet?: string;
  /** Optional absolute bounds (ms); when set, override `range`. */
  fromMs?: number;
  toMs?: number;
};

export type DowHourGridCell = {
  pnl: number;
  count: number;
};

export type VenueFilterOption = {
  value: string;
  label: string;
};

export type WalletComparisonRow = {
  walletKey: string;
  label: string;
  closedCount: number;
  totalPnl: number;
  winRate: number | null;
  expectancy: number | null;
  profitFactor: number | null;
  maxDrawdown: number;
};

export type WalletComparisonSortKey =
  | 'label'
  | 'closedCount'
  | 'totalPnl'
  | 'winRate'
  | 'expectancy'
  | 'profitFactor'
  | 'maxDrawdown';

export type StreakStats = {
  maxWinStreak: number;
  maxLossStreak: number;
  currentStreak: number;
  /** 'win' | 'loss' | null when no closed trades or last was breakeven. */
  currentKind: 'win' | 'loss' | null;
};

export type HoldingDurationStats = {
  avgWinMs: number | null;
  avgLossMs: number | null;
  avgAllMs: number | null;
  winSampleCount: number;
  lossSampleCount: number;
};

export type FeesFundingSummary = {
  totalFees: number;
  totalFunding: number;
  realizedPnl: number;
  /** null when no fee/funding fields on any closed trade in sample. */
  hasData: boolean;
};

export type WalletEquityLine = {
  walletKey: string;
  label: string;
  curve: EquityPoint[];
};

/** Closed trade with journal PnL and optional R-multiple. */
export type ClosedTradePoint = {
  trade: Trade;
  pnl: number;
  pnlPct: number;
  /** Exit timestamp used for curves / heatmaps (ms). */
  timeMs: number;
  /** PnL / risk; null when risk cannot be determined. */
  rMultiple: number | null;
  /** How risk was derived; `margin` is legacy fallback (return on margin). */
  riskKind: TradeRiskKind | null;
};

export type PerformanceSummary = {
  closedCount: number;
  openCount: number;
  totalPnl: number;
  wins: number;
  losses: number;
  breakeven: number;
  /** Win rate in percent 0–100; null when no closed trades. */
  winRate: number | null;
  avgWin: number | null;
  /** Average of losing trade PnLs (negative or zero). */
  avgLoss: number | null;
  /** Gross wins / |gross losses|; null when no losses. Infinity-safe via null when losses=0 and wins>0 → null with flag. */
  profitFactor: number | null;
  /** Average PnL per closed trade (expectancy in $). */
  expectancy: number | null;
  /** Mean R-multiple over trades that have risk; null if none. */
  avgR: number | null;
  rSampleCount: number;
  /** Count of R samples that used margin fallback (not true risk). */
  marginFallbackCount: number;
  /** Closed trades with no derivable risk. */
  rNoRiskCount: number;
  /** R samples from explicit riskAmount. */
  rRiskAmountCount: number;
  /** R samples from stop-based risk. */
  rStopLossCount: number;
};

export type EquityPoint = {
  timeMs: number;
  /** Cumulative realized PnL after this trade. */
  equity: number;
  /** Equity − running peak (≤ 0). */
  drawdown: number;
  /** drawdown / peak * 100; 0 when peak ≤ 0. */
  drawdownPct: number;
};

export type DrawdownStats = {
  /** Max peak-to-trough drop as a positive magnitude. */
  maxDrawdown: number;
  maxDrawdownPct: number;
  /** Longest continuous underwater period (ms); null if never underwater. */
  durationMs: number | null;
  peakEquity: number;
  troughEquity: number;
};

export type HeatCell = {
  /** 0 = Sunday … 6 = Saturday (local). */
  dow: number;
  /** 0–23 local hour. */
  hour: number;
  pnl: number;
  count: number;
};

export type CalendarDayCell = {
  /** YYYY-MM-DD local. */
  dateKey: string;
  pnl: number;
  count: number;
};

export type SliceRow = {
  key: string;
  count: number;
  pnl: number;
  wins: number;
  losses: number;
  winRate: number | null;
  avgPnl: number | null;
};

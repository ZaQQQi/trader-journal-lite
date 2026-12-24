export const ANALYSIS_VENUES = ['hyperliquid', 'binance', 'bybit', 'okx'] as const;

export type AnalysisVenueId = (typeof ANALYSIS_VENUES)[number];

/** Площадки в таблице «Обзор» (без OKX — только вкладка «По площадке»). */
export const ANALYSIS_OVERVIEW_VENUES = ['hyperliquid', 'binance', 'bybit'] as const;

export type AnalysisOverviewVenueId = (typeof ANALYSIS_OVERVIEW_VENUES)[number];

/** Топ активы для сравнения funding / OI между площадками. */
export const ANALYSIS_TOP_ASSETS = [
  'BTC',
  'ETH',
  'SOL',
  'BNB',
  'XRP',
  'DOGE',
  'AVAX',
  'LINK',
  'HYPE',
  'ARB',
  'OP',
  'WIF',
  'SUI',
  'TON',
  'NEAR',
  'SILVER',
  'GOLD',
] as const;

export type AnalysisAsset = (typeof ANALYSIS_TOP_ASSETS)[number];

export type VenueAssetMetrics = {
  venue: AnalysisVenueId;
  asset: string;
  markPrice: number | null;
  /** Ставка funding за 8ч (доля: 0.0001 = 0.01%). */
  fundingRate8h: number | null;
  openInterestUsd: number | null;
  volume24hUsd: number | null;
  /** Long/short account ratio (>1 — больше лонгов). */
  longShortRatio: number | null;
};

export type AnalysisSnapshot = {
  rows: VenueAssetMetrics[];
  errors: Partial<Record<AnalysisVenueId, string>>;
  fetchedAt: number;
  interval: AnalysisInterval;
  trends: AnalysisMetricTrends;
};

export type AnalysisTab = 'overview' | 'venues' | 'liquidations';

export const ANALYSIS_INTERVALS = ['1h', '4h', '8h', '24h', '1w', '1M'] as const;

export type AnalysisInterval = (typeof ANALYSIS_INTERVALS)[number];

/** Направление изменения метрики относительно выбранного интервала. */
export type MetricTrend = 'up' | 'down' | null;

export type MetricChange = {
  trend: MetricTrend;
  /** Изменение в % относительно начала интервала. */
  pct: number | null;
};

export type AnalysisMetricTrends = Record<
  string,
  {
    openInterestUsd: MetricChange;
    volume24hUsd: MetricChange;
  }
>;

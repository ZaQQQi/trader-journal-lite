import type {
  AnalysisInterval,
  AnalysisSnapshot,
  AnalysisVenueId,
  VenueAssetMetrics,
} from '@/analysisTypes';

export function analysisTrendKey(venue: AnalysisVenueId, asset: string): string {
  return `${venue}:${asset}`;
}

export async function fetchDerivativesAnalysis(interval: AnalysisInterval = '1h'): Promise<AnalysisSnapshot> {
  const res = await fetch(`/api/derivatives-analysis?interval=${encodeURIComponent(interval)}`);
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `Analysis fetch failed (${res.status})`);
  }
  return (await res.json()) as AnalysisSnapshot;
}

export function coinglassLongShortUrl(asset: string, venue: AnalysisVenueId): string {
  const coin = asset.toUpperCase();
  if (venue === 'hyperliquid') {
    return `https://www.coinglass.com/tv/ru/Hyperliquid_${coin}USDT`;
  }
  return liquidationMapUrl(asset, venue);
}

export function formatFundingRate8h(rate: number | null | undefined): string {
  if (rate == null || !Number.isFinite(rate)) return '—';
  const pct = rate * 100;
  const sign = pct >= 0 ? '+' : '';
  return `${sign}${pct.toLocaleString('ru-RU', { minimumFractionDigits: 4, maximumFractionDigits: 4 })}%`;
}

/** Короткий формат для компактных таблиц обзора. */
export function formatFundingRate8hCompact(rate: number | null | undefined): string {
  if (rate == null || !Number.isFinite(rate)) return '—';
  const pct = rate * 100;
  const sign = pct >= 0 ? '+' : '';
  return `${sign}${pct.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 3 })}%`;
}

export function fundingColor(rate: number | null | undefined): string {
  if (rate == null || !Number.isFinite(rate) || Math.abs(rate) < 1e-8) return 'text-ink-400';
  return rate >= 0 ? 'text-success' : 'text-danger';
}

export function metricsForAsset(
  rows: VenueAssetMetrics[],
  asset: string,
): Map<AnalysisVenueId, VenueAssetMetrics> {
  const map = new Map<AnalysisVenueId, VenueAssetMetrics>();
  for (const row of rows) {
    if (row.asset === asset) map.set(row.venue, row);
  }
  return map;
}

export function metricsForVenue(rows: VenueAssetMetrics[], venue: AnalysisVenueId): VenueAssetMetrics[] {
  return rows
    .filter((row) => row.venue === venue)
    .sort((a, b) => (b.openInterestUsd ?? 0) - (a.openInterestUsd ?? 0));
}

export function liquidationMapUrl(asset: string, venue: AnalysisVenueId): string {
  const coin = asset.toUpperCase();
  if (venue === 'hyperliquid') {
    return `https://www.coinglass.com/tv/ru/Hyperliquid_${coin}USDT`;
  }
  if (venue === 'binance') {
    return `https://www.coinglass.com/tv/ru/Binance_${coin}USDT`;
  }
  if (venue === 'bybit') {
    return `https://www.coinglass.com/tv/ru/Bybit_${coin}USDT`;
  }
  return `https://www.coinglass.com/tv/ru/OKX_${coin}-USDT`;
}

export function coinglassHeatmapUrl(asset: string): string {
  return `https://www.coinglass.com/pro/futures/LiquidationHeatMap?coin=${asset.toUpperCase()}`;
}

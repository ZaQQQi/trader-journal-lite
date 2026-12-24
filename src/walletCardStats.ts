import type { HlHistoryPoint, HlWalletSnapshot } from '@/hyperliquidApi';
import {
  chartSeries,
  pickPortfolioBucket,
  resolveContractBias,
  resolvePeriodPerf,
} from '@/whaleTraderMetrics';

export type WalletTagId =
  | 'whale'
  | 'large'
  | 'neutral'
  | 'bullish'
  | 'bearish'
  | 'largeGain'
  | 'loss'
  | 'longTerm';

export type WalletCardModel = {
  equity: number;
  perpEquity: number;
  spotEquity: number;
  netPnl: number;
  longPnl: number;
  shortPnl: number;
  positions: number;
  maxDrawdownPct: number | null;
  sharpe: number | null;
  pnlSeries: HlHistoryPoint[];
  tags: WalletTagId[];
};

/** Peak-to-trough drop on a positive equity curve, in percent. */
export function maxDrawdownPct(values: number[]): number | null {
  let peak = Number.NEGATIVE_INFINITY;
  let worst = 0;
  let seen = false;
  for (const value of values) {
    if (!Number.isFinite(value) || value <= 0) continue;
    seen = true;
    if (value > peak) peak = value;
    const drop = (peak - value) / peak;
    if (drop > worst) worst = drop;
  }
  if (!seen) return null;
  return worst * 100;
}

/** Mean return / stdev. Null when the curve is too short or flat. */
export function sharpeFromEquity(values: number[]): number | null {
  const returns: number[] = [];
  for (let i = 1; i < values.length; i += 1) {
    const prev = values[i - 1];
    const next = values[i];
    if (!Number.isFinite(prev) || !Number.isFinite(next) || prev <= 0) continue;
    returns.push((next - prev) / prev);
  }
  if (returns.length < 8) return null;
  const mean = returns.reduce((sum, value) => sum + value, 0) / returns.length;
  const variance =
    returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / returns.length;
  const deviation = Math.sqrt(variance);
  if (deviation === 0) return null;
  return mean / deviation;
}

function downsample(points: HlHistoryPoint[], limit: number): HlHistoryPoint[] {
  if (points.length <= limit) return points;
  const step = (points.length - 1) / (limit - 1);
  const out: HlHistoryPoint[] = [];
  for (let i = 0; i < limit; i += 1) {
    out.push(points[Math.round(i * step)]!);
  }
  return out;
}

export function buildWalletCardModel(snapshot: HlWalletSnapshot): WalletCardModel {
  const bucket = pickPortfolioBucket(snapshot.portfolio, 'all', 'allTime');
  const perf = resolvePeriodPerf(bucket);
  const equity = snapshot.summary.totalEquity;
  const history = bucket?.accountValueHistory ?? [];
  const values = history.map((point) => point.v);
  const spanMs = history.length >= 2 ? history[history.length - 1]!.t - history[0]!.t : 0;
  const bias = resolveContractBias(snapshot.positions);
  const tags: WalletTagId[] = [];
  if (equity >= 1_000_000) tags.push('whale');
  else if (equity >= 100_000) tags.push('large');
  tags.push(
    bias.level === 'bullish' || bias.level === 'veryBullish'
      ? 'bullish'
      : bias.level === 'bearish' || bias.level === 'veryBearish'
        ? 'bearish'
        : 'neutral',
  );
  if (perf.pnl >= 1_000_000 || (perf.pnlPct != null && perf.pnlPct >= 100)) tags.push('largeGain');
  else if (perf.pnl < 0) tags.push('loss');
  if (spanMs >= 90 * 24 * 60 * 60 * 1000) tags.push('longTerm');

  let longPnl = 0;
  let shortPnl = 0;
  for (const position of snapshot.positions) {
    if (position.side === 'short') shortPnl += position.unrealizedPnl;
    else longPnl += position.unrealizedPnl;
  }

  return {
    equity,
    perpEquity: snapshot.summary.accountValue,
    spotEquity: snapshot.summary.spotUsd,
    netPnl: perf.pnl,
    longPnl,
    shortPnl,
    positions: snapshot.positions.length,
    maxDrawdownPct: maxDrawdownPct(values),
    sharpe: sharpeFromEquity(values),
    pnlSeries: downsample(chartSeries(bucket, 'pnl'), 80),
    tags,
  };
}

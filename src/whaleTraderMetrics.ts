import type {
  HlAccountSummary,
  HlHistoryPoint,
  HlOpenOrder,
  HlPortfolio,
  HlPortfolioBucket,
  HlPortfolioPeriodKey,
  HlWalletPosition,
} from '@/hyperliquidApi';
import type { TradeSide } from '@/types';

export type ContractBiasLevel =
  | 'veryBullish'
  | 'bullish'
  | 'neutral'
  | 'bearish'
  | 'veryBearish'
  | 'flat';

export type ContractBias = {
  level: ContractBiasLevel;
  /** Short notional share 0..1 (1 = all short). */
  shortRatio: number;
  longNotional: number;
  shortNotional: number;
  totalNotional: number;
};

export type PeriodScope = 'all' | 'perp';
export type ChartMetric = 'capital' | 'pnl';

export function sumPositionNotional(positions: HlWalletPosition[]): {
  longNotional: number;
  shortNotional: number;
  totalNotional: number;
} {
  let longNotional = 0;
  let shortNotional = 0;
  for (const pos of positions) {
    const ntl = pos.positionValue > 0 ? pos.positionValue : Math.abs(pos.signedSize) * pos.entryPrice;
    if (pos.side === 'long') longNotional += ntl;
    else shortNotional += ntl;
  }
  return {
    longNotional,
    shortNotional,
    totalNotional: longNotional + shortNotional,
  };
}

/** Hyperbot-style contract bias from open notional. */
export function resolveContractBias(positions: HlWalletPosition[]): ContractBias {
  const { longNotional, shortNotional, totalNotional } = sumPositionNotional(positions);
  if (totalNotional <= 0) {
    return {
      level: 'flat',
      shortRatio: 0.5,
      longNotional: 0,
      shortNotional: 0,
      totalNotional: 0,
    };
  }
  const shortRatio = shortNotional / totalNotional;
  let level: ContractBiasLevel = 'neutral';
  if (shortRatio >= 0.85) level = 'veryBearish';
  else if (shortRatio >= 0.65) level = 'bearish';
  else if (shortRatio <= 0.15) level = 'veryBullish';
  else if (shortRatio <= 0.35) level = 'bullish';
  return { level, shortRatio, longNotional, shortNotional, totalNotional };
}

/** Account leverage ≈ open notional / total equity (Hyperbot "кредитное плечо"). */
export function resolveAccountLeverage(totalNotional: number, totalEquity: number): number {
  if (!(totalEquity > 0) || !(totalNotional > 0)) return 0;
  return totalNotional / totalEquity;
}

export function pickPortfolioBucket(
  portfolio: HlPortfolio | null,
  scope: PeriodScope,
  period: HlPortfolioPeriodKey,
): HlPortfolioBucket | null {
  if (!portfolio) return null;
  return (scope === 'perp' ? portfolio.perp : portfolio.all)[period] ?? null;
}

export function lastHistoryValue(points: HlHistoryPoint[]): number | null {
  if (!points.length) return null;
  const v = points[points.length - 1]?.v;
  return v != null && Number.isFinite(v) ? v : null;
}

export type PeriodPerf = {
  pnl: number;
  volume: number;
  /** ROI vs implied start equity (end − pnl), when start > 0. */
  pnlPct: number | null;
  equity: number | null;
};

export function resolvePeriodPerf(bucket: HlPortfolioBucket | null): PeriodPerf {
  if (!bucket) return { pnl: 0, volume: 0, pnlPct: null, equity: null };
  const pnl = lastHistoryValue(bucket.pnlHistory) ?? 0;
  const equity = lastHistoryValue(bucket.accountValueHistory);
  const start = equity != null ? equity - pnl : null;
  const pnlPct = start != null && start > 1e-6 ? (pnl / start) * 100 : null;
  return {
    pnl,
    volume: bucket.volume,
    pnlPct,
    equity,
  };
}

export function chartSeries(
  bucket: HlPortfolioBucket | null,
  metric: ChartMetric,
): HlHistoryPoint[] {
  if (!bucket) return [];
  return metric === 'pnl' ? bucket.pnlHistory : bucket.accountValueHistory;
}

export function formatCompactUsd(n: number): string {
  if (!Number.isFinite(n)) return '—';
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

/** Peak-to-trough drawdown of an equity / PnL series, in percent of the peak. */
export function resolveMaxDrawdownPct(points: HlHistoryPoint[]): number | null {
  if (points.length < 2) return null;
  let peak = points[0]!.v;
  let maxDd = 0;
  for (const point of points) {
    if (point.v > peak) peak = point.v;
    if (peak > 1e-9) {
      const dd = ((peak - point.v) / peak) * 100;
      if (dd > maxDd) maxDd = dd;
    }
  }
  return maxDd;
}

export function resolveWithdrawablePct(withdrawable: number, accountValue: number): number | null {
  if (!(accountValue > 0) || !Number.isFinite(withdrawable)) return null;
  return (withdrawable / accountValue) * 100;
}

export function resolveMarginUsedRatio(marginUsed: number, accountValue: number): number | null {
  if (!(accountValue > 0) || !Number.isFinite(marginUsed)) return null;
  return (marginUsed / accountValue) * 100;
}

export function resolveAccountRoe(upnl: number, marginUsed: number): number | null {
  if (!(marginUsed > 0) || !Number.isFinite(upnl)) return null;
  return (upnl / marginUsed) * 100;
}

export function resolveLiquidationDistancePct(
  side: TradeSide,
  markPrice: number | undefined,
  liquidationPrice: number | undefined,
): number | null {
  if (
    markPrice == null ||
    liquidationPrice == null ||
    !(markPrice > 0) ||
    !(liquidationPrice > 0)
  ) {
    return null;
  }
  const raw =
    side === 'long'
      ? ((markPrice - liquidationPrice) / markPrice) * 100
      : ((liquidationPrice - markPrice) / markPrice) * 100;
  return Number.isFinite(raw) ? raw : null;
}

export type LiqDotTone = 'safe' | 'warn' | 'danger' | 'empty';

export function resolveLiqDots(distancePct: number | null): { filled: number; tone: LiqDotTone } {
  if (distancePct == null) return { filled: 0, tone: 'empty' };
  if (distancePct >= 40) return { filled: 5, tone: 'safe' };
  if (distancePct >= 25) return { filled: 4, tone: 'safe' };
  if (distancePct >= 15) return { filled: 3, tone: 'warn' };
  if (distancePct >= 8) return { filled: 2, tone: 'warn' };
  return { filled: 1, tone: 'danger' };
}

export type PositionTpSl = {
  takeProfit: number | null;
  stopLoss: number | null;
};

function orderTriggerPx(order: HlOpenOrder): number | null {
  if (order.triggerPrice != null && order.triggerPrice > 0) return order.triggerPrice;
  if (order.price > 0) return order.price;
  return null;
}

function classifyTpSl(
  order: HlOpenOrder,
  side: TradeSide,
  markPrice: number | undefined,
): 'tp' | 'sl' | null {
  const type = order.orderType.toLowerCase();
  if (type.includes('take')) return 'tp';
  if (type.includes('stop')) return 'sl';
  if (!order.reduceOnly && !type.includes('trigger')) return null;
  const px = orderTriggerPx(order);
  if (px == null) return null;
  const ref = markPrice != null && markPrice > 0 ? markPrice : px;
  if (side === 'long') return px >= ref ? 'tp' : 'sl';
  return px <= ref ? 'tp' : 'sl';
}

/** Map reduce-only / trigger open orders onto a position's TP and SL. */
export function resolvePositionTpSl(
  orders: HlOpenOrder[],
  position: Pick<HlWalletPosition, 'asset' | 'side' | 'dex' | 'markPrice'>,
): PositionTpSl {
  let takeProfit: number | null = null;
  let stopLoss: number | null = null;
  const closeSide = position.side === 'long' ? 'sell' : 'buy';
  for (const order of orders) {
    if (order.coin !== position.asset) continue;
    if (order.dex !== position.dex) continue;
    if (order.side !== closeSide) continue;
    const kind = classifyTpSl(order, position.side, position.markPrice);
    const px = orderTriggerPx(order);
    if (kind == null || px == null) continue;
    if (kind === 'tp' && takeProfit == null) takeProfit = px;
    if (kind === 'sl' && stopLoss == null) stopLoss = px;
  }
  return { takeProfit, stopLoss };
}

export type EquityBreakdownSlice = { key: 'main' | 'dex' | 'spot'; value: number };

/** Perp main + DEX/HIP-3 + spot — should match `totalEquity` when HL snapshots are in sync. */
export function resolveAccountEquityBreakdown(summary: HlAccountSummary): {
  mainPerp: number;
  dexPerp: number;
  spot: number;
  partsSum: number;
  totalEquity: number;
  donutSlices: EquityBreakdownSlice[];
} {
  const mainPerp = summary.accountValue;
  const dexPerp = summary.dexAccountValue ?? 0;
  const spot = summary.spotUsd;
  const partsSum = mainPerp + dexPerp + spot;
  const donutSlices: EquityBreakdownSlice[] = [
    { key: 'main', value: mainPerp },
    ...(dexPerp > 1e-6 ? [{ key: 'dex' as const, value: dexPerp }] : []),
    ...(spot > 1e-6 ? [{ key: 'spot' as const, value: spot }] : []),
  ];
  return {
    mainPerp,
    dexPerp,
    spot,
    partsSum,
    totalEquity: summary.totalEquity,
    donutSlices,
  };
}

export const EQUITY_DONUT_COLORS: Record<EquityBreakdownSlice['key'], string> = {
  main: '#e8b644',
  dex: '#c49a6c',
  spot: '#6ee7b7',
};

export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function isWithinLastWeek(timeMs: number, nowMs: number = Date.now()): boolean {
  return timeMs >= nowMs - WEEK_MS;
}

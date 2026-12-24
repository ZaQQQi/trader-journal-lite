import {
  getTradePnl,
  isPerpTrade,
  isTradeClosed,
  isTradeOpen,
  type Trade,
} from '@/types';
import { tradeFees, tradeFunding, tradeNetPnl } from '@/tradeFeeFunding';
import {
  filterTradesByPeriod,
  isAllTimePeriod,
  tradeFeesInPeriod,
  tradeFundingInPeriod,
  tradeNetPnlInPeriod,
  type JournalPeriodRange,
} from '@/journalPeriodFilter';

/** HL-style stats scope: all instruments vs perps only. */
export type SummaryInstrumentScope = 'perps_spot' | 'perps';

export function filterTradesForSummaryScope(
  trades: Trade[],
  scope: SummaryInstrumentScope,
): Trade[] {
  if (scope === 'perps') return trades.filter(isPerpTrade);
  return trades;
}

export type TradePnlLookupMeta = {
  marginUsed?: number;
  unrealizedPnl?: number;
};

export type ClosedTradeStats = {
  count: number;
  /** Gross realized (as getTradePnl / closeFillPnl). */
  totalPnl: number;
  totalFees: number;
  totalFunding: number;
  /** Gross − fees + funding. */
  totalNetPnl: number;
  avgPnl: number;
  wins: number;
  losses: number;
  breakeven: number;
  winrate: number;
  /** Sum of positive PnL. */
  grossProfit: number;
  /** Sum of negative PnL (≤ 0). */
  grossLoss: number;
  avgWin: number;
  avgLoss: number;
  /** grossProfit / |grossLoss|; null when no losses. */
  profitFactor: number | null;
  best: Trade | null;
  worst: Trade | null;
};

export type OpenTradeStats = {
  count: number;
  /** Gross uPnL. */
  totalUnrealizedPnl: number;
  totalFees: number;
  totalFunding: number;
  /** Gross uPnL − open fees + funding. */
  totalNetPnl: number;
  wins: number;
  losses: number;
  breakeven: number;
  grossProfit: number;
  grossLoss: number;
  best: Trade | null;
  worst: Trade | null;
};

/** Combined open+closed stats for the current table selection. */
export type SummaryTradeStats = {
  open: OpenTradeStats;
  closed: ClosedTradeStats;
  /** Gross: Realized + uPnL. */
  totalPnl: number;
  totalFees: number;
  totalFunding: number;
  /** Net: Gross − fees + funding (main figure). */
  totalNetPnl: number;
  /** Open + closed trade count. */
  totalCount: number;
  /** Positive net PnL trades across open+closed. */
  plusCount: number;
  plusSum: number;
  /** Negative net PnL trades across open+closed. */
  minusCount: number;
  minusSum: number;
};

function tradePnl(
  trade: Trade,
  prices?: Map<string, number>,
  metaMap?: Map<string, TradePnlLookupMeta>,
): number {
  const meta = metaMap?.get(trade.id);
  return getTradePnl(trade, prices, {
    marginUsed: meta?.marginUsed,
    unrealizedPnl: meta?.unrealizedPnl,
  }).pnl;
}

function tradeNet(
  trade: Trade,
  prices?: Map<string, number>,
  metaMap?: Map<string, TradePnlLookupMeta>,
  periodRange?: JournalPeriodRange | null,
): number {
  const meta = metaMap?.get(trade.id);
  const opts = {
    marginUsed: meta?.marginUsed,
    unrealizedPnl: meta?.unrealizedPnl,
  };
  if (periodRange && !isAllTimePeriod(periodRange)) {
    return tradeNetPnlInPeriod(trade, periodRange, prices, opts, periodNowMs(periodRange));
  }
  return tradeNetPnl(trade, prices, opts);
}

function periodNowMs(periodRange: JournalPeriodRange): number {
  return typeof periodRange.toMs === 'number' && Number.isFinite(periodRange.toMs)
    ? periodRange.toMs
    : Date.now();
}

function feesOf(trade: Trade, periodRange?: JournalPeriodRange | null): number {
  if (periodRange && !isAllTimePeriod(periodRange)) {
    return tradeFeesInPeriod(trade, periodRange, periodNowMs(periodRange));
  }
  return tradeFees(trade);
}

function fundingOf(trade: Trade, periodRange?: JournalPeriodRange | null): number {
  if (periodRange && !isAllTimePeriod(periodRange)) {
    return tradeFundingInPeriod(trade, periodRange, periodNowMs(periodRange));
  }
  return tradeFunding(trade);
}

export function computeClosedStats(
  closed: Trade[],
  periodRange?: JournalPeriodRange | null,
): ClosedTradeStats {
  let totalPnl = 0;
  let totalFees = 0;
  let totalFunding = 0;
  let totalNetPnl = 0;
  let wins = 0;
  let losses = 0;
  let breakeven = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let best: Trade | null = null;
  let worst: Trade | null = null;

  for (const trade of closed) {
    const pnl = tradePnl(trade);
    const net = tradeNet(trade, undefined, undefined, periodRange);
    totalPnl += pnl;
    totalFees += feesOf(trade, periodRange);
    totalFunding += fundingOf(trade, periodRange);
    totalNetPnl += net;
    if (pnl > 0) {
      wins += 1;
      grossProfit += pnl;
    } else if (pnl < 0) {
      losses += 1;
      grossLoss += pnl;
    } else {
      breakeven += 1;
    }
    if (!best || pnl > tradePnl(best)) best = trade;
    if (!worst || pnl < tradePnl(worst)) worst = trade;
  }

  const absLoss = Math.abs(grossLoss);
  return {
    count: closed.length,
    totalPnl,
    totalFees,
    totalFunding,
    totalNetPnl,
    avgPnl: closed.length > 0 ? totalPnl / closed.length : 0,
    wins,
    losses,
    breakeven,
    winrate: closed.length > 0 ? (wins / closed.length) * 100 : 0,
    grossProfit,
    grossLoss,
    avgWin: wins > 0 ? grossProfit / wins : 0,
    avgLoss: losses > 0 ? grossLoss / losses : 0,
    profitFactor: absLoss > 0 ? grossProfit / absLoss : null,
    best,
    worst,
  };
}

export function computeOpenStats(
  open: Trade[],
  prices?: Map<string, number>,
  metaMap?: Map<string, TradePnlLookupMeta>,
  periodRange?: JournalPeriodRange | null,
): OpenTradeStats {
  let totalUnrealizedPnl = 0;
  let totalFees = 0;
  let totalFunding = 0;
  let totalNetPnl = 0;
  let wins = 0;
  let losses = 0;
  let breakeven = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let best: Trade | null = null;
  let worst: Trade | null = null;

  for (const trade of open) {
    const pnl = tradePnl(trade, prices, metaMap);
    const net = tradeNet(trade, prices, metaMap, periodRange);
    totalUnrealizedPnl += pnl;
    totalFees += feesOf(trade, periodRange);
    totalFunding += fundingOf(trade, periodRange);
    totalNetPnl += net;
    if (pnl > 0) {
      wins += 1;
      grossProfit += pnl;
    } else if (pnl < 0) {
      losses += 1;
      grossLoss += pnl;
    } else {
      breakeven += 1;
    }
    if (!best || pnl > tradePnl(best, prices, metaMap)) best = trade;
    if (!worst || pnl < tradePnl(worst, prices, metaMap)) worst = trade;
  }

  return {
    count: open.length,
    totalUnrealizedPnl,
    totalFees,
    totalFunding,
    totalNetPnl,
    wins,
    losses,
    breakeven,
    grossProfit,
    grossLoss,
    best,
    worst,
  };
}

export function closedTradesFromSelection(trades: Trade[]): Trade[] {
  return trades.filter(isTradeClosed);
}

export function openTradesFromSelection(trades: Trade[]): Trade[] {
  return trades.filter(isTradeOpen);
}

/**
 * Aggregate open + closed stats for the current filter selection.
 * Winrate / profit factor stay closed-only; totals combine both sides.
 * `scope` mirrors HL portfolio toggle (Perps + Spot vs Perps).
 */
export function computeSummaryStats(
  trades: Trade[],
  prices?: Map<string, number>,
  metaMap?: Map<string, TradePnlLookupMeta>,
  scope: SummaryInstrumentScope = 'perps_spot',
  periodRange?: JournalPeriodRange | null,
): SummaryTradeStats {
  const scoped = filterTradesForSummaryScope(trades, scope);
  const perioded =
    periodRange && !isAllTimePeriod(periodRange)
      ? filterTradesByPeriod(scoped, periodRange)
      : scoped;
  const open = computeOpenStats(
    openTradesFromSelection(perioded),
    prices,
    metaMap,
    periodRange,
  );
  const closed = computeClosedStats(closedTradesFromSelection(perioded), periodRange);
  let plusCount = 0;
  let plusSum = 0;
  let minusCount = 0;
  let minusSum = 0;
  for (const trade of perioded) {
    const net = tradeNet(trade, prices, metaMap, periodRange);
    if (net > 0) {
      plusCount += 1;
      plusSum += net;
    } else if (net < 0) {
      minusCount += 1;
      minusSum += net;
    }
  }
  return {
    open,
    closed,
    totalPnl: closed.totalPnl + open.totalUnrealizedPnl,
    totalFees: closed.totalFees + open.totalFees,
    totalFunding: closed.totalFunding + open.totalFunding,
    totalNetPnl: closed.totalNetPnl + open.totalNetPnl,
    totalCount: open.count + closed.count,
    plusCount,
    plusSum,
    minusCount,
    minusSum,
  };
}

export function formatProfitFactor(value: number | null): string {
  if (value == null) return '—';
  if (!Number.isFinite(value)) return '∞';
  return value.toLocaleString('ru-RU', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

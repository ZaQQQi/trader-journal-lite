import type { Trade } from '@/types';
import {
  formatTradeWalletLabel,
  resolveTradeWalletAddress,
  WALLET_FILTER_NONE,
  type TradeWalletResolveContext,
} from '@/tradeTableWalletFilter';
import { buildEquityCurve, computeMaxDrawdown } from '@/analytics/equityCurve';
import { collectClosedPoints, summarizePerformance } from '@/analytics/performance';
import type { WalletComparisonRow, WalletComparisonSortKey } from '@/analytics/types';

function walletGroupKey(trade: Trade, ctx: TradeWalletResolveContext): string {
  const addr = resolveTradeWalletAddress(trade, ctx);
  return addr ?? WALLET_FILTER_NONE;
}

function sampleVenueForWallet(trades: Trade[], walletKey: string, ctx: TradeWalletResolveContext): string {
  for (const trade of trades) {
    if (walletGroupKey(trade, ctx) !== walletKey) continue;
    return trade.venue || trade.dex || '';
  }
  return '';
}

export function buildWalletComparisonRows(
  trades: Trade[],
  ctx: TradeWalletResolveContext,
  noneLabel: string,
): WalletComparisonRow[] {
  const keys = new Set<string>();
  for (const trade of trades) keys.add(walletGroupKey(trade, ctx));
  const rows: WalletComparisonRow[] = [];

  for (const walletKey of keys) {
    const group = trades.filter((t) => walletGroupKey(t, ctx) === walletKey);
    const summary = summarizePerformance(group);
    const closed = collectClosedPoints(group);
    const curve = buildEquityCurve(closed);
    const dd = computeMaxDrawdown(curve);
    const label =
      walletKey === WALLET_FILTER_NONE
        ? noneLabel
        : formatTradeWalletLabel(walletKey, sampleVenueForWallet(trades, walletKey, ctx), ctx);

    rows.push({
      walletKey,
      label,
      closedCount: summary.closedCount,
      totalPnl: summary.totalPnl,
      winRate: summary.winRate,
      expectancy: summary.expectancy,
      profitFactor: summary.profitFactor,
      maxDrawdown: dd.maxDrawdown,
    });
  }

  return rows;
}

export function sortWalletComparisonRows(
  rows: WalletComparisonRow[],
  sortKey: WalletComparisonSortKey,
  asc: boolean,
): WalletComparisonRow[] {
  const dir = asc ? 1 : -1;
  return [...rows].sort((a, b) => {
    const pick = (r: WalletComparisonRow): string | number | null => {
      switch (sortKey) {
        case 'label':
          return r.label;
        case 'closedCount':
          return r.closedCount;
        case 'totalPnl':
          return r.totalPnl;
        case 'winRate':
          return r.winRate ?? -1;
        case 'expectancy':
          return r.expectancy ?? Number.NEGATIVE_INFINITY;
        case 'profitFactor':
          return r.profitFactor ?? -1;
        case 'maxDrawdown':
          return r.maxDrawdown;
        default:
          return r.totalPnl;
      }
    };
    const av = pick(a);
    const bv = pick(b);
    if (typeof av === 'string' && typeof bv === 'string') return av.localeCompare(bv) * dir;
    return ((av as number) - (bv as number)) * dir;
  });
}
import type { SliceRow } from '@/analytics/types';
import { getTradePnl, isTradeClosed, isSpotTrade, type Trade } from '@/types';
import { isHyperliquidTrade } from '@/hyperliquidFills';
import { tradeNetPnl } from '@/tradeFeeFunding';

export type AssetExtreme = {
  asset: string;
  pnl: number;
  count: number;
} | null;

export function bestWorstAssets(rows: SliceRow[]): { best: AssetExtreme; worst: AssetExtreme } {
  if (rows.length === 0) return { best: null, worst: null };
  const sorted = [...rows].sort((a, b) => b.pnl - a.pnl || a.key.localeCompare(b.key));
  const best = sorted[0]!;
  const worst = sorted[sorted.length - 1]!;
  if (rows.length === 1) {
    return {
      best: { asset: best.key, pnl: best.pnl, count: best.count },
      worst: null,
    };
  }
  return {
    best: { asset: best.key, pnl: best.pnl, count: best.count },
    worst: { asset: worst.key, pnl: worst.pnl, count: worst.count },
  };
}

export function bestWorstAssetsForTrades(
  trades: Trade[],
  labels: { spot: string; perp: string },
): { best: AssetExtreme; worst: AssetExtreme } {
  const grouped = new Map<
    string,
    { pnl: number; count: number; wins: number; losses: number }
  >();

  for (const trade of trades) {
    if (!isTradeClosed(trade)) continue;
    const spot = isSpotTrade(trade);
    const key = `${trade.asset || '—'} · ${spot ? labels.spot : labels.perp}`;
    const pnl = isHyperliquidTrade(trade) ? tradeNetPnl(trade) : getTradePnl(trade).pnl;
    const row = grouped.get(key) ?? { pnl: 0, count: 0, wins: 0, losses: 0 };
    row.pnl += pnl;
    row.count += 1;
    if (pnl > 0) row.wins += 1;
    else if (pnl < 0) row.losses += 1;
    grouped.set(key, row);
  }

  const rows: SliceRow[] = [...grouped.entries()].map(([key, row]) => ({
    key,
    ...row,
    winRate: row.count > 0 ? (row.wins / row.count) * 100 : null,
    avgPnl: row.count > 0 ? row.pnl / row.count : null,
  }));
  return bestWorstAssets(rows);
}
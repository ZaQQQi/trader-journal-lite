import {
  formatTradeWalletLabel,
  resolveTradeWalletAddress,
  WALLET_FILTER_NONE,
  type TradeWalletResolveContext,
} from '@/tradeTableWalletFilter';
import { buildEquityCurve } from '@/analytics/equityCurve';
import type { ClosedTradePoint, WalletEquityLine } from '@/analytics/types';

export const WALLET_EQUITY_COLORS = [
  '#38bdf8',
  '#a78bfa',
  '#fb923c',
  '#4ade80',
  '#f472b6',
  '#facc15',
  '#2dd4bf',
  '#f87171',
] as const;

function walletKeyForPoint(point: ClosedTradePoint, ctx: TradeWalletResolveContext): string {
  return resolveTradeWalletAddress(point.trade, ctx) ?? WALLET_FILTER_NONE;
}

export function buildWalletEquityLines(
  points: ClosedTradePoint[],
  ctx: TradeWalletResolveContext,
  noneLabel: string,
): WalletEquityLine[] {
  const map = new Map<string, ClosedTradePoint[]>();
  for (const p of points) {
    const key = walletKeyForPoint(p, ctx);
    const list = map.get(key) ?? [];
    list.push(p);
    map.set(key, list);
  }

  const lines: WalletEquityLine[] = [];
  let colorIndex = 0;
  for (const [walletKey, group] of map) {
    const sampleVenue = group[0]?.trade.venue || group[0]?.trade.dex || '';
    const label =
      walletKey === WALLET_FILTER_NONE
        ? noneLabel
        : formatTradeWalletLabel(walletKey, sampleVenue, ctx);
    const curve = buildEquityCurve(group);
    if (curve.length < 2) continue;
    lines.push({
      walletKey,
      label,
      curve,
      // color assigned in UI from WALLET_EQUITY_COLORS
    });
    colorIndex += 1;
    void colorIndex;
  }

  lines.sort((a, b) => a.label.localeCompare(b.label));
  return lines;
}
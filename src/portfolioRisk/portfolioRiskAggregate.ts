import type { AsterWalletPosition } from '@/asterApi';
import type { HlWalletPosition } from '@/hyperliquidApi';
import {
  sumJournalAccountBalances,
  type JournalAccountBalanceRow,
} from '@/journalAccountBalanceModel';
import {
  getTradePnl,
  isTradeClosed,
  type Trade,
} from '@/types';
import { resolveLiquidationDistancePct } from '@/whaleTraderMetrics';
import { tradeCloseDateKey } from '@/goalsLimits';
import type { PortfolioRiskAggregate, PortfolioRiskCoinConcentration } from './portfolioRiskTypes.ts';

export type PortfolioRiskPositionInput =
  | { venue: 'hyperliquid'; position: HlWalletPosition }
  | { venue: 'aster'; position: AsterWalletPosition };

function markPriceHl(position: HlWalletPosition): number | undefined {
  if (position.markPrice != null && position.markPrice > 0) return position.markPrice;
  if (position.positionValue > 0 && position.size > 0) return position.positionValue / position.size;
  return undefined;
}

function markPriceAster(position: AsterWalletPosition): number | undefined {
  if (position.markPrice != null && position.markPrice > 0) return position.markPrice;
  if (position.notionalValue != null && position.size > 0) return position.notionalValue / position.size;
  return undefined;
}

function notionalUsd(input: PortfolioRiskPositionInput): number {
  if (input.venue === 'hyperliquid') {
    const p = input.position;
    if (p.positionValue > 0) return Math.abs(p.positionValue);
    const mark = markPriceHl(p);
    return mark != null && p.size > 0 ? mark * p.size : 0;
  }
  const p = input.position;
  if (p.notionalValue != null && p.notionalValue > 0) return Math.abs(p.notionalValue);
  const mark = markPriceAster(p);
  return mark != null && p.size > 0 ? mark * p.size : 0;
}

function liqDistance(input: PortfolioRiskPositionInput): number | null {
  const pos = input.position;
  const mark =
    input.venue === 'hyperliquid' ? markPriceHl(input.position) : markPriceAster(input.position);
  return resolveLiquidationDistancePct(pos.side, mark, pos.liquidationPrice);
}

function dailyRealizedPnlUsd(trades: readonly Trade[], timeZone: string, now: Date): number {
  const today = now.toLocaleDateString('en-CA', { timeZone });
  let sum = 0;
  for (const trade of trades) {
    if (!isTradeClosed(trade)) continue;
    const closeKey = tradeCloseDateKey(trade, timeZone);
    if (closeKey !== today) continue;
    sum += getTradePnl(trade).pnl;
  }
  return sum;
}

export function buildPortfolioRiskAggregate(input: {
  hlPositions: HlWalletPosition[];
  asterPositions: AsterWalletPosition[];
  hlBalances: JournalAccountBalanceRow[];
  asterBalances: JournalAccountBalanceRow[];
  trades: readonly Trade[];
  timeZone: string;
  now?: Date;
}): PortfolioRiskAggregate {
  const balances = [...input.hlBalances, ...input.asterBalances].filter((b) => !b.unavailable);
  const totals = sumJournalAccountBalances(balances);
  const positions: PortfolioRiskPositionInput[] = [
    ...input.hlPositions.map((position) => ({ venue: 'hyperliquid' as const, position })),
    ...input.asterPositions.map((position) => ({ venue: 'aster' as const, position })),
  ];

  let totalNotionalUsd = 0;
  const byAsset = new Map<string, number>();
  const distances: number[] = [];

  for (const item of positions) {
    const n = notionalUsd(item);
    if (n > 0) {
      totalNotionalUsd += n;
      const asset = item.position.asset.trim().toUpperCase();
      byAsset.set(asset, (byAsset.get(asset) ?? 0) + n);
    }
    const dist = liqDistance(item);
    if (dist != null && Number.isFinite(dist)) distances.push(dist);
  }

  const coinConcentration: PortfolioRiskCoinConcentration[] = [...byAsset.entries()]
    .map(([asset, notional]) => ({
      asset,
      notionalUsd: notional,
      pct: totalNotionalUsd > 0 ? (notional / totalNotionalUsd) * 100 : 0,
    }))
    .sort((a, b) => b.notionalUsd - a.notionalUsd);

  const minLiquidationDistancePct =
    distances.length > 0 ? Math.min(...distances) : null;

  const equity = totals.accountValue;
  const effectiveLeverage =
    equity > 0 && totalNotionalUsd > 0 ? totalNotionalUsd / equity : null;

  const now = input.now ?? new Date();

  return {
    totalEquityUsd: equity,
    totalNotionalUsd,
    effectiveLeverage,
    totalUnrealizedPnlUsd: totals.perpUpnl,
    dailyPnlUsd: dailyRealizedPnlUsd(input.trades, input.timeZone, now),
    minLiquidationDistancePct,
    coinConcentration,
    positionsCount: positions.length,
    walletCount: balances.length,
  };
}
import type { AsterWalletPosition } from '@/asterApi';
import type { HlWalletPosition } from '@/hyperliquidApi';
import { buildJournalOpenPositionSet, type LivePositionLike } from '@/journalOpenPositionSet';
import { getTradePnl, isTradeOpen, type Trade } from '@/types';

export type OpenPositionPnlSummary = {
  unrealizedPnl: number;
  openPositionsCount: number;
};

export function summarizeOpenPositionPnl(
  trades: Trade[],
  prices: Map<string, number>,
  hlPositions: HlWalletPosition[],
  asterPositions: AsterWalletPosition[],
): OpenPositionPnlSummary {
  const livePositions: LivePositionLike[] = [
    ...hlPositions.map((position) => ({
      source: 'hyperliquid' as const,
      asset: position.asset,
      side: position.side,
      dex: position.dex,
      walletAddress: position.walletAddress,
      unrealizedPnl: position.unrealizedPnl,
    })),
    ...asterPositions.map((position) => ({
      source: 'aster' as const,
      asset: position.asset,
      side: position.side,
      dex: 'aster',
      walletAddress: position.walletAddress,
      unrealizedPnl: position.unrealizedPnl,
    })),
  ];
  const positionSet = buildJournalOpenPositionSet(trades.filter(isTradeOpen), livePositions);
  const matchedPositions = positionSet.livePositions.filter((row) => row.matchedTrades.length > 0);

  let unrealizedPnl = matchedPositions.reduce((sum, row) => sum + row.position.unrealizedPnl, 0);
  let openPositionsCount = matchedPositions.length;

  for (const trade of positionSet.journalTrades) {
    const pnl = getTradePnl(trade, prices);
    if (!pnl.live) continue;
    unrealizedPnl += pnl.pnl;
    openPositionsCount += 1;
  }

  return { unrealizedPnl, openPositionsCount };
}

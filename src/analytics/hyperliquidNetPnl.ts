import { getTradePnl, isTradeClosed, type Trade } from '@/types';
import type { HlWalletSnapshot } from '@/hyperliquidApi';
import { isSpotTrade } from '@/types';
import { isHyperliquidTrade } from '@/hyperliquidFills';
import { tradeFees, tradeFunding } from '@/tradeFeeFunding';

export type HyperliquidNetPnl = {
  netPnl: number;
  realizedPnl: number;
  fees: number;
  funding: number;
  unattributedFunding: number;
  openUpnl: number;
  spotTransfersPnl: number | null;
  source: 'portfolio' | 'derived';
};

export function listHyperliquidAnalyticsWallets(
  trades: Trade[],
  syncWalletAddresses: string[],
): string[] {
  const addresses = new Set(
    syncWalletAddresses
      .map((address) => address.trim().toLowerCase())
      .filter(Boolean),
  );
  for (const trade of trades) {
    const address = trade.walletAddress?.trim().toLowerCase();
    if (address && isHyperliquidTrade(trade)) addresses.add(address);
  }
  return [...addresses];
}

function latestAllTimePnl(snapshot: HlWalletSnapshot): number | null {
  const history = snapshot.portfolio?.all.allTime.pnlHistory ?? [];
  const value = history[history.length - 1]?.v;
  return value != null && Number.isFinite(value) ? value : null;
}

export function summarizeHyperliquidNetPnl(
  trades: Trade[],
  snapshots: HlWalletSnapshot[],
  unattributedFunding = 0,
): HyperliquidNetPnl {
  let realizedPnl = 0;
  let fees = 0;
  let funding = 0;

  for (const trade of trades) {
    if (isTradeClosed(trade)) realizedPnl += getTradePnl(trade).pnl;
    fees += tradeFees(trade);
    if (!isSpotTrade(trade)) funding += tradeFunding(trade);
  }

  const openUpnl = snapshots.reduce(
    (sum, snapshot) =>
      sum + snapshot.positions.reduce((positionSum, position) => positionSum + position.unrealizedPnl, 0),
    0,
  );
  const totalFunding = funding + (Number.isFinite(unattributedFunding) ? unattributedFunding : 0);
  const portfolioValues = snapshots.map(latestAllTimePnl);
  const hasCompletePortfolioHistory =
    snapshots.length > 0 && portfolioValues.every((value): value is number => value != null);
  const portfolioPnl = hasCompletePortfolioHistory
    ? portfolioValues.reduce((sum, value) => sum + value, 0)
    : null;
  const tradeDerivedPnl = realizedPnl - fees + totalFunding + openUpnl;

  return {
    netPnl: portfolioPnl ?? tradeDerivedPnl,
    realizedPnl,
    fees,
    funding: totalFunding,
    unattributedFunding: Number.isFinite(unattributedFunding) ? unattributedFunding : 0,
    openUpnl,
    spotTransfersPnl: portfolioPnl == null ? null : portfolioPnl - tradeDerivedPnl,
    source: portfolioPnl == null ? 'derived' : 'portfolio',
  };
}

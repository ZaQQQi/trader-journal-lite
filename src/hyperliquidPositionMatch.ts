import { resolveTradeNotional, type Trade, type TradeSide } from '@/types';
import { isHyperliquidTrade } from '@/hyperliquidFills';
import {
  displayHlFundingForTrade,
  inferHlDex,
  resolveHlFundingDisplay,
  type HlWalletPosition,
} from '@/hyperliquidApi';

export { inferHlDex };

export function positionLookupKey(dex: string, asset: string, side: TradeSide): string {
  return `${dex}|${asset.toUpperCase()}|${side}`;
}

function sizeDistance(a: number, b: number): number {
  return Math.abs(a - b) / Math.max(a, b, 1e-8);
}

function tradeMatchSize(
  trade: Pick<Trade, 'size' | 'entryPrice' | 'margin' | 'leverage' | 'quoteVolume'>,
): number {
  const notional = resolveTradeNotional(trade as Trade);
  if (notional != null && notional.size > 0) return notional.size;
  return trade.size;
}

/** Prefer live wallet row — relaxed when journal size differs from HL. */
export function findHlPositionForTrade(
  trade: Trade,
  positions: HlWalletPosition[],
): HlWalletPosition | undefined {
  const asset = trade.asset.toUpperCase();
  let candidates = positions.filter(
    (p) => p.asset.toUpperCase() === asset && p.side === trade.side,
  );
  if (candidates.length === 0) return undefined;

  if (trade.walletAddress) {
    const wallet = trade.walletAddress.toLowerCase();
    const sameWallet = candidates.filter(
      (p) => !p.walletAddress || p.walletAddress.toLowerCase() === wallet,
    );
    if (sameWallet.length > 0) candidates = sameWallet;
  }

  if (candidates.length === 1) return candidates[0];

  const preferredDex = inferHlDex(trade);
  const dexPool = candidates.filter((p) => p.dex === preferredDex);
  const pool = dexPool.length > 0 ? dexPool : candidates;

  if (pool.length === 1) return pool[0];

  const targetSize = tradeMatchSize(trade);
  return pool.reduce((best, p) =>
    sizeDistance(p.size, targetSize) < sizeDistance(best.size, targetSize) ? p : best,
  );
}

export function matchWalletPosition(
  trade: Pick<
    Trade,
    | 'asset'
    | 'side'
    | 'size'
    | 'entryPrice'
    | 'margin'
    | 'leverage'
    | 'quoteVolume'
    | 'market'
    | 'hlDex'
    | 'walletAddress'
  >,
  positions: HlWalletPosition[],
): HlWalletPosition | undefined {
  return findHlPositionForTrade(trade as Trade, positions);
}

export function walletPositionToMeta(pos: HlWalletPosition): HyperliquidPositionMeta {
  return {
    liquidationPrice: pos.liquidationPrice,
    fundingSinceOpen: resolveHlFundingDisplay(pos.fundingSinceOpen, pos.side, pos.dex),
    unrealizedPnl: pos.unrealizedPnl,
    entryPrice: pos.entryPrice,
    marginUsed: pos.marginUsed,
    leverage: pos.leverage,
    hlDex: pos.dex,
  };
}

export type HyperliquidPositionMeta = {
  liquidationPrice?: number;
  fundingSinceOpen?: number;
  unrealizedPnl?: number;
  entryPrice?: number;
  marginUsed?: number;
  leverage?: number;
  hlDex?: string;
};

export function resolveTradePositionMeta(
  trade: Trade,
  walletPositions: HlWalletPosition[],
): HyperliquidPositionMeta | undefined {
  if (trade.exitPrice != null || trade.instrumentType !== 'perp') return undefined;

  if (!isHyperliquidTrade(trade)) return undefined;

  const matched = findHlPositionForTrade(trade, walletPositions);
  if (matched) return walletPositionToMeta(matched);

  if (
    trade.liquidationPrice == null &&
    trade.fundingSinceOpen == null &&
    trade.exchangeUnrealizedPnl == null
  ) {
    return undefined;
  }

  return {
    liquidationPrice: trade.liquidationPrice,
    fundingSinceOpen: displayHlFundingForTrade(trade),
    unrealizedPnl: trade.exchangeUnrealizedPnl,
    entryPrice: trade.entryPrice,
    hlDex: trade.hlDex,
  };
}

export function resolveTradeHlFundingValue(
  trade: Trade,
  walletPositions: HlWalletPosition[],
): number | undefined {
  const live = findHlPositionForTrade(trade, walletPositions);
  if (live) {
    return resolveHlFundingDisplay(live.fundingSinceOpen, live.side, live.dex);
  }
  return displayHlFundingForTrade(trade);
}

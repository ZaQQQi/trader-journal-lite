import type { Trade } from '@/types';
import { isHyperliquidTrade } from '@/hyperliquidFills';
import { inferHlDex, type HlWalletPosition } from '@/hyperliquidApi';
import type { AsterWalletPosition } from '@/asterApi';
import {
  findHlPositionForTrade,
  resolveTradeHlFundingValue,
  walletPositionToMeta,
  type HyperliquidPositionMeta,
} from '@/hyperliquidPositionMatch';
import {
  matchAsterPosition,
  asterPositionToMeta,
  type AsterPositionMeta,
} from '@/asterPositionMatch';

export type DexPositionMeta = {
  liquidationPrice?: number;
  fundingSinceOpen?: number;
  unrealizedPnl?: number;
  entryPrice?: number;
  marginUsed?: number;
  leverage?: number;
};

function hlMetaToDex(meta: HyperliquidPositionMeta): DexPositionMeta {
  return {
    liquidationPrice: meta.liquidationPrice,
    fundingSinceOpen: meta.fundingSinceOpen,
    unrealizedPnl: meta.unrealizedPnl,
    entryPrice: meta.entryPrice,
    marginUsed: meta.marginUsed,
    leverage: meta.leverage,
  };
}

function asterMetaToDex(meta: AsterPositionMeta): DexPositionMeta {
  return {
    liquidationPrice: meta.liquidationPrice,
    fundingSinceOpen: meta.fundingSinceOpen,
    unrealizedPnl: meta.unrealizedPnl,
    entryPrice: meta.entryPrice,
    marginUsed: meta.marginUsed,
    leverage: meta.leverage,
  };
}

export function resolveTradePositionMeta(
  trade: Trade,
  hlPositions: HlWalletPosition[],
  asterPositions: AsterWalletPosition[],
): DexPositionMeta | undefined {
  if (trade.exitPrice != null || trade.instrumentType !== 'perp') return undefined;

  const venue = (trade.venue || trade.dex || '').toLowerCase();

  if (isHyperliquidTrade(trade)) {
    const matched = findHlPositionForTrade(trade, hlPositions);
    if (matched) return hlMetaToDex(walletPositionToMeta(matched));
    if (
      trade.liquidationPrice == null &&
      trade.fundingSinceOpen == null &&
      trade.exchangeUnrealizedPnl == null
    ) {
      return undefined;
    }
    return hlMetaToDex({
      liquidationPrice: trade.liquidationPrice,
      fundingSinceOpen: resolveTradeHlFundingValue(trade, hlPositions),
      unrealizedPnl: trade.exchangeUnrealizedPnl,
      entryPrice: trade.entryPrice,
      marginUsed: trade.margin,
      leverage: trade.leverage,
    });
  }

  if (venue.includes('aster')) {
    const matched = matchAsterPosition(trade, asterPositions);
    if (matched) return asterMetaToDex(asterPositionToMeta(matched));
    if (
      trade.liquidationPrice == null &&
      trade.fundingSinceOpen == null &&
      trade.exchangeUnrealizedPnl == null
    ) {
      return undefined;
    }
    return asterMetaToDex({
      liquidationPrice: trade.liquidationPrice,
      fundingSinceOpen: trade.fundingSinceOpen,
      unrealizedPnl: trade.exchangeUnrealizedPnl,
      entryPrice: trade.entryPrice,
      marginUsed: trade.margin,
      leverage: trade.leverage,
    });
  }

  return undefined;
}

function indexHlPositions(positions: HlWalletPosition[]): Map<string, HlWalletPosition[]> {
  const map = new Map<string, HlWalletPosition[]>();
  for (const position of positions) {
    const key = `${position.dex}|${position.asset.toUpperCase()}|${position.side}`;
    const list = map.get(key);
    if (list) list.push(position);
    else map.set(key, [position]);
  }
  return map;
}

function indexAsterPositions(positions: AsterWalletPosition[]): Map<string, AsterWalletPosition[]> {
  const map = new Map<string, AsterWalletPosition[]>();
  for (const position of positions) {
    const key = `${position.asset.toUpperCase()}|${position.side}`;
    const list = map.get(key);
    if (list) list.push(position);
    else map.set(key, [position]);
  }
  return map;
}

function resolveHlMetaFromPool(
  trade: Trade,
  pool: HlWalletPosition[],
  allPositions: HlWalletPosition[],
): DexPositionMeta | undefined {
  const matched = findHlPositionForTrade(trade, pool.length > 0 ? pool : allPositions);
  if (matched) return hlMetaToDex(walletPositionToMeta(matched));
  if (
    trade.liquidationPrice == null &&
    trade.fundingSinceOpen == null &&
    trade.exchangeUnrealizedPnl == null
  ) {
    return undefined;
  }
  const funding = resolveTradeHlFundingValue(trade, allPositions);
  return hlMetaToDex({
    liquidationPrice: trade.liquidationPrice,
    fundingSinceOpen: funding,
    unrealizedPnl: trade.exchangeUnrealizedPnl,
    entryPrice: trade.entryPrice,
    marginUsed: trade.margin,
    leverage: trade.leverage,
  });
}

function resolveAsterMetaFromPool(
  trade: Trade,
  pool: AsterWalletPosition[],
): DexPositionMeta | undefined {
  const matched = matchAsterPosition(trade, pool);
  if (matched) return asterMetaToDex(asterPositionToMeta(matched));
  if (
    trade.liquidationPrice == null &&
    trade.fundingSinceOpen == null &&
    trade.exchangeUnrealizedPnl == null
  ) {
    return undefined;
  }
  return asterMetaToDex({
    liquidationPrice: trade.liquidationPrice,
    fundingSinceOpen: trade.fundingSinceOpen,
    unrealizedPnl: trade.exchangeUnrealizedPnl,
    entryPrice: trade.entryPrice,
    marginUsed: trade.margin,
    leverage: trade.leverage,
  });
}

export function buildPositionMetaMap(
  trades: Trade[],
  hlPositions: HlWalletPosition[],
  asterPositions: AsterWalletPosition[],
): Map<string, DexPositionMeta> {
  const hlPools = indexHlPositions(hlPositions);
  const asterPools = indexAsterPositions(asterPositions);
  const map = new Map<string, DexPositionMeta>();

  for (const trade of trades) {
    if (trade.exitPrice != null || trade.instrumentType !== 'perp') continue;

    const poolKey = `${inferHlDex(trade)}|${trade.asset.toUpperCase()}|${trade.side}`;

    let meta: DexPositionMeta | undefined;
    if (isHyperliquidTrade(trade)) {
      meta = resolveHlMetaFromPool(trade, hlPools.get(poolKey) ?? [], hlPositions);
    } else if ((trade.venue || trade.dex || '').toLowerCase().includes('aster')) {
      meta = resolveAsterMetaFromPool(trade, asterPools.get(poolKey) ?? []);
    }

    if (meta) map.set(trade.id, meta);
  }

  return map;
}

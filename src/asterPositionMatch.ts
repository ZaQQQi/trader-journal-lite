import type { Trade } from '@/types';
import type { AsterWalletPosition } from '@/asterApi';

function sizeDistance(a: number, b: number): number {
  return Math.abs(a - b) / Math.max(a, b, 1e-8);
}

export function matchAsterPosition(
  trade: Pick<Trade, 'asset' | 'side' | 'size'>,
  positions: AsterWalletPosition[],
): AsterWalletPosition | undefined {
  const asset = trade.asset.toUpperCase();
  const candidates = positions.filter(
    (p) => p.asset.toUpperCase() === asset && p.side === trade.side,
  );
  if (candidates.length === 0) return undefined;
  if (candidates.length === 1) return candidates[0];
  return candidates.reduce((best, p) =>
    sizeDistance(p.size, trade.size) < sizeDistance(best.size, trade.size) ? p : best,
  );
}

/** Same wording as Aster import preview «Расхождение с биржей». */
export function asterLiveSizeMismatchWarning(
  asset: string,
  side: string,
  exchangeSize: number,
  journalSize: number,
): string | null {
  const rel = Math.abs(journalSize - exchangeSize) / Math.max(exchangeSize, 1e-8);
  if (rel <= 0.001) return null;
  return `${asset} ${side}: Aster ${exchangeSize.toFixed(4)}, журнал ${journalSize.toFixed(4)}`;
}

export function asterPositionToMeta(pos: AsterWalletPosition): AsterPositionMeta {
  return {
    liquidationPrice: pos.liquidationPrice,
    fundingSinceOpen: pos.fundingSinceOpen,
    unrealizedPnl: pos.unrealizedPnl,
    entryPrice: pos.entryPrice,
    marginUsed: pos.marginUsed,
    leverage: pos.leverage,
  };
}

export type AsterPositionMeta = {
  liquidationPrice?: number;
  fundingSinceOpen?: number;
  unrealizedPnl?: number;
  entryPrice?: number;
  marginUsed?: number;
  leverage?: number;
};

export function resolveAsterTradePositionMeta(
  trade: Trade,
  walletPositions: AsterWalletPosition[],
): AsterPositionMeta | undefined {
  if (trade.exitPrice != null || trade.instrumentType !== 'perp') return undefined;

  const venue = (trade.venue || trade.dex || '').toLowerCase();
  if (!venue.includes('aster')) return undefined;

  const matched = matchAsterPosition(trade, walletPositions);
  if (matched) return asterPositionToMeta(matched);

  if (
    trade.liquidationPrice == null &&
    trade.fundingSinceOpen == null &&
    trade.exchangeUnrealizedPnl == null
  ) {
    return undefined;
  }

  return {
    liquidationPrice: trade.liquidationPrice,
    fundingSinceOpen: trade.fundingSinceOpen,
    unrealizedPnl: trade.exchangeUnrealizedPnl,
    entryPrice: trade.entryPrice,
    marginUsed: trade.margin,
    leverage: trade.leverage,
  };
}

import { isAsterTrade } from '@/asterFills';
import { isHyperliquidTrade } from '@/hyperliquidFills';
import { type AsterWalletPosition } from '@/asterApi';
import { type HlWalletPosition } from '@/hyperliquidApi';
import { matchAsterPosition } from '@/asterPositionMatch';
import { matchWalletPosition } from '@/hyperliquidPositionMatch';
import { isPerpTrade, isTradeOpen, migrateTrade, type Trade } from '@/types';

const RECONCILE_NOTE = 'закрыто на бирже (авто)';

export type DexReconcileOptions = {
  hlPositions: HlWalletPosition[];
  asterPositions: AsterWalletPosition[];
  hasHl: boolean;
  hasAster: boolean;
  getPrice?: (asset: string) => number | undefined;
};

function reconcileNote(note: string | undefined): string {
  if (note?.includes('закрыто на бирже')) return note;
  return note ? `${note} · ${RECONCILE_NOTE}` : RECONCILE_NOTE;
}

function closeTradeOnExchange(
  trade: Trade,
  getPrice?: (asset: string) => number | undefined,
): Trade {
  const exitPrice = getPrice?.(trade.asset) ?? trade.entryPrice;
  return migrateTrade({
    ...trade,
    exitDate: new Date().toISOString().slice(0, 10),
    exitPrice,
    note: reconcileNote(trade.note),
    exchangeUnrealizedPnl: undefined,
    liquidationPrice: undefined,
    fundingSinceOpen: undefined,
  });
}

export function reconcileClosedDexTrades(
  trades: Trade[],
  options: DexReconcileOptions,
): { trades: Trade[]; closedCount: number } {
  let closedCount = 0;

  const next = trades.map((trade) => {
    if (!isTradeOpen(trade) || !isPerpTrade(trade)) return trade;

    if (isHyperliquidTrade(trade) && options.hasHl) {
      if (options.hlPositions.length === 0) return trade;
      if (matchWalletPosition(trade, options.hlPositions)) return trade;
      closedCount += 1;
      return closeTradeOnExchange(trade, options.getPrice);
    }

    if (isAsterTrade(trade) && options.hasAster) {
      if (options.asterPositions.length === 0) return trade;
      if (matchAsterPosition(trade, options.asterPositions)) return trade;
      closedCount += 1;
      return closeTradeOnExchange(trade, options.getPrice);
    }

    return trade;
  });

  return { trades: next, closedCount };
}

export function tradesDexReconcileChanged(before: Trade[], after: Trade[]): boolean {
  if (before.length !== after.length) return true;
  for (let i = 0; i < before.length; i += 1) {
    if (before[i].id !== after[i].id) return true;
    if (before[i].exitPrice !== after[i].exitPrice) return true;
    if (before[i].exitDate !== after[i].exitDate) return true;
  }
  return false;
}

function tradeSyncFingerprint(trade: Trade): string {
  return [
    trade.exitPrice ?? '',
    trade.exitDate ?? '',
    trade.entryPrice,
    trade.size,
    trade.exchangeUnrealizedPnl ?? '',
    trade.fundingSinceOpen ?? '',
    trade.liquidationPrice ?? '',
    trade.leverage ?? '',
    trade.margin ?? '',
    trade.note ?? '',
    trade.walletAddress ?? '',
    trade.hlDex ?? '',
  ].join('\u001f');
}

export function tradesDexSyncChanged(before: Trade[], after: Trade[]): boolean {
  if (before.length !== after.length) return true;
  const afterById = new Map(after.map((t) => [t.id, tradeSyncFingerprint(t)]));
  for (const t of before) {
    const fp = afterById.get(t.id);
    if (fp === undefined || fp !== tradeSyncFingerprint(t)) return true;
  }
  return false;
}

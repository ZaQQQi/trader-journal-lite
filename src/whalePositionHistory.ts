import type { HlFillHistoryRow } from '@/hyperliquidFillHistory';
import type { TradeSide } from '@/types';

const SIZE_EPS = 1e-10;

export type PositionHistoryEntry = {
  id: string;
  asset: string;
  side: TradeSide;
  openedAt: number;
  closedAt: number | null;
  isOpen: boolean;
  avgEntry: number;
  avgExit: number | null;
  maxSize: number;
  pnl: number;
  fees: number;
  netPnl: number;
  roi: number | null;
  fills: HlFillHistoryRow[];
};

export type CurrentPositionKey = {
  walletAddress: string;
  asset: string;
  dex: string;
  side: TradeSide;
  size: number;
};

type Acc = {
  asset: string;
  side: TradeSide;
  openedAt: number;
  size: number;
  maxSize: number;
  entryNotional: number;
  entrySize: number;
  exitNotional: number;
  exitSize: number;
  pnl: number;
  fees: number;
  fills: HlFillHistoryRow[];
};

function finalize(acc: Acc, closedAt: number | null): PositionHistoryEntry {
  const netPnl = acc.pnl - acc.fees;
  return {
    id: `${acc.asset}|${acc.side}|${acc.openedAt}`,
    asset: acc.asset,
    side: acc.side,
    openedAt: acc.openedAt,
    closedAt,
    isOpen: closedAt == null,
    avgEntry: acc.entrySize > 0 ? acc.entryNotional / acc.entrySize : 0,
    avgExit: acc.exitSize > 0 ? acc.exitNotional / acc.exitSize : null,
    maxSize: acc.maxSize,
    pnl: acc.pnl,
    fees: acc.fees,
    netPnl,
    roi: acc.entryNotional > 0 ? (netPnl / acc.entryNotional) * 100 : null,
    fills: acc.fills,
  };
}

/** Groups perp fills into positions: a position lasts until its size returns to zero. */
export function buildPositionHistory(fills: HlFillHistoryRow[]): PositionHistoryEntry[] {
  const open = new Map<string, Acc>();
  const result: PositionHistoryEntry[] = [];
  const sorted = fills
    .filter((f) => !f.isSpot)
    .sort((a, b) => a.time - b.time || a.id.localeCompare(b.id));

  for (const f of sorted) {
    const key = `${f.walletAddress}|${f.asset}|${f.side}`;
    let acc = open.get(key);
    if (!acc) {
      acc = {
        asset: f.asset,
        side: f.side,
        openedAt: f.time,
        size: 0,
        maxSize: 0,
        entryNotional: 0,
        entrySize: 0,
        exitNotional: 0,
        exitSize: 0,
        pnl: 0,
        fees: 0,
        fills: [],
      };
      open.set(key, acc);
    }
    acc.fills.push(f);
    acc.fees += f.fee;
    if (f.closedPnl != null) acc.pnl += f.closedPnl;
    if (f.isClose) {
      acc.size -= f.size;
      acc.exitNotional += f.price * f.size;
      acc.exitSize += f.size;
    } else {
      acc.size += f.size;
      acc.entryNotional += f.price * f.size;
      acc.entrySize += f.size;
      acc.maxSize = Math.max(acc.maxSize, acc.size);
    }
    if (acc.size <= SIZE_EPS) {
      result.push(finalize(acc, f.time));
      open.delete(key);
    }
  }

  for (const acc of open.values()) result.push(finalize(acc, null));
  return result.sort((a, b) => (b.closedAt ?? Infinity) - (a.closedAt ?? Infinity));
}

/** Returns a timestamp only when fills prove the current position's continuous opening. */
export function findCurrentPositionOpenedAt(
  position: CurrentPositionKey,
  fills: HlFillHistoryRow[],
): number | null {
  const direction = position.side === 'long' ? 1 : -1;
  const sorted = fills
    .filter(
      (fill) =>
        !fill.isSpot &&
        fill.walletAddress.toLowerCase() === position.walletAddress.toLowerCase() &&
        fill.asset.toUpperCase() === position.asset.toUpperCase() &&
        (!fill.dex || fill.dex === position.dex),
    )
    .sort((a, b) => a.time - b.time || a.id.localeCompare(b.id));
  if (sorted.length === 0) return null;

  let size = 0;
  let openedAt: number | null = null;
  let known = false;
  let seen = false;
  for (const fill of sorted) {
    if (fill.startPosition == null) {
      known = false;
      openedAt = null;
    } else {
      const before = Math.max(0, fill.startPosition * direction);
      if (!seen || Math.abs(before - size) > Math.max(1e-8, before * 1e-6)) {
        size = before;
        known = before <= SIZE_EPS;
        openedAt = null;
      }
    }
    seen = true;

    if (fill.isClose) {
      size = Math.max(0, size - fill.size);
      if (size <= SIZE_EPS) {
        size = 0;
        openedAt = null;
        known = true;
      }
    } else {
      if (size <= SIZE_EPS) {
        if (known) openedAt = fill.time;
        else openedAt = null;
      }
      size += fill.size;
    }
  }

  const tolerance = Math.max(1e-8, position.size * 1e-6);
  if (!known || openedAt == null || Math.abs(size - position.size) > tolerance) return null;
  return openedAt;
}

export function summarizePositionHistory(list: PositionHistoryEntry[]) {
  const closed = list.filter((p) => !p.isOpen);
  const wins = closed.filter((p) => p.netPnl > 0).length;
  const total = closed.reduce((s, p) => s + p.netPnl, 0);
  const sorted = [...closed].sort((a, b) => a.netPnl - b.netPnl);
  return {
    count: list.length,
    closedCount: closed.length,
    winRate: closed.length ? (wins / closed.length) * 100 : 0,
    totalPnl: total,
    avgPnl: closed.length ? total / closed.length : 0,
    best: sorted.length ? sorted[sorted.length - 1] : null,
    worst: sorted.length ? sorted[0] : null,
  };
}

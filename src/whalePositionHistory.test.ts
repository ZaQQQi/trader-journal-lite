import { describe, expect, it } from 'vitest';
import {
  rowsFromApiFill,
  type HlFillHistoryRow,
} from '@/hyperliquidFillHistory';
import type { HlUserFill } from '@/hyperliquidApi';
import {
  buildPositionHistory,
  findCurrentPositionOpenedAt,
  summarizePositionHistory,
} from '@/whalePositionHistory';

let n = 0;
function fill(p: Partial<HlFillHistoryRow>): HlFillHistoryRow {
  n += 1;
  return {
    id: `f${n}`,
    time: n * 1000,
    timeIso: '',
    asset: 'BTC',
    market: 'crypto' as HlFillHistoryRow['market'],
    dir: '',
    side: 'long',
    isClose: false,
    isSpot: false,
    price: 100,
    entryPrice: 100,
    size: 1,
    notional: 100,
    fee: 0,
    closedPnl: null,
    walletAddress: '0x1',
    ...p,
  };
}

function apiFill(
  dir: string,
  startPosition: string,
  size: number,
  closedPnl: string,
  fee: string,
  time: number,
): HlUserFill {
  return {
    coin: 'BTC',
    px: '100',
    sz: String(size),
    startPosition,
    side: 'B',
    time,
    dir,
    closedPnl,
    fee,
    tid: time,
    hash: `hash-${time}`,
  };
}

describe('buildPositionHistory', () => {
  it('returns empty for no fills', () => {
    expect(buildPositionHistory([])).toEqual([]);
  });

  it('handles partial closes and sums pnl', () => {
    const list = buildPositionHistory([
      fill({ size: 2, price: 100 }),
      fill({ isClose: true, size: 1, price: 110, closedPnl: 10, fee: 1 }),
      fill({ isClose: true, size: 1, price: 120, closedPnl: 20, fee: 1 }),
    ]);
    expect(list).toHaveLength(1);
    expect(list[0].isOpen).toBe(false);
    expect(list[0].pnl).toBe(30);
    expect(list[0].netPnl).toBe(28);
    expect(list[0].avgExit).toBe(115);
    expect(list[0].fills).toHaveLength(3);
  });

  it('handles long-to-short and short-to-long reversals in one fill stream', () => {
    const list = buildPositionHistory([
      fill({ time: 1_000, side: 'long', size: 2 }),
      fill({ time: 2_000, side: 'long', isClose: true, size: 2, closedPnl: 5 }),
      fill({ time: 2_000, side: 'short', size: 3 }),
      fill({ time: 3_000, side: 'short', isClose: true, size: 3, closedPnl: 4 }),
      fill({ time: 3_000, side: 'long', size: 1 }),
    ]);
    expect(list).toHaveLength(3);
    expect(list.find((p) => p.side === 'long' && p.openedAt === 1_000)?.isOpen).toBe(false);
    expect(list.find((p) => p.side === 'short' && p.openedAt === 2_000)?.isOpen).toBe(false);
    expect(list.find((p) => p.side === 'long' && p.openedAt === 3_000)?.isOpen).toBe(true);
  });

  it('splits single Hyperliquid Long > Short and Short > Long fills', () => {
    const longToShort = rowsFromApiFill(
      apiFill('Long > Short', '2', 5, '10', '5', 2_000),
      'BTC',
      '0x1',
    );
    expect(longToShort.map((row) => [row.side, row.isClose, row.size, row.fee])).toEqual([
      ['long', true, 2, 2],
      ['short', false, 3, 3],
    ]);
    const longToShortHistory = buildPositionHistory([
      fill({ time: 1_000, side: 'long', size: 2 }),
      ...longToShort,
    ]);
    const closedLong = longToShortHistory.find((p) => p.side === 'long');
    const openShort = longToShortHistory.find((p) => p.side === 'short');
    expect(closedLong?.isOpen).toBe(false);
    expect(closedLong?.netPnl).toBe(8);
    expect(openShort?.isOpen).toBe(true);
    expect(openShort?.maxSize).toBe(3);

    const shortToLong = rowsFromApiFill(
      apiFill('Short > Long', '-3', 5, '-15', '5', 4_000),
      'BTC',
      '0x1',
    );
    expect(shortToLong.map((row) => [row.side, row.isClose, row.size, row.fee])).toEqual([
      ['short', true, 3, 3],
      ['long', false, 2, 2],
    ]);
    const shortToLongHistory = buildPositionHistory([
      fill({ time: 3_000, side: 'short', size: 3 }),
      ...shortToLong,
    ]);
    const closedShort = shortToLongHistory.find((p) => p.side === 'short');
    const openLong = shortToLongHistory.find((p) => p.side === 'long');
    expect(closedShort?.isOpen).toBe(false);
    expect(closedShort?.netPnl).toBe(-18);
    expect(openLong?.isOpen).toBe(true);
    expect(openLong?.maxSize).toBe(2);
  });

  it('closes the current side for liquidation and settlement fills', () => {
    const liquidated = rowsFromApiFill(
      apiFill('Liquidated Cross Short', '-1', 1, '-25', '1', 2_000),
      'BTC',
      '0x1',
    );
    const settled = rowsFromApiFill(
      apiFill('Settlement', '1', 1, '12', '0.5', 4_000),
      'BTC',
      '0x1',
    );
    expect(liquidated[0]).toMatchObject({ side: 'short', isClose: true });
    expect(settled[0]).toMatchObject({ side: 'long', isClose: true });

    const list = buildPositionHistory([
      fill({ time: 1_000, side: 'short', size: 1 }),
      liquidated[0],
      fill({ time: 3_000, side: 'long', size: 1 }),
      settled[0],
    ]);
    expect(list.every((position) => !position.isOpen)).toBe(true);
  });

  it('summarizes closed positions', () => {
    const list = buildPositionHistory([
      fill({}),
      fill({ isClose: true, closedPnl: 10 }),
      fill({ asset: 'ETH' }),
      fill({ asset: 'ETH', isClose: true, closedPnl: -4 }),
    ]);
    const s = summarizePositionHistory(list);
    expect(s.winRate).toBe(50);
    expect(s.totalPnl).toBe(6);
  });

  it('finds the verified opening of the current position through adds and partial closes', () => {
    const fills = [
      fill({ time: 1_000, startPosition: 0, size: 1 }),
      fill({ time: 2_000, startPosition: 1, size: 1 }),
      fill({ time: 3_000, startPosition: 2, isClose: true, size: 0.5 }),
    ];

    expect(
      findCurrentPositionOpenedAt(
        { walletAddress: '0x1', asset: 'BTC', dex: 'main', side: 'long', size: 1.5 },
        fills,
      ),
    ).toBe(1_000);
  });

  it('does not invent an opening when available fills start inside an existing position', () => {
    const fills = [
      fill({ time: 2_000, startPosition: 2, size: 0.5 }),
      fill({ time: 3_000, startPosition: 2.5, size: 0.5 }),
    ];

    expect(
      findCurrentPositionOpenedAt(
        { walletAddress: '0x1', asset: 'BTC', dex: 'main', side: 'long', size: 3 },
        fills,
      ),
    ).toBeNull();
  });

  it('recognizes the new side of a reversal at the reversal fill time', () => {
    const fills = rowsFromApiFill(
      apiFill('Long > Short', '2', 3, '10', '1', 2_000),
      'BTC',
      '0x1',
    );
    expect(
      findCurrentPositionOpenedAt(
        { walletAddress: '0x1', asset: 'BTC', dex: 'main', side: 'short', size: 1 },
        fills,
      ),
    ).toBe(2_000);
  });
});

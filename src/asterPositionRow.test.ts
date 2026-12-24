import { describe, expect, it } from 'vitest';
import {
  parseAsterMarginType,
  parseAsterWalletPositions,
  resolveAsterEntryPrice,
  resolveAsterMarginUsed,
  type AsterPositionRisk,
} from '@/asterApi';
import { finalizeAsterWalletPosition } from '@/asterTapi';
import { estimateAsterBreakEven, buildPositionRows } from '@/JournalOpenPositions';
import { aggregateAsterFills, asterTradesToFills, type AsterFill } from '@/asterFills';
import type { AsterUserTrade } from '@/asterApi';

/** Synthetic fixtures only — no live keys/addresses. */
const FAKE_USER = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

describe('Aster entry vs mark', () => {
  it('resolveAsterEntryPrice keeps API entry and rejects mark fallbacks', () => {
    expect(resolveAsterEntryPrice(90.67349)).toBeCloseTo(90.67349);
    expect(resolveAsterEntryPrice(0)).toBe(0);
    expect(resolveAsterEntryPrice(NaN)).toBe(0);
  });

  it('finalizeAsterWalletPosition does not invent entry from mark/notional', () => {
    const pos = finalizeAsterWalletPosition({
      asset: 'INTC',
      side: 'long',
      size: 3.12,
      entryPrice: 0,
      unrealizedPnl: -76.98,
      symbol: 'INTCUSDT',
      markPrice: 65.99873,
      notionalValue: 3.12 * 65.99873,
      marginUsed: 102.96,
      leverage: 2,
    });
    expect(pos.entryPrice).toBe(0);
    expect(pos.markPrice).toBeCloseTo(65.99873);
    expect(pos.marginUsed).toBeCloseTo(102.96);
  });

  it('parseAsterWalletPositions prefers positionRisk.entryPrice and Cross margin', () => {
    const raw: AsterPositionRisk[] = [
      {
        symbol: 'INTCUSDT',
        positionAmt: '3.12',
        entryPrice: '90.67349',
        markPrice: '65.99873',
        unRealizedProfit: '-76.98',
        liquidationPrice: '0',
        leverage: '2',
        isolatedMargin: '0',
        marginType: 'cross',
        positionSide: 'LONG',
        updateTime: 1_700_000_000_000,
        breakEvenPrice: '90.69',
        positionInitialMargin: '102.96',
        notional: String(3.12 * 65.99873),
      },
    ];
    const [pos] = parseAsterWalletPositions(raw);
    expect(pos?.entryPrice).toBeCloseTo(90.67349, 4);
    expect(pos?.markPrice).toBeCloseTo(65.99873, 4);
    expect(pos?.liquidationPrice).toBeUndefined();
    expect(pos?.marginType).toBe('cross');
    expect(pos?.marginUsed).toBeCloseTo(102.96, 2);
    expect(pos?.leverage).toBe(2);
    expect(pos?.breakEvenPrice).toBeCloseTo(90.69, 2);
    expect(pos?.size).toBeCloseTo(3.12);
  });
});

describe('Aster margin helpers', () => {
  it('parses margin type and derives Cross margin from notional/leverage', () => {
    expect(parseAsterMarginType('cross')).toBe('cross');
    expect(parseAsterMarginType('isolated')).toBe('isolated');
    expect(
      resolveAsterMarginUsed({
        isolatedMargin: 0,
        notional: 205.92,
        leverage: 2,
        marginType: 'cross',
      }),
    ).toBeCloseTo(102.96);
  });
});

describe('Aster funding + break-even on live rows', () => {
  it('estimateAsterBreakEven adjusts entry by funding/size', () => {
    const be = estimateAsterBreakEven('long', 90.67349, 3.12, -0.05);
    expect(be).toBeGreaterThan(90.67349);
  });

  it('buildPositionRows shows Aster entry≠mark, Cross margin, BE, funding, empty liq as —', () => {
    const rows = buildPositionRows(
      [],
      new Map(),
      [],
      [
        {
          asset: 'INTC',
          side: 'long',
          size: 3.12,
          entryPrice: 90.67349,
          unrealizedPnl: -76.98,
          symbol: 'INTCUSDT',
          markPrice: 65.99873,
          marginUsed: 102.96,
          marginType: 'cross',
          leverage: 2,
          breakEvenPrice: 90.69,
          fundingSinceOpen: -1.25,
          fundingKnown: true,
          walletAddress: FAKE_USER,
          notionalValue: 3.12 * 65.99873,
        },
      ],
      'Journal',
      [],
    );
    expect(rows).toHaveLength(1);
    const row = rows[0]!;
    expect(row.entryPrice).toBeCloseTo(90.67349);
    expect(row.currentPrice).toBeCloseTo(65.99873);
    expect(row.entryPrice).not.toBeCloseTo(row.currentPrice!);
    expect(row.margin).toBeCloseTo(102.96, 1);
    expect(row.marginMode).toBe('cross');
    expect(row.breakEvenPrice).toBeCloseTo(90.69, 2);
    expect(row.leverage).toBe(2);
    expect(row.funding).toBeCloseTo(-1.25);
    expect(row.liquidationPrice).toBeUndefined();
  });
});

describe('Aster scale-in fills (доборы)', () => {
  it('aggregateAsterFills weighted-averages scale-ins into open size/entry', () => {
    const fills: AsterFill[] = [
      {
        time: '2026-01-01T10:00:00.000Z',
        asset: 'INTC',
        market: 'crypto',
        side: 'long',
        isClose: false,
        price: 100,
        size: 2,
        quoteVolume: 200,
        fee: 0.1,
        quoteUnit: 'usdt',
        venue: 'Aster · Aster',
      },
      {
        time: '2026-01-02T10:00:00.000Z',
        asset: 'INTC',
        market: 'crypto',
        side: 'long',
        isClose: false,
        price: 80,
        size: 1.12,
        quoteVolume: 89.6,
        fee: 0.05,
        quoteUnit: 'usdt',
        venue: 'Aster · Aster',
      },
    ];
    const trades = aggregateAsterFills(fills);
    const open = trades.find((t) => t.exitPrice == null);
    expect(open?.size).toBeCloseTo(3.12, 4);
    expect(open?.entryPrice).toBeCloseTo((100 * 2 + 80 * 1.12) / 3.12, 4);
  });

  it('asterTradesToFills classifies BOTH buys as opens (scale-ins)', () => {
    const raw: AsterUserTrade[] = [
      {
        id: 1,
        symbol: 'INTCUSDT',
        side: 'BUY',
        positionSide: 'BOTH',
        price: '100',
        qty: '2',
        quoteQty: '200',
        commission: '0.1',
        commissionAsset: 'USDT',
        realizedPnl: '0',
        time: 1_700_000_000_000,
      },
      {
        id: 2,
        symbol: 'INTCUSDT',
        side: 'BUY',
        positionSide: 'BOTH',
        price: '80',
        qty: '1.12',
        quoteQty: '89.6',
        commission: '0.05',
        commissionAsset: 'USDT',
        realizedPnl: '0',
        time: 1_700_086_400_000,
      },
    ];
    const fills = asterTradesToFills(raw);
    expect(fills.every((f) => !f.isClose)).toBe(true);
    const trades = aggregateAsterFills(fills);
    expect(trades.find((t) => t.exitPrice == null)?.size).toBeCloseTo(3.12, 4);
  });
});

describe('userTrades window pagination helper', () => {
  it('continues fromId when a batch is full (1000) so scale-ins are not dropped', async () => {
    // Mirrors fetchAllAsterUserTrades pagination without hitting the network.
    async function collectWindow(
      fetchBatch: (fromId?: number) => Promise<Array<{ id: number; qty: string }>>,
    ) {
      const all: Array<{ id: number; qty: string }> = [];
      let fromId: number | undefined;
      for (;;) {
        const batch = await fetchBatch(fromId);
        all.push(...batch);
        if (batch.length < 1000) break;
        const lastId = batch[batch.length - 1]?.id;
        if (lastId == null) break;
        fromId = lastId + 1;
      }
      return all;
    }

    const rows = await collectWindow(async (fromId) => {
      if (fromId == null) {
        return Array.from({ length: 1000 }, (_, i) => ({ id: i + 1, qty: '0.01' }));
      }
      return [{ id: 1001, qty: '1.12' }];
    });
    expect(rows).toHaveLength(1001);
    expect(rows[1000]?.qty).toBe('1.12');
  });
});

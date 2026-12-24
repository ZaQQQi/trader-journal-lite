import { describe, expect, it } from 'vitest';
import {
  averageIntoOpenTrade,
  findMatchingOpenTrade,
  legCount,
  openPositionKey,
} from '@/tradeAveraging';
import { type Trade, type TradeInput } from '@/types';

function makeTrade(overrides: Partial<Trade> = {}): Trade {
  return {
    id: 't1',
    market: 'crypto',
    instrumentType: 'perp',
    asset: 'BTC',
    venue: 'Hyperliquid',
    dex: 'hyperliquid',
    side: 'long',
    entryDate: '2026-01-01',
    entryPrice: 100,
    size: 1,
    quoteUnit: 'usd',
    ...overrides,
  };
}

function makeInput(overrides: Partial<TradeInput> = {}): TradeInput {
  const { id: _id, ...rest } = { ...makeTrade(), ...overrides };
  return rest;
}

describe('openPositionKey', () => {
  it('normalizes asset case and venue alias', () => {
    const key = openPositionKey(makeTrade({ asset: 'btc', dex: 'Hyperliquid', venue: '' }));
    expect(key).toBe('crypto|perp|BTC|long|hyperliquid');
  });
});

describe('findMatchingOpenTrade', () => {
  it('finds open trade with same position key', () => {
    const open = makeTrade();
    const closed = makeTrade({ id: 't2', exitPrice: 110 });
    const match = findMatchingOpenTrade([open, closed], makeInput({ entryPrice: 105, size: 0.5 }));
    expect(match?.id).toBe('t1');
  });

  it('ignores closed incoming input', () => {
    const match = findMatchingOpenTrade([makeTrade()], makeInput({ exitPrice: 110 }));
    expect(match).toBeUndefined();
  });
});

describe('averageIntoOpenTrade', () => {
  it('averages entry price and sums size', () => {
    const existing = makeTrade({ entryPrice: 100, size: 1 });
    const incoming = makeInput({ entryDate: '2026-01-02', entryPrice: 120, size: 1, fee: 1 });
    const merged = averageIntoOpenTrade(existing, incoming);

    expect(merged.entryPrice).toBe(110);
    expect(merged.size).toBe(2);
    expect(merged.fee).toBe(1);
    expect(legCount(merged)).toBe(2);
    expect(merged.note).toContain('Усреднения:');
  });

  it('combines margin and weighted leverage', () => {
    const existing = makeTrade({ margin: 100, leverage: 5, size: 1, entryPrice: 100 });
    const incoming = makeInput({ margin: 50, leverage: 10, size: 0.5, entryPrice: 110 });
    const merged = averageIntoOpenTrade(existing, incoming);

    expect(merged.margin).toBe(150);
    expect(merged.leverage).toBeCloseTo(6.7, 1);
  });
});

import { describe, expect, it } from 'vitest';
import { calcPnl, getTradePnl, type Trade } from '@/types';

function makeTrade(overrides: Partial<Trade> = {}): Trade {
  return {
    id: 't1',
    market: 'crypto',
    instrumentType: 'perp',
    asset: 'BTC',
    venue: '',
    dex: '',
    side: 'long',
    entryDate: '2026-01-01',
    entryPrice: 100,
    size: 1,
    quoteUnit: 'usd',
    ...overrides,
  };
}

describe('calcPnl', () => {
  it('computes realized PnL for closed long minus fee', () => {
    const trade = makeTrade({ exitPrice: 110, fee: 2 });
    const { pnl, closed, live } = calcPnl(trade);
    expect(pnl).toBe(8);
    expect(closed).toBe(true);
    expect(live).toBe(false);
  });

  it('computes realized PnL for closed short', () => {
    const trade = makeTrade({ side: 'short', exitPrice: 90, fee: 1 });
    const { pnl } = calcPnl(trade);
    expect(pnl).toBe(9);
  });

  it('uses exchange realizedPnl when present for closed trade', () => {
    const trade = makeTrade({ exitPrice: 999, realizedPnl: -4.5, fee: 1 });
    const { pnl } = calcPnl(trade);
    expect(pnl).toBe(-4.5);
  });

  it('computes unrealized PnL without entry fee for open position', () => {
    const trade = makeTrade({ fee: 5 });
    const { pnl, closed, live } = calcPnl(trade, 105);
    expect(pnl).toBe(5);
    expect(closed).toBe(false);
    expect(live).toBe(true);
  });

  it('computes ROE percent from margin when set', () => {
    const trade = makeTrade({ margin: 50, leverage: 10, exitPrice: 110 });
    const { pnl, pnlPct } = calcPnl(trade);
    expect(pnl).toBe(10);
    expect(pnlPct).toBeCloseTo(20, 5);
  });

  it('returns zero when open and no current price', () => {
    const { pnl, live } = calcPnl(makeTrade());
    expect(pnl).toBe(0);
    expect(live).toBe(false);
  });
});

describe('getTradePnl', () => {
  it('prefers closeFillPnl for synced Hyperliquid closed trades', () => {
    const trade = makeTrade({
      venue: 'Hyperliquid',
      exitPrice: 200,
      closeFillPnl: 12.34,
    });
    const { pnl } = getTradePnl(trade);
    expect(pnl).toBe(12.34);
  });

  it('prefers exchangeUnrealizedPnl for open synced trade without live price', () => {
    const trade = makeTrade({
      dex: 'hyperliquid',
      exchangeUnrealizedPnl: -3.21,
    });
    const { pnl, live } = getTradePnl(trade);
    expect(pnl).toBe(-3.21);
    expect(live).toBe(true);
  });

  it('uses wallet unrealizedPnl for open synced trade on stocks market', () => {
    const trade = makeTrade({
      market: 'stocks',
      asset: 'WDC',
      venue: 'Hyperliquid',
      instrumentType: 'perp',
    });
    const { pnl, live } = getTradePnl(trade, new Map(), {
      unrealizedPnl: -25.35,
      marginUsed: 120,
    });
    expect(pnl).toBe(-25.35);
    expect(live).toBe(true);
  });
});

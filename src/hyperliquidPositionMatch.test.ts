import { describe, expect, it } from 'vitest';
import {
  findHlPositionForTrade,
  positionLookupKey,
  resolveTradeHlFundingValue,
  resolveTradePositionMeta,
  walletPositionToMeta,
} from '@/hyperliquidPositionMatch';
import { resolveHlFundingDisplay, type HlWalletPosition } from '@/hyperliquidApi';
import { type Trade } from '@/types';

function makeTrade(overrides: Partial<Trade> = {}): Trade {
  return {
    id: 't1',
    market: 'crypto',
    instrumentType: 'perp',
    asset: 'BTC',
    venue: 'Hyperliquid · Hyperliquid',
    dex: 'hyperliquid',
    side: 'long',
    entryDate: '2026-01-01',
    entryPrice: 100000,
    size: 0.01,
    quoteUnit: 'usd',
    ...overrides,
  };
}

function makePosition(overrides: Partial<HlWalletPosition> = {}): HlWalletPosition {
  return {
    asset: 'BTC',
    side: 'long',
    size: 0.01,
    signedSize: 0.01,
    entryPrice: 100000,
    positionValue: 1000,
    unrealizedPnl: 5,
    fundingSinceOpen: 0.036649,
    dex: 'main',
    ...overrides,
  };
}

describe('positionLookupKey', () => {
  it('builds stable dex|asset|side key', () => {
    expect(positionLookupKey('main', 'btc', 'long')).toBe('main|BTC|long');
  });
});

describe('findHlPositionForTrade', () => {
  it('matches by asset and side', () => {
    const pos = makePosition();
    const match = findHlPositionForTrade(makeTrade(), [pos]);
    expect(match).toBe(pos);
  });

  it('filters by wallet when trade has walletAddress', () => {
    const walletA = '0xaaaa0000000000000000000000000000000001';
    const walletB = '0xbbbb0000000000000000000000000000000002';
    const posA = makePosition({ walletAddress: walletA, size: 0.01 });
    const posB = makePosition({ walletAddress: walletB, size: 0.02 });
    const match = findHlPositionForTrade(makeTrade({ walletAddress: walletA, size: 0.01 }), [
      posB,
      posA,
    ]);
    expect(match?.walletAddress).toBe(walletA);
  });

  it('prefers dex from trade hlDex over other candidates', () => {
    const main = makePosition({ dex: 'main', size: 0.01 });
    const xyz = makePosition({ dex: 'xyz', size: 0.01, asset: 'SILVER' });
    const match = findHlPositionForTrade(
      makeTrade({ asset: 'SILVER', market: 'commodities', hlDex: 'xyz', size: 1 }),
      [main, xyz],
    );
    expect(match?.dex).toBe('xyz');
  });

  it('picks closest size when multiple same-dex candidates', () => {
    const small = makePosition({ size: 0.009 });
    const large = makePosition({ size: 0.05 });
    const match = findHlPositionForTrade(makeTrade({ size: 0.01 }), [large, small]);
    expect(match?.size).toBe(0.009);
  });

  it('returns undefined when no asset match', () => {
    expect(findHlPositionForTrade(makeTrade({ asset: 'ETH' }), [makePosition()])).toBeUndefined();
  });
});

describe('walletPositionToMeta', () => {
  it('inverts API funding sign for UI display', () => {
    const meta = walletPositionToMeta(makePosition({ fundingSinceOpen: 0.036649 }));
    expect(meta.fundingSinceOpen).toBeCloseTo(-0.036649, 6);
    expect(resolveHlFundingDisplay(0.036649, 'long', 'main')).toBeCloseTo(-0.036649, 6);
  });
});

describe('resolveTradeHlFundingValue', () => {
  it('uses live wallet funding when position matched', () => {
    const value = resolveTradeHlFundingValue(makeTrade(), [
      makePosition({ fundingSinceOpen: 0.1 }),
    ]);
    expect(value).toBeCloseTo(-0.1, 6);
  });

  it('falls back to stored trade funding when no live match', () => {
    const value = resolveTradeHlFundingValue(makeTrade({ fundingSinceOpen: 0.02, asset: 'ETH' }), [
      makePosition(),
    ]);
    expect(value).toBeCloseTo(-0.02, 6);
  });
});

describe('resolveTradePositionMeta', () => {
  it('returns undefined for closed trades', () => {
    expect(
      resolveTradePositionMeta(makeTrade({ exitPrice: 101000 }), [makePosition()]),
    ).toBeUndefined();
  });

  it('returns live meta for open Hyperliquid perp', () => {
    const meta = resolveTradePositionMeta(makeTrade(), [makePosition({ leverage: 10 })]);
    expect(meta?.leverage).toBe(10);
    expect(meta?.fundingSinceOpen).toBeCloseTo(-0.036649, 6);
  });
});

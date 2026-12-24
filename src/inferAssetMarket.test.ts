import { describe, expect, it } from 'vitest';
import { inferMarketFromAsset, resolveTradeMarket } from '@/inferAssetMarket';
import type { Trade } from '@/types';

describe('inferAssetMarket', () => {
  it('classifies Hyperliquid xyz equities as stocks', () => {
    expect(inferMarketFromAsset('MSFT', { rawCoin: 'MSFT (xyz)' })).toBe('stocks');
    expect(inferMarketFromAsset('GOOGL', { hlDex: 'xyz' })).toBe('stocks');
    expect(inferMarketFromAsset('MSTR', { rawCoin: 'xyz:MSTR' })).toBe('stocks');
  });

  it('classifies commodities and commodity ETFs as commodities', () => {
    expect(inferMarketFromAsset('GOLD', { hlDex: 'xyz' })).toBe('commodities');
    expect(inferMarketFromAsset('WTIOIL', { rawCoin: 'WTIOIL (xyz)' })).toBe('commodities');
    expect(inferMarketFromAsset('GLD', { hlDex: 'xyz' })).toBe('commodities');
  });

  it('keeps main dex as crypto', () => {
    expect(inferMarketFromAsset('BTC', { hlDex: 'main' })).toBe('crypto');
    expect(inferMarketFromAsset('ETH', { rawCoin: 'ETH' })).toBe('crypto');
  });

  it('fixes stored commodities label for stock tickers', () => {
    const trade = {
      market: 'commodities',
      asset: 'MSFT',
      hlDex: 'xyz',
      venue: 'Hyperliquid',
      dex: '',
    } as Pick<Trade, 'market' | 'asset' | 'venue' | 'dex' | 'hlDex'>;
    expect(resolveTradeMarket(trade)).toBe('stocks');
  });
});

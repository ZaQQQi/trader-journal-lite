import { describe, expect, it, vi } from 'vitest';
import { earningsSymbolsFromJournal } from './calendarSymbols.ts';
import type { Trade } from '@/types';

vi.mock('@/marketsWatchlist', () => ({
  loadMarketsWatchlist: () => [
    { symbol: 'AAPL', kind: 'stock' },
    { symbol: 'BTC', kind: 'crypto' },
  ],
}));

function trade(partial: Partial<Trade>): Trade {
  return {
    id: '1',
    market: 'crypto',
    instrumentType: 'perp',
    asset: 'BTC',
    venue: 'hyperliquid',
    dex: 'hyperliquid',
    side: 'long',
    entryDate: '2026-01-01',
    entryPrice: 1,
    size: 1,
    quoteUnit: 'usd',
    ...partial,
  };
}

describe('earningsSymbolsFromJournal', () => {
  it('keeps watchlist stocks and open stock trades, skips crypto', () => {
    const symbols = earningsSymbolsFromJournal([
      trade({ id: 'c', market: 'crypto', asset: 'ETH' }),
      trade({ id: 's', market: 'stocks', asset: 'NVDA', instrumentType: 'spot' }),
      trade({
        id: 'closed',
        market: 'stocks',
        asset: 'MSFT',
        instrumentType: 'spot',
        exitPrice: 2,
        exitDate: '2026-01-02',
      }),
    ]);
    expect(symbols.sort()).toEqual(['AAPL', 'NVDA']);
  });
});

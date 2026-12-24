import type { Trade } from '@/types';

export function makeTrade(partial: Partial<Trade> & Pick<Trade, 'id'>): Trade {
  return {
    market: 'crypto',
    instrumentType: 'perp',
    asset: 'BTC',
    venue: 'Hyperliquid',
    dex: '',
    side: 'long',
    entryDate: '2026-01-01',
    entryPrice: 100,
    size: 1,
    quoteUnit: 'usdc',
    ...partial,
  };
}

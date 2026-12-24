import type { Trade } from '@/types';

function demoTrade(
  id: string,
  asset: string,
  side: 'long' | 'short',
  entryDate: string,
  exitDate: string,
  entryPrice: number,
  exitPrice: number,
  realizedPnl: number,
): Trade {
  return {
    id,
    market: asset === 'GOLD' ? 'commodities' : 'crypto',
    instrumentType: 'perp',
    asset,
    venue: 'Demo',
    dex: 'manual',
    side,
    entryDate,
    exitDate,
    entryPrice,
    exitPrice,
    size: 1,
    quoteUnit: 'usd',
    realizedPnl,
    note: 'Demo account',
  };
}

/** Synthetic closed journal trades for Lite demo — no wallet addresses. */
export function generateLiteDemoTrades(): Trade[] {
  return [
    demoTrade('demo-btc-1', 'BTC', 'long', '2025-12-01', '2025-12-02', 92000, 93500, 420),
    demoTrade('demo-btc-2', 'BTC', 'short', '2025-11-28', '2025-11-29', 94000, 94800, -180),
    demoTrade('demo-eth-1', 'ETH', 'long', '2025-11-30', '2025-12-01', 3200, 3280, 95),
    demoTrade('demo-eth-2', 'ETH', 'short', '2025-11-25', '2025-11-26', 3350, 3320, 60),
    demoTrade('demo-sol-1', 'SOL', 'long', '2025-11-27', '2025-11-28', 210, 205, -40),
    demoTrade('demo-sol-2', 'SOL', 'long', '2025-11-22', '2025-11-23', 198, 212, 110),
    demoTrade('demo-gold-1', 'GOLD', 'long', '2025-12-03', '2025-12-04', 2650, 2668, 75),
    demoTrade('demo-gold-2', 'GOLD', 'short', '2025-11-20', '2025-11-21', 2680, 2688, -25),
    demoTrade('demo-btc-3', 'BTC', 'long', '2025-11-18', '2025-11-19', 90000, 91200, 200),
    demoTrade('demo-eth-3', 'ETH', 'short', '2025-11-15', '2025-11-16', 3400, 3385, 30),
  ];
}
import { describe, expect, it } from 'vitest';
import { filterTradesForAnalytics } from '@/analytics/filterTrades';
import { WALLET_FILTER_NONE } from '@/tradeTableWalletFilter';
import { makeTrade } from '@/analytics/testFixtures';

const HL = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

describe('filterTradesForAnalytics wallet', () => {
  const trades = [
    makeTrade({
      id: 'hl',
      walletAddress: HL,
      venue: 'Hyperliquid',
      exitDate: '2026-06-01',
      exitPrice: 2,
      entryPrice: 1,
    }),
    makeTrade({
      id: 'manual',
      venue: 'Binance',
      exitDate: '2026-06-02',
      exitPrice: 2,
      entryPrice: 1,
    }),
  ];

  it('filters by wallet address', () => {
    const filtered = filterTradesForAnalytics(
      trades,
      { range: 'all', venue: 'all', asset: 'all', wallet: HL },
      Date.now(),
      { myWallets: [] },
    );
    expect(filtered.map((t) => t.id)).toEqual(['hl']);
  });

  it('filters trades without wallet', () => {
    const filtered = filterTradesForAnalytics(
      trades,
      { range: 'all', venue: 'all', asset: 'all', wallet: WALLET_FILTER_NONE },
      Date.now(),
    );
    expect(filtered.map((t) => t.id)).toEqual(['manual']);
  });
});
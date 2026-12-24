import { describe, expect, it } from 'vitest';
import { buildWalletComparisonRows, sortWalletComparisonRows } from '@/analytics/walletComparison';
import { makeTrade } from '@/analytics/testFixtures';

const A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

describe('walletComparison', () => {
  it('groups by wallet and sorts by pnl', () => {
    const trades = [
      makeTrade({
        id: '1',
        walletAddress: A,
        exitDate: '2026-01-01',
        entryPrice: 100,
        exitPrice: 120,
        size: 1,
        fee: 0,
      }),
      makeTrade({
        id: '2',
        venue: 'Binance',
        exitDate: '2026-01-02',
        entryPrice: 100,
        exitPrice: 90,
        size: 1,
        fee: 0,
      }),
    ];
    const rows = buildWalletComparisonRows(trades, { myWallets: [] }, 'No wallet');
    expect(rows).toHaveLength(2);
    const sorted = sortWalletComparisonRows(rows, 'totalPnl', false);
    expect(sorted[0]!.totalPnl).toBeGreaterThanOrEqual(sorted[1]!.totalPnl);
  });
});
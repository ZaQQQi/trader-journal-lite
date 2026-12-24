import { describe, expect, it } from 'vitest';
import type { HlWalletSnapshot } from '@/hyperliquidApi';
import { buildWalletCardModel, maxDrawdownPct, sharpeFromEquity } from '@/walletCardStats';

describe('wallet card stats', () => {
  it('measures peak-to-trough drawdown', () => {
    expect(maxDrawdownPct([100, 80, 120, 90])).toBeCloseTo(25);
    expect(maxDrawdownPct([])).toBeNull();
  });

  it('skips sharpe on a short curve', () => {
    expect(sharpeFromEquity([1, 2, 3])).toBeNull();
  });

  it('tags a large long-biased account', () => {
    const day = 24 * 60 * 60 * 1000;
    const snapshot: HlWalletSnapshot = {
      positions: [
        {
          asset: 'BTC',
          side: 'long',
          size: 1,
          signedSize: 1,
          entryPrice: 1,
          positionValue: 2_000_000,
          unrealizedPnl: 10,
          fundingSinceOpen: 0,
          dex: 'main',
        },
      ],
      spotBalances: [],
      summary: {
        totalEquity: 2_000_000,
        accountValue: 1_500_000,
        dexAccountValue: 0,
        marginUsed: 0,
        withdrawable: 0,
        spotUsd: 500_000,
        perpUpnl: 10,
      },
      portfolio: {
        all: {
          day: { accountValueHistory: [], pnlHistory: [], volume: 0 },
          week: { accountValueHistory: [], pnlHistory: [], volume: 0 },
          month: { accountValueHistory: [], pnlHistory: [], volume: 0 },
          allTime: {
            accountValueHistory: [
              { t: 0, v: 100 },
              { t: 100 * day, v: 80 },
            ],
            pnlHistory: [
              { t: 0, v: 0 },
              { t: 100 * day, v: 1_500_000 },
            ],
            volume: 0,
          },
        },
        perp: {
          day: { accountValueHistory: [], pnlHistory: [], volume: 0 },
          week: { accountValueHistory: [], pnlHistory: [], volume: 0 },
          month: { accountValueHistory: [], pnlHistory: [], volume: 0 },
          allTime: { accountValueHistory: [], pnlHistory: [], volume: 0 },
        },
      },
    };
    const model = buildWalletCardModel(snapshot);
    expect(model.tags).toContain('whale');
    expect(model.tags).toContain('bullish');
    expect(model.tags).toContain('largeGain');
    expect(model.tags).toContain('longTerm');
    expect(model.netPnl).toBe(1_500_000);
    expect(model.maxDrawdownPct).toBeCloseTo(20);
    expect(model.longPnl).toBe(10);
    expect(model.positions).toBe(1);
  });
});

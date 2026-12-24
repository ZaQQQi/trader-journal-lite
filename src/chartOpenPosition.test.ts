import { describe, expect, it } from 'vitest';
import { chartSymbolMatchesAsset, snapshotsForChart } from '@/chartOpenPosition';

describe('chartSymbolMatchesAsset', () => {
  it('matches BTC journal asset to Bybit perp chart', () => {
    expect(chartSymbolMatchesAsset('BYBIT:BTCUSDT.P', 'BTC')).toBe(true);
  });

  it('matches ETH to a Binance spot-style ticker', () => {
    expect(chartSymbolMatchesAsset('BINANCE:ETHUSDT', 'ETH')).toBe(true);
  });

  it('does not match SILVER to a GOLD chart', () => {
    expect(chartSymbolMatchesAsset('TVC:GOLD', 'SILVER')).toBe(false);
  });

  it('matches PENDLE perp chart', () => {
    expect(chartSymbolMatchesAsset('BYBIT:PENDLEUSDT.P', 'PENDLE')).toBe(true);
  });
});

describe('snapshotsForChart', () => {
  it('shows only the live Hyperliquid row, not a stale opposite-side journal trade', () => {
    const rows = snapshotsForChart('BYBIT:DASHUSDT.P', [
      {
        asset: 'DASH',
        side: 'short',
        size: 2.09,
        signedSize: -2.09,
        entryPrice: 57181,
        positionValue: 119_508,
        unrealizedPnl: -9.32,
        liquidationPrice: 28176,
        fundingSinceOpen: 0,
        marginUsed: 64.41,
        leverage: 2,
        dex: 'main',
      },
    ], []);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.side).toBe('short');
    expect(rows[0]?.size).toBe(2.09);
    expect(rows[0]?.pnl).toBeCloseTo(-9.32);
  });
});

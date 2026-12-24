import { describe, expect, it } from 'vitest';
import { bestWorstAssetsForTrades } from '@/analytics/assetExtremes';
import { makeTrade } from '@/analytics/testFixtures';
import { HYPERLIQUID_VENUE } from '@/hyperliquidFills';

describe('bestWorstAssetsForTrades', () => {
  it('uses net perp funding and keeps spot and perp rows separate', () => {
    const result = bestWorstAssetsForTrades(
      [
        makeTrade({
          id: 'btc-perp',
          asset: 'BTC',
          venue: HYPERLIQUID_VENUE,
          instrumentType: 'perp',
          exitPrice: 110,
          exitDate: '2026-01-02',
          closeFillPnl: 100,
          funding: -150,
        }),
        makeTrade({
          id: 'btc-spot',
          asset: 'BTC',
          venue: HYPERLIQUID_VENUE,
          instrumentType: 'spot',
          exitPrice: 110,
          exitDate: '2026-01-02',
          closeFillPnl: 20,
          funding: 999,
        }),
        makeTrade({
          id: 'eth-perp',
          asset: 'ETH',
          venue: HYPERLIQUID_VENUE,
          instrumentType: 'perp',
          exitPrice: 110,
          exitDate: '2026-01-02',
          closeFillPnl: 10,
        }),
      ],
      { spot: 'Spot', perp: 'Perp' },
    );

    expect(result.best).toMatchObject({ asset: 'BTC · Spot', pnl: 20 });
    expect(result.worst).toMatchObject({ asset: 'BTC · Perp', pnl: -50 });
  });
});

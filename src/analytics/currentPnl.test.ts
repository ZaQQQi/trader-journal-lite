import { describe, expect, it } from 'vitest';
import { makeTrade } from '@/analytics/testFixtures';
import { summarizeOpenPositionPnl } from '@/analytics/currentPnl';
import { HYPERLIQUID_VENUE } from '@/hyperliquidFills';
import type { HlWalletPosition } from '@/hyperliquidApi';

const wallet = '0x1111111111111111111111111111111111111111';

function hlPosition(unrealizedPnl: number): HlWalletPosition {
  return {
    asset: 'BTC',
    side: 'long',
    size: 2,
    signedSize: 2,
    entryPrice: 100,
    positionValue: 200,
    unrealizedPnl,
    fundingSinceOpen: 0,
    dex: 'main',
    walletAddress: wallet,
  };
}

describe('summarizeOpenPositionPnl', () => {
  it('counts matched live positions once when several journal trades map to one position', () => {
    const trades = [
      makeTrade({ id: 'one', venue: HYPERLIQUID_VENUE, walletAddress: wallet }),
      makeTrade({ id: 'two', venue: HYPERLIQUID_VENUE, walletAddress: wallet }),
    ];

    expect(summarizeOpenPositionPnl(trades, new Map(), [hlPosition(12)], [])).toEqual({
      unrealizedPnl: 12,
      openPositionsCount: 1,
    });
  });

  it('uses the fetched wallet snapshot for a wallet outside the journal live snapshot and deduplicates', () => {
    const snapshotWallet = '0x2222222222222222222222222222222222222222';
    const trades = [
      makeTrade({
        id: 'snapshot-trade',
        venue: HYPERLIQUID_VENUE,
        walletAddress: snapshotWallet,
        exchangeUnrealizedPnl: 2,
      }),
      makeTrade({
        id: 'same-position',
        venue: HYPERLIQUID_VENUE,
        walletAddress: snapshotWallet,
        exchangeUnrealizedPnl: 2,
      }),
    ];

    expect(
      summarizeOpenPositionPnl(
        trades,
        new Map(),
        [
          { ...hlPosition(7), walletAddress: snapshotWallet },
          { ...hlPosition(12), walletAddress: snapshotWallet },
        ],
        [],
      ),
    ).toEqual({ unrealizedPnl: 12, openPositionsCount: 1 });
  });

  it('uses journal current prices for unmatched positions and excludes positions without live PnL', () => {
    const trades = [
      makeTrade({ id: 'priced', venue: 'Bybit', asset: 'ETH', entryPrice: 100 }),
      makeTrade({ id: 'unpriced', venue: 'Bybit', asset: 'SOL', entryPrice: 50 }),
    ];

    expect(summarizeOpenPositionPnl(trades, new Map([['ETH', 110]]), [], [])).toEqual({
      unrealizedPnl: 10,
      openPositionsCount: 1,
    });
  });
});

import { describe, expect, it } from 'vitest';
import {
  aggregateHyperliquidFills,
  HYPERLIQUID_VENUE,
  spotTransfersFromLedgerUpdates,
  type HyperliquidFill,
} from '@/hyperliquidFills';

const WALLET = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const EXTERNAL = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

function spotFill(time: number, isClose: boolean, price: number, size = 1): HyperliquidFill {
  return {
    time: new Date(time).toISOString(),
    asset: 'BTC',
    market: 'crypto',
    side: 'long',
    isClose,
    isSpot: true,
    price,
    size,
    fee: 0,
    closedPnl: 0,
    quoteUnit: 'usdc',
    venue: HYPERLIQUID_VENUE,
  };
}

describe('Hyperliquid spot transfers', () => {
  it('uses external spot ledger transfers as inventory basis when aggregating realized PnL', () => {
    const transfers = spotTransfersFromLedgerUpdates(
      [
        {
          time: 1000,
          delta: {
            type: 'spotTransfer',
            token: 'BTC',
            amount: '1',
            usdcValue: '10000',
            user: EXTERNAL,
            destination: WALLET,
            sourceDex: 'spot',
            destinationDex: 'spot',
          },
        },
        {
          time: 2000,
          delta: {
            type: 'spotTransfer',
            token: 'BTC',
            amount: '0.5',
            usdcValue: '5000',
            user: WALLET,
            destination: EXTERNAL,
            sourceDex: 'spot',
            destinationDex: 'spot',
          },
        },
      ],
      WALLET,
    );

    expect(transfers).toHaveLength(2);
    expect(transfers[0]).toMatchObject({ asset: 'BTC', amount: 1, usdValue: 10000 });
    expect(transfers[1]).toMatchObject({ asset: 'BTC', amount: -0.5 });

    const trades = aggregateHyperliquidFills([spotFill(3000, true, 12000, 0.5)], transfers);

    expect(trades).toHaveLength(1);
    expect(trades[0]).toMatchObject({
      instrumentType: 'spot',
      size: 0.5,
      entryPrice: 10000,
      closeFillPnl: 1000,
    });
  });

  it('reduces spot inventory on external out-transfers without realizing a sale', () => {
    const transfers = spotTransfersFromLedgerUpdates(
      [
        {
          time: 2000,
          delta: {
            type: 'send',
            token: 'BTC',
            amount: '1',
            usdcValue: '10000',
            user: WALLET,
            destination: EXTERNAL,
          },
        },
      ],
      WALLET,
    );
    const trades = aggregateHyperliquidFills(
      [spotFill(1000, false, 10000, 2), spotFill(3000, true, 12000)],
      transfers,
    );

    expect(trades).toHaveLength(1);
    expect(trades[0]?.closeFillPnl).toBeCloseTo(2000);
    expect(trades[0]?.size).toBe(1);
  });

  it('does not invent a zero-cost basis for an incoming transfer without USD value', () => {
    const transfers = spotTransfersFromLedgerUpdates(
      [
        {
          time: 1000,
          delta: {
            type: 'spotTransfer',
            token: 'BTC',
            amount: '1',
            user: EXTERNAL,
            destination: WALLET,
          },
        },
      ],
      WALLET,
    );
    const trades = aggregateHyperliquidFills([spotFill(2000, true, 12000)], transfers);

    expect(trades).toHaveLength(1);
    expect(trades[0]?.entryPrice).toBe(12000);
  });
});

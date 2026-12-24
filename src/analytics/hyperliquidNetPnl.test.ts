import { describe, expect, it } from 'vitest';
import { makeTrade } from '@/analytics/testFixtures';
import {
  listHyperliquidAnalyticsWallets,
  summarizeHyperliquidNetPnl,
} from '@/analytics/hyperliquidNetPnl';
import { HYPERLIQUID_VENUE } from '@/hyperliquidFills';
import type { HlPortfolio, HlWalletSnapshot } from '@/hyperliquidApi';

function portfolioWithAllTimePnl(value: number): HlPortfolio {
  const bucket = { accountValueHistory: [], pnlHistory: [], volume: 0 };
  return {
    all: {
      day: bucket,
      week: bucket,
      month: bucket,
      allTime: { ...bucket, pnlHistory: [{ t: 1, v: value }] },
    },
    perp: { day: bucket, week: bucket, month: bucket, allTime: bucket },
  };
}

function snapshot(pnlHistoryValue?: number): HlWalletSnapshot {
  return {
    positions: [
      {
        asset: 'BTC',
        side: 'long',
        size: 1,
        signedSize: 1,
        entryPrice: 100,
        positionValue: 110,
        unrealizedPnl: 10,
        fundingSinceOpen: 0,
        dex: 'main',
      },
    ],
    spotBalances: [],
    summary: {
      totalEquity: 1000,
      accountValue: 900,
      dexAccountValue: 0,
      marginUsed: 100,
      withdrawable: 800,
      spotUsd: 100,
      perpUpnl: 10,
    },
    portfolio: pnlHistoryValue == null ? null : portfolioWithAllTimePnl(pnlHistoryValue),
  };
}

describe('summarizeHyperliquidNetPnl', () => {
  it('uses portfolio all-time PnL and reconciles the displayed components', () => {
    const closed = makeTrade({
      id: 'closed',
      venue: HYPERLIQUID_VENUE,
      exitPrice: 110,
      exitDate: '2026-01-02',
      closeFillPnl: 100,
      fees: 5,
      funding: -8,
    });

    const open = makeTrade({
      id: 'open',
      venue: HYPERLIQUID_VENUE,
      fees: 2,
      funding: 3,
    });

    const result = summarizeHyperliquidNetPnl([closed, open], [snapshot(120)], 1);

    expect(result).toMatchObject({
      netPnl: 120,
      realizedPnl: 100,
      fees: 7,
      funding: -4,
      unattributedFunding: 1,
      openUpnl: 10,
      spotTransfersPnl: 21,
      source: 'portfolio',
    });
  });

  describe('listHyperliquidAnalyticsWallets', () => {
    it('includes trade wallets alongside configured sync wallets', () => {
      const tradeWallet = '0x2222222222222222222222222222222222222222';
      const trade = makeTrade({
        id: 'trade-wallet',
        venue: HYPERLIQUID_VENUE,
        walletAddress: tradeWallet,
      });

      expect(
        listHyperliquidAnalyticsWallets(
          [trade],
          ['0x1111111111111111111111111111111111111111'],
        ),
      ).toEqual(['0x1111111111111111111111111111111111111111', tradeWallet]);
    });
  });

  it('falls back to trade PnL, fees, funding and open uPnL without portfolio history', () => {
    const trade = makeTrade({
      id: 'fallback',
      venue: HYPERLIQUID_VENUE,
      exitPrice: 10,
      exitDate: '2026-01-02',
      closeFillPnl: 20,
      fees: 3,
      funding: -2,
    });

    const result = summarizeHyperliquidNetPnl([trade], [snapshot()], 1);

    expect(result).toMatchObject({
      netPnl: 26,
      realizedPnl: 20,
      fees: 3,
      funding: -1,
      openUpnl: 10,
      spotTransfersPnl: null,
      source: 'derived',
    });
  });
});

import { describe, expect, it } from 'vitest';
import { makeTrade } from '@/analytics/testFixtures';
import { HYPERLIQUID_VENUE } from '@/hyperliquidFills';
import {
  applyTradeTableSelectionFilters,
  WALLET_FILTER_ALL,
} from '@/tradeTableWalletFilter';
import {
  closedTradesFromSelection,
  computeClosedStats,
  computeOpenStats,
  computeSummaryStats,
  filterTradesForSummaryScope,
  formatProfitFactor,
  openTradesFromSelection,
} from '@/journalTradeStats';
import { isTradeClosed, isTradeOpen } from '@/types';

const HL_A = '0x1111111111111111111111111111111111111111';
const HL_B = '0x2222222222222222222222222222222222222222';

describe('computeClosedStats', () => {
  const closed = [
    makeTrade({
      id: 'w1',
      walletAddress: HL_A,
      venue: HYPERLIQUID_VENUE,
      exitPrice: 120,
      exitDate: '2026-02-01',
      closeFillPnl: 20,
    }),
    makeTrade({
      id: 'w2',
      walletAddress: HL_A,
      venue: HYPERLIQUID_VENUE,
      exitPrice: 90,
      exitDate: '2026-02-01',
      closeFillPnl: -10,
    }),
    makeTrade({
      id: 'be',
      walletAddress: HL_A,
      venue: HYPERLIQUID_VENUE,
      exitPrice: 100,
      exitDate: '2026-02-01',
      closeFillPnl: 0,
    }),
    makeTrade({
      id: 'w3',
      walletAddress: HL_B,
      venue: HYPERLIQUID_VENUE,
      exitPrice: 130,
      exitDate: '2026-02-01',
      closeFillPnl: 40,
    }),
  ];

  it('splits winners/losers/BE and computes profit factor', () => {
    const stats = computeClosedStats(closed);
    expect(stats.count).toBe(4);
    expect(stats.wins).toBe(2);
    expect(stats.losses).toBe(1);
    expect(stats.breakeven).toBe(1);
    expect(stats.grossProfit).toBe(60);
    expect(stats.grossLoss).toBe(-10);
    expect(stats.avgWin).toBe(30);
    expect(stats.avgLoss).toBe(-10);
    expect(stats.profitFactor).toBe(6);
    expect(stats.totalPnl).toBe(50);
    expect(stats.best?.id).toBe('w3');
    expect(stats.worst?.id).toBe('w2');
  });

  it('scopes closed stats to wallet selection filters', () => {
    const openExtra = makeTrade({
      id: 'open-a',
      walletAddress: HL_A,
      venue: HYPERLIQUID_VENUE,
    });
    const all = [...closed, openExtra];
    const scoped = applyTradeTableSelectionFilters(all, {
      walletFilter: HL_A,
      instrumentFilter: 'all',
      marketFilter: '',
      assetFilter: '',
      venueFilter: '',
    });
    expect(scoped.filter(isTradeOpen)).toHaveLength(1);
    const closedOnly = closedTradesFromSelection(scoped);
    expect(closedOnly.map((t) => t.id).sort()).toEqual(['be', 'w1', 'w2']);
    const stats = computeClosedStats(closedOnly);
    expect(stats.count).toBe(3);
    expect(stats.wins).toBe(1);
    expect(stats.losses).toBe(1);
    expect(stats.breakeven).toBe(1);
    expect(stats.grossProfit).toBe(20);
    expect(stats.grossLoss).toBe(-10);
    expect(stats.profitFactor).toBe(2);
    expect(stats.totalPnl).toBe(10);
  });

  it('returns null profit factor when there are no losses', () => {
    const onlyWins = computeClosedStats([
      makeTrade({
        id: 'a',
        venue: HYPERLIQUID_VENUE,
        exitPrice: 1,
        exitDate: '2026-02-01',
        closeFillPnl: 5,
      }),
    ]);
    expect(onlyWins.profitFactor).toBeNull();
    expect(formatProfitFactor(null)).toBe('—');
    expect(formatProfitFactor(1.5)).toMatch(/^1[,.]50$/);
  });

  it('all-wallets selection keeps full closed set', () => {
    const scoped = applyTradeTableSelectionFilters(closed, {
      walletFilter: WALLET_FILTER_ALL,
      instrumentFilter: 'all',
      marketFilter: '',
      assetFilter: '',
      venueFilter: '',
    });
    expect(computeClosedStats(closedTradesFromSelection(scoped)).count).toBe(4);
  });
});

describe('computeOpenStats', () => {
  it('aggregates unrealized PnL winners/losers/best/worst', () => {
    const open = [
      makeTrade({ id: 'o1', walletAddress: HL_A, venue: HYPERLIQUID_VENUE, exchangeUnrealizedPnl: 12 }),
      makeTrade({ id: 'o2', walletAddress: HL_A, venue: HYPERLIQUID_VENUE, exchangeUnrealizedPnl: -4 }),
      makeTrade({ id: 'o3', walletAddress: HL_B, venue: HYPERLIQUID_VENUE, exchangeUnrealizedPnl: 0 }),
    ];
    const scoped = applyTradeTableSelectionFilters(open, {
      walletFilter: HL_A,
      instrumentFilter: 'all',
      marketFilter: '',
      assetFilter: '',
      venueFilter: '',
    });
    const openOnly = openTradesFromSelection(scoped);
    expect(openOnly.map((t) => t.id).sort()).toEqual(['o1', 'o2']);
    const stats = computeOpenStats(openOnly);
    expect(stats.count).toBe(2);
    expect(stats.totalUnrealizedPnl).toBe(8);
    expect(stats.wins).toBe(1);
    expect(stats.losses).toBe(1);
    expect(stats.breakeven).toBe(0);
    expect(stats.grossProfit).toBe(12);
    expect(stats.grossLoss).toBe(-4);
    expect(stats.best?.id).toBe('o1');
    expect(stats.worst?.id).toBe('o2');
    expect(open.filter(isTradeClosed)).toHaveLength(0);
  });
});

describe('computeSummaryStats', () => {
  it('combines realized + uPnL and plus/minus across open and closed', () => {
    const trades = [
      makeTrade({
        id: 'c-win',
        walletAddress: HL_A,
        venue: HYPERLIQUID_VENUE,
        exitPrice: 120,
        exitDate: '2026-02-01',
        closeFillPnl: 20,
      }),
      makeTrade({
        id: 'c-loss',
        walletAddress: HL_A,
        venue: HYPERLIQUID_VENUE,
        exitPrice: 90,
        exitDate: '2026-02-01',
        closeFillPnl: -8,
      }),
      makeTrade({
        id: 'o-win',
        walletAddress: HL_A,
        venue: HYPERLIQUID_VENUE,
        exchangeUnrealizedPnl: 5,
      }),
      makeTrade({
        id: 'o-loss',
        walletAddress: HL_A,
        venue: HYPERLIQUID_VENUE,
        exchangeUnrealizedPnl: -3,
      }),
      makeTrade({
        id: 'other-wallet',
        walletAddress: HL_B,
        venue: HYPERLIQUID_VENUE,
        exitPrice: 150,
        exitDate: '2026-02-01',
        closeFillPnl: 100,
      }),
    ];
    const scoped = applyTradeTableSelectionFilters(trades, {
      walletFilter: HL_A,
      instrumentFilter: 'all',
      marketFilter: '',
      assetFilter: '',
      venueFilter: '',
    });
    const summary = computeSummaryStats(scoped);
    expect(summary.closed.totalPnl).toBe(12);
    expect(summary.open.totalUnrealizedPnl).toBe(2);
    expect(summary.totalPnl).toBe(14);
    expect(summary.totalNetPnl).toBe(14);
    expect(summary.totalFees).toBe(0);
    expect(summary.totalFunding).toBe(0);
    expect(summary.totalCount).toBe(4);
    expect(summary.plusCount).toBe(2);
    expect(summary.plusSum).toBe(25);
    expect(summary.minusCount).toBe(2);
    expect(summary.minusSum).toBe(-11);
    expect(summary.closed.winrate).toBe(50);
    expect(summary.closed.profitFactor).toBe(2.5);
  });

  it('nets fees and funding into totalNetPnl (Gross − fees + funding)', () => {
    const trades = [
      makeTrade({
        id: 'c1',
        venue: HYPERLIQUID_VENUE,
        exitPrice: 1,
        exitDate: '2026-02-01',
        closeFillPnl: 100,
        fees: 5,
        fee: 5,
        funding: -10,
      }),
      makeTrade({
        id: 'o1',
        venue: HYPERLIQUID_VENUE,
        exchangeUnrealizedPnl: 20,
        fees: 2,
        fee: 2,
        funding: 3,
      }),
    ];
    const summary = computeSummaryStats(trades);
    expect(summary.totalPnl).toBe(120);
    expect(summary.totalFees).toBe(7);
    expect(summary.totalFunding).toBe(-7);
    expect(summary.totalNetPnl).toBe(106);
    expect(summary.closed.totalNetPnl).toBe(85);
    expect(summary.open.totalNetPnl).toBe(21);
  });

  it('keeps closed-only winrate/profit factor when only open trades exist', () => {
    const openOnly = [
      makeTrade({ id: 'o1', venue: HYPERLIQUID_VENUE, exchangeUnrealizedPnl: 7 }),
      makeTrade({ id: 'o2', venue: HYPERLIQUID_VENUE, exchangeUnrealizedPnl: -2 }),
    ];
    const summary = computeSummaryStats(openOnly);
    expect(summary.totalPnl).toBe(5);
    expect(summary.totalCount).toBe(2);
    expect(summary.plusCount).toBe(1);
    expect(summary.minusCount).toBe(1);
    expect(summary.closed.count).toBe(0);
    expect(summary.closed.winrate).toBe(0);
    expect(summary.closed.profitFactor).toBeNull();
  });

  it('scope perps excludes spot from totals (spot funding stays 0)', () => {
    const trades = [
      makeTrade({
        id: 'perp',
        venue: HYPERLIQUID_VENUE,
        instrumentType: 'perp',
        exitPrice: 1,
        exitDate: '2026-02-01',
        closeFillPnl: 100,
        fees: 5,
        fee: 5,
        funding: -10,
      }),
      makeTrade({
        id: 'spot',
        venue: HYPERLIQUID_VENUE,
        instrumentType: 'spot',
        market: 'crypto',
        exitPrice: 1,
        exitDate: '2026-02-01',
        closeFillPnl: 40,
        fees: 3,
        fee: 3,
        funding: 99,
      }),
    ];
    expect(filterTradesForSummaryScope(trades, 'perps').map((t) => t.id)).toEqual(['perp']);
    const all = computeSummaryStats(trades, undefined, undefined, 'perps_spot');
    const perps = computeSummaryStats(trades, undefined, undefined, 'perps');
    expect(all.totalCount).toBe(2);
    expect(all.totalNetPnl).toBe(100 - 5 - 10 + (40 - 3));
    expect(perps.totalCount).toBe(1);
    expect(perps.totalNetPnl).toBe(85);
    expect(perps.totalFunding).toBe(-10);
  });

  it('period filter scopes trades and clips fees/funding', () => {
    // Anchor to wall clock so open-trade funding proration (entry→now) stays fully in-range.
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    const range = { fromMs: now - 30 * day, toMs: now };
    const iso = (ms: number) => new Date(ms).toISOString();
    const ymd = (ms: number) => iso(ms).slice(0, 10);
    const closedInExit = now - 5 * day;
    const closedInEntry = now - 20 * day;
    const closedOutExit = now - 60 * day;
    const closedOutEntry = now - 90 * day;
    const openEntry = now - 3 * day;
    const trades = [
      makeTrade({
        id: 'closed-in',
        venue: HYPERLIQUID_VENUE,
        instrumentType: 'perp',
        exitDate: ymd(closedInExit),
        exitAt: iso(closedInExit),
        exitPrice: 1,
        closeFillPnl: 50,
        fees: 5,
        feesOpen: 2,
        feesClose: 3,
        funding: -4,
        entryAt: iso(closedInEntry),
        entryDate: ymd(closedInEntry),
      }),
      makeTrade({
        id: 'closed-out',
        venue: HYPERLIQUID_VENUE,
        instrumentType: 'perp',
        exitDate: ymd(closedOutExit),
        exitAt: iso(closedOutExit),
        exitPrice: 1,
        closeFillPnl: 200,
        fees: 9,
        feesOpen: 4,
        feesClose: 5,
        funding: -8,
        entryAt: iso(closedOutEntry),
        entryDate: ymd(closedOutEntry),
      }),
      makeTrade({
        id: 'open-in',
        venue: HYPERLIQUID_VENUE,
        instrumentType: 'perp',
        entryDate: ymd(openEntry),
        entryAt: iso(openEntry),
        exchangeUnrealizedPnl: 10,
        fees: 1,
        feesOpen: 1,
        funding: 2,
      }),
    ];
    const summary = computeSummaryStats(trades, undefined, undefined, 'perps', range);
    expect(summary.totalCount).toBe(2);
    expect(summary.closed.count).toBe(1);
    expect(summary.open.count).toBe(1);
    expect(summary.totalFees).toBe(6); // closed 2+3 + open 1
    expect(summary.totalFunding).toBeCloseTo(-4 + 2, 6);
    expect(summary.totalNetPnl).toBeCloseTo(50 - 5 + -4 + (10 - 1 + 2), 6);
  });
});

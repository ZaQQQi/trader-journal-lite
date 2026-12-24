import { describe, expect, it } from 'vitest';
import {
  buildGoldDashboardModel,
  lookupMarkPrice,
} from '@/goldDashboard/goldDashboardModel';
import { migrateTrade, type Trade } from '@/types';

function trade(partial: Partial<Trade> & { id: string }): Trade {
  return migrateTrade({
    market: 'crypto',
    instrumentType: 'perp',
    asset: 'BTC',
    venue: 'Hyperliquid',
    dex: 'Hyperliquid',
    side: 'long',
    entryDate: '2026-11-01',
    entryPrice: 100,
    size: 1,
    quoteUnit: 'usd',
    margin: 50,
    ...partial,
  });
}

describe('lookupMarkPrice', () => {
  it('resolves WTIOIL via HL CL/xyz keys', () => {
    const prices = new Map<string, number>([['WTIOIL', 71.5]]);
    expect(lookupMarkPrice(prices, 'WTIOIL')).toBe(71.5);
    expect(lookupMarkPrice(prices, 'xyz:CL')).toBe(71.5);
    expect(lookupMarkPrice(new Map([['CL', 70]]), 'WTIOIL')).toBe(70);
    expect(lookupMarkPrice(new Map([['hyperliquid:WTIOIL', 72]]), 'WTIOIL')).toBe(72);
  });
});

describe('buildGoldDashboardModel', () => {
  it('aggregates closed PnL by day and asset', () => {
    const trades = [
      trade({
        id: '1',
        asset: 'BTC',
        exitDate: '2026-11-02',
        exitPrice: 110,
        closeFillPnl: 100,
        realizedPnl: 100,
      }),
      trade({
        id: '2',
        asset: 'ETH',
        entryDate: '2026-11-03',
        exitDate: '2026-11-03',
        entryPrice: 50,
        exitPrice: 40,
        closeFillPnl: -40,
        realizedPnl: -40,
      }),
      trade({
        id: '3',
        asset: 'BTC',
        entryDate: '2026-11-04',
        entryPrice: 100,
        size: 0.5,
        // open
      }),
    ];

    const prices = new Map<string, number>([['BTC', 105]]);
    const model = buildGoldDashboardModel({
      trades,
      prices,
      scope: 'perps_spot',
      periodRange: { fromMs: null, toMs: null },
      periodSelection: { preset: 'all' },
      nowMs: Date.parse('2026-11-10T12:00:00.000Z'),
    });

    expect(model.tradeCount).toBe(2);
    expect(model.wins).toBe(1);
    expect(model.losses).toBe(1);
    expect(model.byAsset.some((b) => b.label === 'BTC')).toBe(true);
    expect(model.dailyPnl.length).toBeGreaterThan(0);
    expect(model.cumulative.length).toBe(2);
    expect(model.recent.length).toBeGreaterThan(0);
    expect(model.recent[0]?.side).toBeTruthy();
    expect(model.recent[0]?.sizeLabel).toBeTruthy();
    expect(model.recent[0]?.atLabel).toBeTruthy();
    expect(model.tradesRing.mode).toBe('all');
    expect(model.tradesRing.openCount).toBe(1);
    expect(model.tradesRing.closedCount).toBe(2);
    expect(model.weekdayLabels).toHaveLength(7);
    expect(model.gaugeWinrate).toBeGreaterThanOrEqual(0);
    expect(model.gaugeWinrate).toBeLessThanOrEqual(100);
    expect(model.watchlist[0]?.asset).toBe('BTC');
    expect(model.watchlist[0]?.kind).toBe('open');
    expect(model.watchlist[0]?.price).toBe(105);
    expect(model.openPositions).toHaveLength(1);
    expect(model.bestDay).not.toBeNull();
    expect(model.worstDay).not.toBeNull();
  });

  it('builds open-mode trades ring from uPnL stats', () => {
    const trades = [
      trade({
        id: 'o1',
        asset: 'BTC',
        entryDate: '2026-11-04',
        entryPrice: 100,
        size: 1,
      }),
      trade({
        id: 'c1',
        asset: 'ETH',
        exitDate: '2026-11-02',
        exitPrice: 40,
        entryPrice: 50,
        closeFillPnl: -10,
        realizedPnl: -10,
      }),
    ];
    const model = buildGoldDashboardModel({
      trades,
      prices: new Map([['BTC', 110]]),
      scope: 'perps_spot',
      periodRange: { fromMs: null, toMs: null },
      periodSelection: { preset: 'all' },
      tradesMode: 'open',
      nowMs: Date.parse('2026-11-10T12:00:00.000Z'),
    });
    expect(model.tradesRing.mode).toBe('open');
    expect(model.tradesRing.openCount).toBe(1);
    expect(model.tradesRing.closedCount).toBe(1);
    expect(model.tradesRing.longCount + model.tradesRing.shortCount).toBe(1);
  });

  it('respects perps scope', () => {
    const trades = [
      trade({
        id: 'p1',
        instrumentType: 'perp',
        exitDate: '2026-11-02',
        exitPrice: 120,
        closeFillPnl: 20,
      }),
      trade({
        id: 's1',
        instrumentType: 'spot',
        exitDate: '2026-11-02',
        exitPrice: 120,
        closeFillPnl: 999,
      }),
    ];
    const model = buildGoldDashboardModel({
      trades,
      scope: 'perps',
      periodRange: { fromMs: null, toMs: null },
      periodSelection: { preset: 'all' },
    });
    expect(model.tradeCount).toBe(1);
  });

  it('uses watchlist override order', () => {
    const trades = [
      trade({ id: '1', asset: 'BTC', exitDate: '2026-11-02', exitPrice: 110, closeFillPnl: 10 }),
      trade({ id: '2', asset: 'ETH', exitDate: '2026-11-02', exitPrice: 40, closeFillPnl: -5 }),
    ];
    const model = buildGoldDashboardModel({
      trades,
      scope: 'perps_spot',
      periodRange: { fromMs: null, toMs: null },
      periodSelection: { preset: 'all' },
      watchlistOverride: ['ETH', 'BTC'],
    });
    expect(model.watchlist.map((w) => w.asset)).toEqual(['ETH', 'BTC']);
  });
});

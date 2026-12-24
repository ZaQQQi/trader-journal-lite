import { describe, expect, it } from 'vitest';
import {
  filterTradesForAnalytics,
  listAssetOptions,
  listVenueOptions,
  rangeStartMs,
} from '@/analytics/filterTrades';
import { makeTrade } from '@/analytics/testFixtures';

describe('filterTradesForAnalytics', () => {
  const now = Date.parse('2026-06-15T12:00:00Z');

  const trades = [
    makeTrade({
      id: 'old',
      asset: 'BTC',
      venue: 'Binance',
      exitDate: '2026-01-01',
      exitPrice: 1,
    }),
    makeTrade({
      id: 'new',
      asset: 'ETH',
      venue: 'Hyperliquid',
      dex: 'Hyperliquid',
      exitDate: '2026-06-10',
      exitPrice: 1,
    }),
    makeTrade({
      id: 'open',
      asset: 'SOL',
      venue: 'Bybit',
      entryDate: '2026-06-14',
    }),
  ];

  it('range all keeps everything matching venue/asset', () => {
    expect(
      filterTradesForAnalytics(trades, { range: 'all', venue: 'all', asset: 'all' }, now),
    ).toHaveLength(3);
  });

  it('filters by period using exit/entry', () => {
    const filtered = filterTradesForAnalytics(
      trades,
      { range: '30d', venue: 'all', asset: 'all' },
      now,
    );
    const ids = filtered.map((t) => t.id).sort();
    expect(ids).toEqual(['new', 'open']);
  });

  it('filters by venue and asset', () => {
    const byVenue = filterTradesForAnalytics(
      trades,
      { range: 'all', venue: 'hyperliquid', asset: 'all' },
      now,
    );
    expect(byVenue.map((t) => t.id)).toEqual(['new']);
    const byAsset = filterTradesForAnalytics(
      trades,
      { range: 'all', venue: 'all', asset: 'BTC' },
      now,
    );
    expect(byAsset.map((t) => t.id)).toEqual(['old']);
  });

  it('ytd start is Jan 1 local', () => {
    const start = rangeStartMs('ytd', now);
    expect(start).not.toBeNull();
    const d = new Date(start!);
    expect(d.getMonth()).toBe(0);
    expect(d.getDate()).toBe(1);
  });

  it('lists venue/asset options', () => {
    expect(listVenueOptions(trades)).toEqual(
      expect.arrayContaining(['Binance', 'Bybit', 'Hyperliquid']),
    );
    expect(listAssetOptions(trades)).toEqual(['BTC', 'ETH', 'SOL']);
  });
});

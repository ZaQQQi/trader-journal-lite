import { describe, expect, it } from 'vitest';
import { formatVenueDisplay } from '@/exchangePrices';
import { listVenueFilterOptions } from '@/analytics/filterTrades';
import { makeTrade } from '@/analytics/testFixtures';

describe('analytics venue labels', () => {
  it('collapses duplicate venue parts', () => {
    expect(formatVenueDisplay('Hyperliquid · Hyperliquid')).toBe('Hyperliquid');
    expect(formatVenueDisplay('Aster · Aster')).toBe('Aster');
    expect(formatVenueDisplay('Binance · CEX')).toBe('Binance · CEX');
  });

  it('dedupes venue filter options by display label', () => {
    const trades = [
      makeTrade({ id: 'a', venue: 'Hyperliquid · Hyperliquid', exitDate: '2026-01-01', exitPrice: 1 }),
      makeTrade({ id: 'b', venue: 'Hyperliquid', dex: 'Hyperliquid', exitDate: '2026-01-02', exitPrice: 1 }),
      makeTrade({ id: 'c', venue: 'Binance · CEX', exitDate: '2026-01-03', exitPrice: 1 }),
    ];
    const opts = listVenueFilterOptions(trades);
    const labels = opts.map((o) => o.label);
    expect(labels.filter((l) => l === 'Hyperliquid')).toHaveLength(1);
    expect(labels).toContain('Binance · CEX');
  });
});
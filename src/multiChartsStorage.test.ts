import { beforeEach, describe, expect, it } from 'vitest';
import {
  flushMultiCharts,
  loadMultiChartsLocal,
  MULTI_CHARTS_KEY,
  resetMultiChartsCache,
  saveMultiCharts,
  updateMultiChartSymbol,
} from '@/multiChartsStorage';

describe('multi chart persistence', () => {
  beforeEach(() => {
    localStorage.clear();
    resetMultiChartsCache();
  });

  it('does not let an older window overwrite a newer layout on exit', () => {
    updateMultiChartSymbol(0, 'BYBIT:BTCUSDT.P');
    const stale = loadMultiChartsLocal();
    resetMultiChartsCache();

    const newer = {
      ...stale,
      symbols: ['BYBIT:SKHYNIXUSDT.P', ...stale.symbols.slice(1)],
      updatedAt: (stale.updatedAt ?? 0) + 5_000,
    };
    localStorage.setItem(MULTI_CHARTS_KEY, JSON.stringify(newer));

    flushMultiCharts(stale);
    const kept = loadMultiChartsLocal();
    expect(kept.symbols[0]).toBe('BYBIT:SKHYNIXUSDT.P');
    expect(kept.updatedAt).toBe(newer.updatedAt);
  });

  it('keeps an unsaved newer edit ahead of the previous disk copy', () => {
    saveMultiCharts({
      chartCount: 4,
      symbols: Array.from({ length: 10 }, () => 'BYBIT:BTCUSDT.P'),
      interval: '60',
      intervals: Array.from({ length: 10 }, () => '60'),
      updatedAt: 10,
    });
    resetMultiChartsCache();
    const edited = updateMultiChartSymbol(1, 'BYBIT:ETHUSDT.P');
    expect(edited.symbols[1]).toBe('BYBIT:ETHUSDT.P');
    expect(loadMultiChartsLocal().symbols[1]).toBe('BYBIT:ETHUSDT.P');
  });
});

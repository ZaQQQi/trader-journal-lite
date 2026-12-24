import { describe, expect, it } from 'vitest';
import { toTradingViewSymbol } from '@/chartTvSymbol';
import { filterChartCatalog, stockPerpEntriesFromInstruments } from '@/chartPickerCatalog';

describe('toTradingViewSymbol', () => {
  it('maps PENDLE to Bybit perp', () => {
    expect(toTradingViewSymbol('PENDLE')).toBe('BYBIT:PENDLEUSDT.P');
  });

  it('keeps known US equities on stock exchanges', () => {
    expect(toTradingViewSymbol('AAPL')).toBe('NASDAQ:AAPL');
    expect(toTradingViewSymbol('JPM')).toBe('NYSE:JPM');
  });
});

describe('filterChartCatalog', () => {
  it('offers PENDLE Bybit perp from fallback catalog', () => {
    const rows = filterChartCatalog([], 'PENDLE', 'crypto');
    expect(rows[0]?.tvSymbol).toBe('BYBIT:PENDLEUSDT.P');
    expect(rows[0]?.kind).toBe('crypto');
  });

  it('builds Bybit stock perps and skips other contract types', () => {
    const rows = stockPerpEntriesFromInstruments([
      {
        symbol: 'SKHYNIXUSDT',
        status: 'Trading',
        quoteCoin: 'USDT',
        contractType: 'LinearPerpetual',
        symbolType: 'stock',
        fullName: 'SK hynix Inc.',
        underlyingTicker: '000660',
      },
      {
        symbol: 'BTCUSDT',
        status: 'Trading',
        quoteCoin: 'USDT',
        contractType: 'LinearPerpetual',
        symbolType: '',
        fullName: 'Bitcoin',
      },
      {
        symbol: 'AAPLUSDT',
        status: 'Closed',
        quoteCoin: 'USDT',
        contractType: 'LinearPerpetual',
        symbolType: 'stock',
        fullName: 'Apple',
      },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.kind).toBe('stock');
    expect(rows[0]?.tvSymbol).toBe('BYBIT:SKHYNIXUSDT.P');
    expect(rows[0]?.name).toContain('SK hynix');
    expect(rows[0]?.searchText).toContain('000660');
  });

  it('offers SK hynix Bybit perp from the catalog and from a raw search', () => {
    const fromList = filterChartCatalog([], 'skhynix', 'crypto');
    expect(fromList.some((row) => row.tvSymbol === 'BYBIT:SKHYNIXUSDT.P')).toBe(true);
    const fromPerp = filterChartCatalog([], 'skhynixusdt.p', 'all');
    expect(fromPerp[0]?.tvSymbol).toBe('BYBIT:SKHYNIXUSDT.P');
  });
});

import { describe, expect, it } from 'vitest';
import {
  aggregateCandles,
  bybitLinearSymbol,
  bybitSymbolFromTicker,
  foldFourHourIntoEight,
  parseBybitKlinePush,
  type BybitCandle,
} from '@/bybitKline';
import { yahooChartSymbol } from '@/yahooKline';

function candle(time: number, open: number, high: number, low: number, close: number, volume = 1): BybitCandle {
  return { time, open, high, low, close, volume };
}

describe('bybit extended intervals', () => {
  it('reads Bybit perp tickers and skips spot charts', () => {
    expect(bybitLinearSymbol('BYBIT:PONSUSDT.P')).toBe('PONSUSDT');
    expect(bybitLinearSymbol('NASDAQ:NVDA')).toBeNull();
  });

  it('maps oil and listed stocks onto Bybit perps when the contract exists', () => {
    const universe = new Set(['SPCXUSDT', 'NVDAUSDT']);
    expect(bybitSymbolFromTicker('TVC:USOIL', universe)).toBe('CLUSDT');
    expect(bybitSymbolFromTicker('TVC:UKOIL', universe)).toBe('BZUSDT');
    expect(bybitSymbolFromTicker('NASDAQ:SPCX', universe)).toBe('SPCXUSDT');
    expect(bybitSymbolFromTicker('AMEX:COPX', universe)).toBeNull();
    expect(bybitSymbolFromTicker('BYBIT:PONSUSDT.P', universe)).toBe('PONSUSDT');
  });

  it('sends ETFs without a Bybit perp to Yahoo', () => {
    expect(yahooChartSymbol('AMEX:COPX')).toBe('COPX');
    expect(yahooChartSymbol('NASDAQ:SPCX')).toBe('SPCX');
    expect(yahooChartSymbol('BYBIT:BTCUSDT.P')).toBeNull();
    expect(yahooChartSymbol('OANDA:XCUUSD')).toBe('HG=F');
  });

  it('builds 8h candles from 4h bars', () => {
    const hour = 60 * 60 * 1000;
    const start = Date.UTC(2026, 8, 1);
    const fourHour = [
      candle(start, 1, 2, 0.5, 1.5, 10),
      candle(start + 4 * hour, 1.5, 3, 1, 2.5, 4),
      candle(start + 8 * hour, 2.5, 2.6, 2, 2.2, 7),
    ];
    const eight = aggregateCandles(fourHour, 8 * hour);
    expect(eight).toHaveLength(2);
    expect(eight[0]).toMatchObject({ time: start, open: 1, high: 3, low: 0.5, close: 2.5, volume: 14 });
    expect(eight[1]).toMatchObject({ time: start + 8 * hour, open: 2.5, close: 2.2, volume: 7 });
  });

  it('updates the open 8h candle from a live 4h bar', () => {
    const start = Date.UTC(2026, 8, 1);
    const fours = new Map<number, BybitCandle>();
    foldFourHourIntoEight(fours, candle(start, 1, 2, 0.5, 1.5, 10));
    const next = foldFourHourIntoEight(fours, candle(start, 1, 4, 0.4, 3, 12));
    expect(next).toMatchObject({ time: start, open: 1, high: 4, low: 0.4, close: 3, volume: 12 });
  });

  it('reads a Bybit kline websocket payload', () => {
    const bar = parseBybitKlinePush(
      JSON.stringify({
        topic: 'kline.720.PONSUSDT',
        data: [{ start: 1_700_000_000_000, open: '1', high: '2', low: '0.5', close: '1.5', volume: '9' }],
      }),
    );
    expect(bar).toMatchObject({ time: 1_700_000_000_000, close: 1.5, volume: 9 });
    expect(parseBybitKlinePush('{"op":"pong"}')).toBeNull();
  });
});

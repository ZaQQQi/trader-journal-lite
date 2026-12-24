import { describe, expect, it } from 'vitest';
import { candlesFromYahooChart, isYahooChartSymbol } from './extendedCandles.ts';

describe('yahoo hourly candles', () => {
  it('keeps complete bars and converts timestamps to milliseconds', () => {
    const candles = candlesFromYahooChart({
      chart: {
        result: [
          {
            timestamp: [1_700_000_000, 1_700_003_600],
            indicators: {
              quote: [
                {
                  open: [10, null],
                  high: [12, 9],
                  low: [9, 8],
                  close: [11, 8.5],
                  volume: [100, 40],
                },
              ],
            },
          },
        ],
      },
    });
    expect(candles).toEqual([
      { time: 1_700_000_000_000, open: 10, high: 12, low: 9, close: 11, volume: 100 },
    ]);
  });

  it('rejects symbols that are not a yahoo ticker', () => {
    expect(isYahooChartSymbol('COPX')).toBe(true);
    expect(isYahooChartSymbol('CL=F')).toBe(true);
    expect(isYahooChartSymbol('HG=F')).toBe(true);
    expect(isYahooChartSymbol('../etc/passwd')).toBe(false);
    expect(isYahooChartSymbol('BTC/USDT')).toBe(false);
  });
});

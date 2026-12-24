import { describe, expect, it } from 'vitest';
import { binancePerpForTv, parseBinanceKlinePush } from '@/binanceKline';

describe('binance copper klines', () => {
  it('maps copper charts to the Binance perp and leaves the copper ETF alone', () => {
    expect(binancePerpForTv('OANDA:XCUUSD')).toBe('COPPERUSDT');
    expect(binancePerpForTv('TVC:COPPER')).toBe('COPPERUSDT');
    expect(binancePerpForTv('AMEX:COPX')).toBeNull();
    expect(binancePerpForTv('BYBIT:BTCUSDT.P')).toBeNull();
  });

  it('reads a Binance kline push', () => {
    const bar = parseBinanceKlinePush(
      JSON.stringify({ k: { t: 1_700_000_000_000, o: '5', h: '6', l: '4', c: '5.5', v: '10' } }),
    );
    expect(bar).toMatchObject({ time: 1_700_000_000_000, close: 5.5, volume: 10 });
    expect(parseBinanceKlinePush('{"e":"markPriceUpdate"}')).toBeNull();
  });
});

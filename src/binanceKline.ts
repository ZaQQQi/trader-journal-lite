import type { BybitCandle } from '@/bybitKline';

const COPPER_TV = new Set(['OANDA:XCUUSD', 'TVC:COPPER', 'COMEX:HG1!', 'COPPER']);

/** Copper charts use the Binance copper perp. Bybit does not list one. */
export function binancePerpForTv(tvSymbol: string): string | null {
  const raw = tvSymbol.trim().toUpperCase();
  return COPPER_TV.has(raw) ? 'COPPERUSDT' : null;
}

export function binanceKlineInterval(interval: '480' | '720'): '8h' | '12h' {
  return interval === '480' ? '8h' : '12h';
}

export function binanceKlineStream(symbol: string, interval: '8h' | '12h'): string {
  return `wss://fstream.binance.com/ws/${symbol.toLowerCase()}@kline_${interval}`;
}

type KlineRow = [number, string, string, string, string, string, ...unknown[]];

function candleFromParts(time: number, open: string, high: string, low: string, close: string, volume: string): BybitCandle | null {
  const bar = {
    time,
    open: Number(open),
    high: Number(high),
    low: Number(low),
    close: Number(close),
    volume: Number(volume),
  };
  if (![bar.time, bar.open, bar.high, bar.low, bar.close, bar.volume].every(Number.isFinite)) return null;
  return bar;
}

export async function fetchBinanceKlines(symbol: string, interval: '8h' | '12h', limit = 500): Promise<BybitCandle[]> {
  const url = new URL('https://fapi.binance.com/fapi/v1/klines');
  url.searchParams.set('symbol', symbol);
  url.searchParams.set('interval', interval);
  url.searchParams.set('limit', String(limit));
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Binance HTTP ${res.status}`);
  const rows = (await res.json()) as KlineRow[];
  if (!Array.isArray(rows)) throw new Error('Binance kline error');
  return rows
    .map((row) => candleFromParts(Number(row[0]), row[1], row[2], row[3], row[4], row[5]))
    .filter((row): row is BybitCandle => row != null);
}

export function parseBinanceKlinePush(raw: string): BybitCandle | null {
  let parsed: { k?: { t?: number; o?: string; h?: string; l?: string; c?: string; v?: string } };
  try {
    parsed = JSON.parse(raw) as { k?: { t?: number; o?: string; h?: string; l?: string; c?: string; v?: string } };
  } catch {
    return null;
  }
  const kline = parsed.k;
  if (!kline || kline.t == null || kline.o == null || kline.h == null || kline.l == null || kline.c == null || kline.v == null) {
    return null;
  }
  return candleFromParts(kline.t, kline.o, kline.h, kline.l, kline.c, kline.v);
}

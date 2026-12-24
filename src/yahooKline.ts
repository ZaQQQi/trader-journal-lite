import type { BybitCandle } from '@/bybitKline';

const YAHOO_ALIAS: Record<string, string> = {
  'TVC:USOIL': 'CL=F',
  'TVC:UKOIL': 'BZ=F',
  'TVC:GOLD': 'GC=F',
  'TVC:SILVER': 'SI=F',
  'TVC:NATURALGAS': 'NG=F',
  'TVC:PLATINUM': 'PL=F',
  'TVC:COPPER': 'HG=F',
  'OANDA:XCUUSD': 'HG=F',
  'COMEX:HG1!': 'HG=F',
  'TVC:DJI': '^DJI',
  'SP:SPX': '^GSPC',
  'NASDAQ:NDX': '^NDX',
  'TVC:RUT': '^RUT',
  'CBOE:VIX': '^VIX',
};

/** TradingView symbol → Yahoo chart ticker. Null when we have no hourly source. */
export function yahooChartSymbol(tvSymbol: string): string | null {
  const raw = tvSymbol.trim().toUpperCase();
  if (!raw || raw.startsWith('BYBIT:')) return null;
  if (YAHOO_ALIAS[raw]) return YAHOO_ALIAS[raw];
  const listed = raw.match(/^(?:NASDAQ|NYSE|AMEX|NYSEARCA|BATS):([A-Z0-9.-]+)$/);
  if (listed) return listed[1];
  return null;
}

export async function fetchYahooHourly(symbol: string): Promise<BybitCandle[]> {
  const url = `/api/extended-candles?symbol=${encodeURIComponent(symbol)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Candles HTTP ${res.status}`);
  const data = (await res.json()) as { candles?: BybitCandle[] };
  const candles = (data.candles ?? []).filter(
    (row) =>
      row != null &&
      [row.time, row.open, row.high, row.low, row.close, row.volume].every((value) => Number.isFinite(value)),
  );
  candles.sort((a, b) => a.time - b.time);
  return candles;
}

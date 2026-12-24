export type HourlyCandle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

const YAHOO_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  Accept: 'application/json',
};

type YahooChartPayload = {
  chart?: {
    error?: { description?: string };
    result?: Array<{
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
          close?: Array<number | null>;
          volume?: Array<number | null>;
        }>;
      };
    }>;
  };
};

export function isYahooChartSymbol(symbol: string): boolean {
  return /^[A-Z0-9.^=-]{1,24}$/.test(symbol);
}

export function candlesFromYahooChart(data: YahooChartPayload): HourlyCandle[] {
  const result = data.chart?.result?.[0];
  const times = result?.timestamp ?? [];
  const quote = result?.indicators?.quote?.[0];
  if (!quote) return [];
  const candles: HourlyCandle[] = [];
  for (let i = 0; i < times.length; i += 1) {
    const open = quote.open?.[i];
    const high = quote.high?.[i];
    const low = quote.low?.[i];
    const close = quote.close?.[i];
    const time = times[i];
    if (open == null || high == null || low == null || close == null || time == null) continue;
    if (![open, high, low, close, time].every(Number.isFinite)) continue;
    const volume = quote.volume?.[i];
    candles.push({
      time: time * 1000,
      open,
      high,
      low,
      close,
      volume: volume != null && Number.isFinite(volume) ? volume : 0,
    });
  }
  candles.sort((a, b) => a.time - b.time);
  return candles;
}

export async function fetchYahooHourlyCandles(symbol: string): Promise<HourlyCandle[]> {
  if (!isYahooChartSymbol(symbol)) throw new Error('Неизвестный символ');
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1h&range=1y`;
  const res = await fetch(url, { headers: YAHOO_HEADERS });
  if (!res.ok) throw new Error(`Yahoo HTTP ${res.status}`);
  const data = (await res.json()) as YahooChartPayload;
  if (data.chart?.error?.description) throw new Error(data.chart.error.description);
  const candles = candlesFromYahooChart(data);
  if (candles.length === 0) throw new Error('Yahoo не вернул свечи');
  return candles;
}

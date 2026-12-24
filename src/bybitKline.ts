export type BybitCandle = {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

const BYBIT_KLINE = 'https://api.bybit.com/v5/market/kline';

/** BYBIT:PONSUSDT.P → PONSUSDT. Spot and non-Bybit symbols return null. */
export function bybitLinearSymbol(tvSymbol: string): string | null {
  const match = tvSymbol.trim().toUpperCase().match(/^BYBIT:([A-Z0-9]+)USDT(?:\.P)?$/);
  return match ? `${match[1]}USDT` : null;
}

/** TV symbols that are the same market as a Bybit linear perp, under another ticker. */
const TV_BYBIT_ALIAS: Record<string, string> = {
  'TVC:USOIL': 'CLUSDT',
  'TVC:UKOIL': 'BZUSDT',
  'TVC:GOLD': 'XAUUSDT',
  'TVC:SILVER': 'XAGUSDT',
};

const STOCK_EXCHANGES = /^(?:NASDAQ|NYSE|AMEX|NYSEARCA|BATS):([A-Z0-9]+)$/;

/** Map a saved chart symbol onto a Bybit USDT perp when that contract exists. */
export function bybitSymbolFromTicker(tvSymbol: string, universe: ReadonlySet<string>): string | null {
  const direct = bybitLinearSymbol(tvSymbol);
  if (direct) return direct;
  const raw = tvSymbol.trim().toUpperCase();
  const alias = TV_BYBIT_ALIAS[raw];
  if (alias) return alias;
  const ticker = raw.match(STOCK_EXCHANGES)?.[1];
  if (!ticker) return null;
  const symbol = `${ticker}USDT`;
  return universe.has(symbol) ? symbol : null;
}

let linearUniverse: Promise<Set<string>> | null = null;

export function loadBybitUsdtPerps(): Promise<Set<string>> {
  if (!linearUniverse) {
    linearUniverse = fetchBybitUsdtPerps().catch((error: unknown) => {
      linearUniverse = null;
      throw error;
    });
  }
  return linearUniverse;
}

async function fetchBybitUsdtPerps(): Promise<Set<string>> {
  const symbols = new Set<string>();
  let cursor = '';
  for (let page = 0; page < 5; page += 1) {
    const url = new URL('https://api.bybit.com/v5/market/instruments-info');
    url.searchParams.set('category', 'linear');
    url.searchParams.set('limit', '1000');
    if (cursor) url.searchParams.set('cursor', cursor);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Bybit HTTP ${res.status}`);
    const data = (await res.json()) as {
      retCode?: number;
      result?: { list?: Array<{ symbol?: string; status?: string; quoteCoin?: string }>; nextPageCursor?: string };
    };
    if (data.retCode !== 0) throw new Error('Bybit instruments error');
    for (const row of data.result?.list ?? []) {
      if (row.status === 'Trading' && row.quoteCoin === 'USDT' && row.symbol) symbols.add(row.symbol);
    }
    cursor = data.result?.nextPageCursor ?? '';
    if (!cursor) break;
  }
  return symbols;
}

export async function resolveBybitLinearSymbol(tvSymbol: string): Promise<string | null> {
  const raw = tvSymbol.trim().toUpperCase();
  const direct = bybitLinearSymbol(raw);
  if (direct) return direct;
  if (TV_BYBIT_ALIAS[raw]) return TV_BYBIT_ALIAS[raw];
  if (!STOCK_EXCHANGES.test(raw)) return null;
  try {
    return bybitSymbolFromTicker(raw, await loadBybitUsdtPerps());
  } catch {
    return null;
  }
}

export function isBybitExtendedInterval(interval: string): interval is '480' | '720' {
  return interval === '480' || interval === '720';
}

type KlineRow = [string, string, string, string, string, string, string];

function parseKlineRow(row: KlineRow): BybitCandle | null {
  const time = Number(row[0]);
  const open = Number(row[1]);
  const high = Number(row[2]);
  const low = Number(row[3]);
  const close = Number(row[4]);
  const volume = Number(row[5]);
  if (![time, open, high, low, close, volume].every(Number.isFinite)) return null;
  return { time, open, high, low, close, volume };
}

export async function fetchBybitKlines(symbol: string, interval: string, limit = 500): Promise<BybitCandle[]> {
  const url = new URL(BYBIT_KLINE);
  url.searchParams.set('category', 'linear');
  url.searchParams.set('symbol', symbol);
  url.searchParams.set('interval', interval);
  url.searchParams.set('limit', String(limit));
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Bybit HTTP ${res.status}`);
  const data = (await res.json()) as { retCode?: number; retMsg?: string; result?: { list?: KlineRow[] } };
  if (data.retCode !== 0) throw new Error(data.retMsg || 'Bybit kline error');
  const candles = (data.result?.list ?? [])
    .map(parseKlineRow)
    .filter((row): row is BybitCandle => row != null);
  candles.sort((a, b) => a.time - b.time);
  return candles;
}

/** Merge smaller candles into UTC buckets. Input may be unsorted. */
export function aggregateCandles(candles: BybitCandle[], bucketMs: number): BybitCandle[] {
  const buckets = new Map<number, BybitCandle>();
  const ordered = [...candles].sort((a, b) => a.time - b.time);
  for (const candle of ordered) {
    const key = Math.floor(candle.time / bucketMs) * bucketMs;
    const prev = buckets.get(key);
    if (!prev) {
      buckets.set(key, { ...candle, time: key });
      continue;
    }
    prev.high = Math.max(prev.high, candle.high);
    prev.low = Math.min(prev.low, candle.low);
    prev.close = candle.close;
    prev.volume += candle.volume;
  }
  return [...buckets.values()].sort((a, b) => a.time - b.time);
}

const EIGHT_HOURS_MS = 8 * 60 * 60 * 1000;

export const BYBIT_LINEAR_WS = 'wss://stream.bybit.com/v5/public/linear';

export function bybitKlineTopic(symbol: string, interval: '480' | '720'): string {
  return interval === '720' ? `kline.720.${symbol}` : `kline.240.${symbol}`;
}

export function parseBybitKlinePush(raw: string): BybitCandle | null {
  let parsed: { data?: Array<Record<string, unknown>> };
  try {
    parsed = JSON.parse(raw) as { data?: Array<Record<string, unknown>> };
  } catch {
    return null;
  }
  const row = parsed.data?.[0];
  if (!row) return null;
  const time = Number(row.start);
  const open = Number(row.open);
  const high = Number(row.high);
  const low = Number(row.low);
  const close = Number(row.close);
  const volume = Number(row.volume);
  if (![time, open, high, low, close, volume].every(Number.isFinite)) return null;
  return { time, open, high, low, close, volume };
}

/** Live 4ч bar updates the matching 8ч bucket. */
export function foldFourHourIntoEight(fours: Map<number, BybitCandle>, bar: BybitCandle): BybitCandle {
  fours.set(bar.time, bar);
  const bucket = Math.floor(bar.time / EIGHT_HOURS_MS) * EIGHT_HOURS_MS;
  const parts = [...fours.values()].filter(
    (candle) => Math.floor(candle.time / EIGHT_HOURS_MS) * EIGHT_HOURS_MS === bucket,
  );
  const merged = aggregateCandles(parts, EIGHT_HOURS_MS);
  return merged[0] ?? { ...bar, time: bucket };
}

/** 8ч Bybit не отдаёт — собираем из 4ч. 12ч есть как interval 720. */
export async function fetchExtendedBybitCandles(
  symbol: string,
  interval: '480' | '720',
): Promise<BybitCandle[]> {
  if (interval === '720') return fetchBybitKlines(symbol, '720', 500);
  const fourHour = await fetchBybitKlines(symbol, '240', 1000);
  return aggregateCandles(fourHour, EIGHT_HOURS_MS);
}

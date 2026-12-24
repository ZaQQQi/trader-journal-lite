import type { StockMarketRow } from '../src/marketTypes.ts';
import {
  ALL_QUOTE_SYMBOLS,
  chunkSymbols,
  instrumentKind,
  SYMBOL_LABELS,
  toDisplaySymbol,
  toYahooSymbol,
  TOP_EQUITY_SYMBOLS,
  TOP_ETF_SYMBOLS,
  TOP_INDEX_SYMBOLS,
} from './topStockSymbols.ts';

export type MarketQuotesBundle = {
  stocks: StockMarketRow[];
  etf: StockMarketRow[];
  indices: StockMarketRow[];
};

const FETCH_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  Accept: 'application/json',
};

const SPARK_HOSTS = [
  'https://query1.finance.yahoo.com',
  'https://query2.finance.yahoo.com',
] as const;

type SparkMeta = {
  symbol?: string;
  shortName?: string;
  longName?: string;
  regularMarketPrice?: number;
  chartPreviousClose?: number;
  regularMarketVolume?: number;
  fiftyTwoWeekHigh?: number;
  fiftyTwoWeekLow?: number;
};

type SparkResultItem = {
  symbol?: string;
  response?: Array<{ meta?: SparkMeta }>;
};

type ChartMeta = SparkMeta & {
  previousClose?: number;
  regularMarketPreviousClose?: number;
};

type ScreenerQuote = {
  symbol?: string;
  shortName?: string;
  longName?: string;
  marketCap?: number;
  trailingPE?: number;
  forwardPE?: number;
  sharesOutstanding?: number;
};

type SymbolMeta = {
  name?: string;
  marketCap?: number;
  peRatio?: number;
  sharesOutstanding?: number;
};

const SPARK_BATCH_SIZE = 15;
const FUNDAMENTALS_CONCURRENCY = 6;
const FUNDAMENTALS_BUDGET_MS = 8_000;
const CHART_FALLBACK_CONCURRENCY = 8;
const SCREENER_IDS = [
  'most_actives',
  'undervalued_large_caps',
  'growth_technology_stocks',
  'portfolio_anchors',
  'day_gainers',
  'day_losers',
  'high_dividend_yield',
  'most_shorted_stocks',
  'the_acquirers_multiple',
] as const;

let cache: { at: number; bundle: MarketQuotesBundle } | null = null;
const CACHE_MS = 2 * 60 * 1000;

function calcChangePct(price: number, previousClose: number): number | null {
  if (!Number.isFinite(price) || !Number.isFinite(previousClose) || previousClose <= 0) return null;
  return ((price - previousClose) / previousClose) * 100;
}

function displayName(yahooSymbol: string, shortName?: string, longName?: string): string {
  const display = toDisplaySymbol(yahooSymbol);
  if (SYMBOL_LABELS[display]) return SYMBOL_LABELS[display];
  return longName ?? shortName ?? display;
}

function rowFromMeta(yahooSymbol: string, meta: ChartMeta): StockMarketRow | null {
  const price = meta.regularMarketPrice;
  if (price == null || !Number.isFinite(price) || price <= 0) return null;

  const previousClose =
    meta.chartPreviousClose ?? meta.regularMarketPreviousClose ?? meta.previousClose ?? 0;
  const display = toDisplaySymbol(yahooSymbol);
  const kind = instrumentKind(yahooSymbol);

  return {
    symbol: display,
    name: displayName(yahooSymbol, meta.shortName, meta.longName),
    price,
    changePct: calcChangePct(price, previousClose),
    marketCap: null,
    volume: meta.regularMarketVolume ?? null,
    peRatio: null,
    fiftyTwoWeekHigh: meta.fiftyTwoWeekHigh ?? null,
    fiftyTwoWeekLow: meta.fiftyTwoWeekLow ?? null,
    kind,
  };
}

function parseSparkItem(item: SparkResultItem): StockMarketRow | null {
  const meta = item.response?.[0]?.meta;
  const yahooSymbol = (meta?.symbol ?? item.symbol)?.trim();
  if (!yahooSymbol || !meta) return null;
  return rowFromMeta(yahooSymbol, meta);
}

async function fetchSparkBatchFromHost(
  host: string,
  symbols: readonly string[],
): Promise<SparkResultItem[]> {
  const joined = symbols.join(',');
  const url = `${host}/v7/finance/spark?symbols=${encodeURIComponent(joined)}&range=1d&interval=1d`;
  const res = await fetch(url, { headers: FETCH_HEADERS });
  if (!res.ok) {
    throw new Error(`Yahoo Finance HTTP ${res.status}`);
  }

  const data = (await res.json()) as {
    spark?: { result?: SparkResultItem[]; error?: { description?: string } };
  };
  if (data.spark?.error) {
    throw new Error(data.spark.error.description ?? 'Yahoo Finance error');
  }

  return data.spark?.result ?? [];
}

async function fetchSparkBatch(symbols: readonly string[]): Promise<SparkResultItem[]> {
  let lastError: Error | null = null;
  for (const host of SPARK_HOSTS) {
    try {
      return await fetchSparkBatchFromHost(host, symbols);
    } catch (error) {
      lastError = error instanceof Error ? error : new Error('Yahoo Finance error');
    }
  }
  throw lastError ?? new Error('Yahoo Finance error');
}

export async function fetchYahooChartPrice(yahooSymbol: string): Promise<number | null> {
  const row = await fetchChartQuote(yahooSymbol);
  if (!row || !Number.isFinite(row.price)) return null;
  return row.price;
}

async function fetchChartQuote(yahooSymbol: string): Promise<StockMarketRow | null> {
  for (const host of SPARK_HOSTS) {
    const url = `${host}/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?interval=1d&range=1d`;
    try {
      const res = await fetch(url, { headers: FETCH_HEADERS });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        chart?: { result?: Array<{ meta?: ChartMeta }>; error?: { description?: string } };
      };
      if (data.chart?.error) continue;
      const meta = data.chart?.result?.[0]?.meta;
      if (!meta) continue;
      return rowFromMeta(yahooSymbol, meta);
    } catch {
      /* try next host */
    }
  }
  return null;
}

async function fetchMissingQuotes(
  yahooSymbols: readonly string[],
  bySymbol: Map<string, StockMarketRow>,
): Promise<void> {
  const missing = yahooSymbols.filter((symbol) => !bySymbol.has(toDisplaySymbol(symbol)));
  if (missing.length === 0) return;

  const queue = [...missing];
  async function worker() {
    while (queue.length > 0) {
      const yahooSymbol = queue.shift();
      if (!yahooSymbol) return;
      const row = await fetchChartQuote(yahooSymbol);
      if (row) bySymbol.set(row.symbol, row);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(CHART_FALLBACK_CONCURRENCY, missing.length) }, () => worker()),
  );
}

async function fetchAllSparkQuotes(): Promise<Map<string, StockMarketRow>> {
  const batches = chunkSymbols(ALL_QUOTE_SYMBOLS, SPARK_BATCH_SIZE);
  const settled = await Promise.allSettled(batches.map((batch) => fetchSparkBatch(batch)));

  const bySymbol = new Map<string, StockMarketRow>();
  for (const result of settled) {
    if (result.status !== 'fulfilled') continue;
    for (const item of result.value) {
      const row = parseSparkItem(item);
      if (row) bySymbol.set(row.symbol, row);
    }
  }

  await fetchMissingQuotes(ALL_QUOTE_SYMBOLS, bySymbol);
  return bySymbol;
}

async function fetchScreenerMeta(): Promise<Map<string, SymbolMeta>> {
  const map = new Map<string, SymbolMeta>();

  await Promise.allSettled(
    SCREENER_IDS.map(async (scrId) => {
      const url = `https://query1.finance.yahoo.com/v1/finance/screener/predefined/saved?scrIds=${scrId}&count=100`;
      try {
        const res = await fetch(url, { headers: FETCH_HEADERS });
        if (!res.ok) return;
        const data = (await res.json()) as {
          finance?: { result?: Array<{ quotes?: ScreenerQuote[] }> };
        };
        for (const quote of data.finance?.result?.[0]?.quotes ?? []) {
          if (!quote.symbol) continue;
          const display = toDisplaySymbol(quote.symbol);
          const prev = map.get(display);
          map.set(display, {
            name: quote.longName ?? quote.shortName ?? prev?.name,
            marketCap: quote.marketCap ?? prev?.marketCap,
            peRatio: quote.trailingPE ?? quote.forwardPE ?? prev?.peRatio,
            sharesOutstanding: quote.sharesOutstanding ?? prev?.sharesOutstanding,
          });
        }
      } catch {
        /* optional enrichment */
      }
    }),
  );

  return map;
}

async function fetchTrailingMarketCap(yahooSymbol: string): Promise<number | null> {
  const now = Math.floor(Date.now() / 1000);
  const url = `https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(yahooSymbol)}?period1=${now - 86400 * 500}&period2=${now}&type=trailingMarketCap`;
  try {
    const res = await fetch(url, { headers: FETCH_HEADERS });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      timeseries?: {
        result?: Array<{ trailingMarketCap?: Array<{ reportedValue?: { raw?: number } }> }>;
      };
    };
    const values = data.timeseries?.result?.[0]?.trailingMarketCap;
    const latest = values?.[values.length - 1]?.reportedValue?.raw;
    return latest != null && Number.isFinite(latest) ? latest : null;
  } catch {
    return null;
  }
}

async function enrichFromFundamentals(items: StockMarketRow[], deadlineMs: number): Promise<void> {
  const queue = items.filter((row) => row.kind === 'equity' && row.marketCap == null);
  if (queue.length === 0) return;

  async function worker() {
    while (queue.length > 0) {
      if (Date.now() >= deadlineMs) return;
      const row = queue.shift();
      if (!row) return;
      const cap = await fetchTrailingMarketCap(toYahooSymbol(row.symbol));
      if (cap != null) row.marketCap = cap;
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(FUNDAMENTALS_CONCURRENCY, queue.length) }, () => worker()),
  );
}

function mergeMeta(row: StockMarketRow, meta?: SymbolMeta): StockMarketRow {
  if (!meta) return row;

  const skipCap = row.kind === 'index';
  let marketCap = skipCap ? null : (meta.marketCap ?? row.marketCap);
  if (
    marketCap == null &&
    !skipCap &&
    meta.sharesOutstanding != null &&
    meta.sharesOutstanding > 0
  ) {
    marketCap = meta.sharesOutstanding * row.price;
  }

  return {
    ...row,
    name: meta.name ?? row.name,
    marketCap,
    peRatio: row.kind === 'equity' ? (meta.peRatio ?? row.peRatio) : null,
  };
}

function splitByKind(items: StockMarketRow[]): MarketQuotesBundle {
  return {
    stocks: TOP_EQUITY_SYMBOLS.flatMap((yahooSymbol) => {
      const row = items.find((item) => item.symbol === toDisplaySymbol(yahooSymbol));
      return row ? [row] : [];
    }),
    etf: TOP_ETF_SYMBOLS.flatMap((yahooSymbol) => {
      const row = items.find((item) => item.symbol === toDisplaySymbol(yahooSymbol));
      return row ? [row] : [];
    }),
    indices: TOP_INDEX_SYMBOLS.flatMap((yahooSymbol) => {
      const row = items.find((item) => item.symbol === toDisplaySymbol(yahooSymbol));
      return row ? [row] : [];
    }),
  };
}

export async function fetchStockQuotes(force = false): Promise<MarketQuotesBundle> {
  if (!force && cache && Date.now() - cache.at < CACHE_MS) {
    return cache.bundle;
  }

  try {
    const [bySymbol, screenerMeta] = await Promise.all([
      fetchAllSparkQuotes(),
      fetchScreenerMeta(),
    ]);

    const items = ALL_QUOTE_SYMBOLS.flatMap((yahooSymbol) => {
      const display = toDisplaySymbol(yahooSymbol);
      const row = bySymbol.get(display);
      if (!row) return [];
      return [mergeMeta(row, screenerMeta.get(display))];
    });

    if (items.length === 0) {
      throw new Error('Yahoo Finance вернул пустой список котировок');
    }

    const deadlineMs = Date.now() + FUNDAMENTALS_BUDGET_MS;
    await enrichFromFundamentals(items, deadlineMs);

    const bundle = splitByKind(items);
    cache = { at: Date.now(), bundle };
    return bundle;
  } catch (error) {
    if (cache) {
      return cache.bundle;
    }
    throw error;
  }
}

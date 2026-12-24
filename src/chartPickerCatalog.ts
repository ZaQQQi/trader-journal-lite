import { fetchCryptoMarkets } from '@/marketQuotes';
import {
  TOP_EQUITY_SYMBOLS,
  TOP_ETF_SYMBOLS,
  TOP_INDEX_SYMBOLS,
  SYMBOL_LABELS,
  toDisplaySymbol,
} from '../server/topStockSymbols.ts';
import {
  commodityToTv,
  cryptoToTv,
  equityToTv,
  etfToTv,
  fixLegacyTvSymbol,
  indexToTv,
  normalizeChartAsset,
  toTradingViewSymbol,
} from '@/chartTvSymbol';

export type ChartPickerKind = 'position' | 'crypto' | 'stock' | 'equity' | 'etf' | 'index' | 'commodity';

export type ChartPickerEntry = {
  id: string;
  kind: ChartPickerKind;
  label: string;
  name: string;
  tvSymbol: string;
  searchText: string;
};

export type ChartPickerFilter = 'all' | ChartPickerKind;

const COMMODITIES: { id: string; name: string }[] = [
  { id: 'GOLD', name: 'Gold' },
  { id: 'SILVER', name: 'Silver' },
  { id: 'COPPER', name: 'Copper · metal USD/lb' },
  { id: 'PLATINUM', name: 'Platinum' },
  { id: 'WTIOIL', name: 'WTI Crude Oil' },
  { id: 'BRENTOIL', name: 'Brent Crude Oil' },
  { id: 'NATGAS', name: 'Natural Gas' },
  { id: 'URANIUM', name: 'Uranium' },
  { id: 'ALUMINIUM', name: 'Aluminium' },
];

const FALLBACK_CRYPTO = [
  'BTC',
  'ETH',
  'USDT',
  'BNB',
  'SOL',
  'XRP',
  'USDC',
  'ADA',
  'DOGE',
  'TRX',
  'AVAX',
  'LINK',
  'DOT',
  'MATIC',
  'TON',
  'SHIB',
  'LTC',
  'BCH',
  'UNI',
  'ATOM',
  'XLM',
  'ETC',
  'FIL',
  'APT',
  'ARB',
  'OP',
  'NEAR',
  'ICP',
  'HBAR',
  'VET',
  'MKR',
  'AAVE',
  'GRT',
  'ALGO',
  'QNT',
  'EGLD',
  'SAND',
  'MANA',
  'AXS',
  'THETA',
  'FTM',
  'FLOW',
  'XTZ',
  'EOS',
  'KAVA',
  'RUNE',
  'SNX',
  'CRV',
  'COMP',
  'ZEC',
  'DASH',
  'NEO',
  'CAKE',
  'KCS',
  'OKB',
  'LEO',
  'PEPE',
  'WIF',
  'BONK',
  'FLOKI',
  'INJ',
  'SEI',
  'SUI',
  'TIA',
  'STX',
  'IMX',
  'GALA',
  'ENJ',
  'CHZ',
  'BAT',
  'ZRX',
  '1INCH',
  'LDO',
  'RPL',
  'GMX',
  'DYDX',
  'BLUR',
  'JUP',
  'PYTH',
  'WLD',
  'STRK',
  'MANTA',
  'ORDI',
  '1000SATS',
  'HYPE',
  'ZEN',
  'PENDLE',
  'ENA',
  'ONDO',
  'SKHYNIX',
];

function entry(
  id: string,
  kind: ChartPickerKind,
  label: string,
  name: string,
  tvSymbol: string,
): ChartPickerEntry {
  const tv = fixLegacyTvSymbol(tvSymbol);
  const searchText = `${label} ${name} ${tv}`.toLowerCase();
  return { id: `${kind}-${id}`, kind, label, name, tvSymbol: tv, searchText };
}

export function buildStaticChartCatalog(): ChartPickerEntry[] {
  const list: ChartPickerEntry[] = [];

  for (const symbol of TOP_EQUITY_SYMBOLS) {
    const label = toDisplaySymbol(symbol);
    const name = SYMBOL_LABELS[label] ?? SYMBOL_LABELS[symbol] ?? label;
    list.push(entry(symbol, 'equity', label, name, toTradingViewSymbol(symbol)));
  }

  for (const symbol of TOP_ETF_SYMBOLS) {
    const name = SYMBOL_LABELS[symbol] ?? symbol;
    list.push(entry(symbol, 'etf', symbol, name, etfToTv(symbol)));
  }

  for (const symbol of TOP_INDEX_SYMBOLS) {
    const label = toDisplaySymbol(symbol);
    const name = SYMBOL_LABELS[label] ?? label;
    list.push(entry(symbol, 'index', label, name, indexToTv(symbol)));
  }

  for (const { id, name } of COMMODITIES) {
    list.push(entry(id, 'commodity', id, name, commodityToTv(id)));
  }

  return list;
}

export function buildFallbackCryptoCatalog(): ChartPickerEntry[] {
  return FALLBACK_CRYPTO.map((symbol) =>
    entry(symbol, 'crypto', symbol, symbol, cryptoToTv(symbol)),
  );
}

export function buildPositionEntries(openPositionAssets: string[]): ChartPickerEntry[] {
  const seen = new Set<string>();
  const list: ChartPickerEntry[] = [];
  for (const asset of openPositionAssets) {
    const label = normalizeChartAsset(asset);
    if (!label || seen.has(label)) continue;
    seen.add(label);
    const tv = toTradingViewSymbol(asset);
    list.push({
      id: `position-${label}`,
      kind: 'position',
      label,
      name: 'Открытая позиция',
      tvSymbol: tv,
      searchText: `${label} открытая позиция ${tv}`.toLowerCase(),
    });
  }
  return list;
}

export function dedupeChartCatalog(items: ChartPickerEntry[]): ChartPickerEntry[] {
  const seen = new Set<string>();
  const result: ChartPickerEntry[] = [];
  for (const item of items) {
    const key = item.tvSymbol.toUpperCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

function parseBareTicker(query: string): string | null {
  const trimmed = query.trim();
  if (!trimmed || trimmed.includes(':')) return null;
  const bare = trimmed.toUpperCase();
  if (!/^[A-Z0-9]{1,15}([.-][A-Z]{1,2})?$/.test(bare)) return null;
  return bare;
}

function cryptoBaseFromBare(bare: string): string {
  const noPerp = bare.endsWith('.P') ? bare.slice(0, -2) : bare;
  return noPerp.endsWith('USDT') ? noPerp.slice(0, -4) : noPerp;
}

function buildBareCryptoEntry(query: string): ChartPickerEntry | null {
  const bare = parseBareTicker(query);
  if (!bare) return null;
  const base = cryptoBaseFromBare(bare);
  if (!base) return null;
  const tv = fixLegacyTvSymbol(cryptoToTv(base));
  const label = bare.endsWith('.P') || bare.endsWith('USDT') ? bare.replace(/\.P$/, '') : base;
  return {
    id: `custom-crypto-${base}`,
    kind: 'crypto',
    label,
    name: 'Perp · Bybit',
    tvSymbol: tv,
    searchText: `${query.trim()} ${tv} ${base}`.toLowerCase(),
  };
}

function buildBareEquityEntry(query: string): ChartPickerEntry | null {
  const bare = parseBareTicker(query);
  if (!bare) return null;
  if (bare.endsWith('USDT') || bare.endsWith('.P')) return null;
  if (!/^[A-Z]{1,5}([.-][A-Z]{1,2})?$/.test(bare)) return null;
  const label = toDisplaySymbol(bare);
  return {
    id: `custom-equity-${bare}`,
    kind: 'equity',
    label,
    name: 'Акция · по тикеру',
    tvSymbol: fixLegacyTvSymbol(equityToTv(bare)),
    searchText: query.trim().toLowerCase(),
  };
}

export function mergeChartCatalog(
  openPositionAssets: string[],
  cryptoEntries: ChartPickerEntry[],
): ChartPickerEntry[] {
  return dedupeChartCatalog([
    ...buildPositionEntries(openPositionAssets),
    ...cryptoEntries,
    ...buildStaticChartCatalog(),
  ]);
}

let cryptoCatalogCache: ChartPickerEntry[] | null = null;
let cryptoCatalogPromise: Promise<ChartPickerEntry[]> | null = null;

export function stockPerpEntriesFromInstruments(
  rows: {
    symbol?: string;
    status?: string;
    quoteCoin?: string;
    contractType?: string;
    symbolType?: string;
    fullName?: string;
    underlyingTicker?: string;
  }[],
): ChartPickerEntry[] {
  const list: ChartPickerEntry[] = [];
  for (const row of rows) {
    if (row.status !== 'Trading') continue;
    if (row.symbolType !== 'stock') continue;
    if (row.quoteCoin !== 'USDT') continue;
    if (row.contractType !== 'LinearPerpetual') continue;
    const symbol = (row.symbol ?? '').trim().toUpperCase();
    if (!symbol.endsWith('USDT')) continue;
    const base = symbol.slice(0, -4);
    if (!base) continue;
    const company = (row.fullName || row.underlyingTicker || base).trim();
    const ticker = (row.underlyingTicker || base).trim();
    const tv = `BYBIT:${symbol}.P`;
    list.push(entry(base, 'stock', base, `${company} · stock perp`, tv));
    const last = list[list.length - 1];
    if (last && ticker && ticker.toUpperCase() !== base) {
      last.searchText = `${last.searchText} ${ticker}`.toLowerCase();
    }
  }
  return list;
}

async function fetchBybitStockPerpCatalog(): Promise<ChartPickerEntry[]> {
  const rows: Parameters<typeof stockPerpEntriesFromInstruments>[0] = [];
  let cursor = '';
  for (let page = 0; page < 8; page += 1) {
    const url = new URL('https://api.bybit.com/v5/market/instruments-info');
    url.searchParams.set('category', 'linear');
    url.searchParams.set('limit', '1000');
    if (cursor) url.searchParams.set('cursor', cursor);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Bybit HTTP ${res.status}`);
    const data = (await res.json()) as {
      result?: { list?: typeof rows; nextPageCursor?: string };
    };
    const list = data.result?.list ?? [];
    rows.push(...list);
    cursor = data.result?.nextPageCursor ?? '';
    if (!cursor || list.length === 0) break;
  }
  return stockPerpEntriesFromInstruments(rows);
}

export async function loadCryptoChartCatalog(limit = 250): Promise<ChartPickerEntry[]> {
  if (cryptoCatalogCache) return cryptoCatalogCache;
  if (cryptoCatalogPromise) return cryptoCatalogPromise;

  cryptoCatalogPromise = (async () => {
    const stocksPromise = fetchBybitStockPerpCatalog().catch(() => [] as ChartPickerEntry[]);
    let crypto = buildFallbackCryptoCatalog();
    try {
      const rows = await fetchCryptoMarkets(limit);
      const live = rows.map((row) =>
        entry(row.symbol, 'crypto', row.symbol, row.name, cryptoToTv(row.symbol)),
      );
      crypto = dedupeChartCatalog([...buildFallbackCryptoCatalog(), ...live]);
    } catch {
      crypto = buildFallbackCryptoCatalog();
    }
    const stocks = await stocksPromise;
    cryptoCatalogCache = dedupeChartCatalog([...stocks, ...crypto]);
    return cryptoCatalogCache;
  })().finally(() => {
    cryptoCatalogPromise = null;
  });

  return cryptoCatalogPromise;
}

export function filterChartCatalog(
  catalog: ChartPickerEntry[],
  query: string,
  kind: ChartPickerFilter,
  limit = 80,
): ChartPickerEntry[] {
  const q = query.trim().toLowerCase();
  let filtered = catalog;

  if (kind !== 'all') {
    filtered = filtered.filter((item) => item.kind === kind);
  }

  if (!q) {
    return filtered.slice(0, limit);
  }

  const matched = filtered.filter(
    (item) =>
      item.searchText.includes(q) ||
      item.label.toLowerCase().includes(q) ||
      item.tvSymbol.toLowerCase().includes(q),
  );

  const extras: ChartPickerEntry[] = [];
  const exactLabel = q.toUpperCase();
  const hasExactCrypto = matched.some(
    (item) => item.kind === 'crypto' && item.label.toUpperCase() === exactLabel,
  );
  if (!hasExactCrypto && (kind === 'all' || kind === 'crypto')) {
    const cryptoBare = buildBareCryptoEntry(q);
    if (cryptoBare) extras.push(cryptoBare);
  }
  if (matched.length === 0 && (kind === 'all' || kind === 'equity')) {
    const equityBare = buildBareEquityEntry(q);
    if (equityBare) extras.push(equityBare);
  }

  if (extras.length > 0 || matched.length > 0) {
    return dedupeChartCatalog([...extras, ...matched]).slice(0, limit);
  }

  if (q.includes(':')) {
    return [
      {
        id: `custom-${q}`,
        kind: 'equity',
        label: q,
        name: 'TradingView символ',
        tvSymbol: q.toUpperCase(),
        searchText: q,
      },
    ];
  }

  return [];
}

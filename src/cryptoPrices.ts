import { fetchHyperliquidSpotMids } from '@/hyperliquidApi';

const COINGECKO_IDS: Record<string, string> = {
  BTC: 'bitcoin',
  ETH: 'ethereum',
  SOL: 'solana',
  XRP: 'ripple',
  BNB: 'binancecoin',
  ADA: 'cardano',
  DOGE: 'dogecoin',
  AVAX: 'avalanche-2',
  LINK: 'chainlink',
  DOT: 'polkadot',
  MATIC: 'matic-network',
  TON: 'the-open-network',
  SEI: 'sei-network',
  ZRX: '0x',
  ATH: 'aethir',
  W: 'wormhole',
  PROMPT: 'wayfinder',
  USDT: 'tether',
  USDC: 'usd-coin',
  SUI: 'sui',
  ENS: 'ethereum-name-service',
  WLD: 'worldcoin-wld',
  ARKM: 'arkham',
  C98: 'coin98',
  HFT: 'hashflow',
  XCH: 'chia',
  PYTH: 'pyth-network',
  ZK: 'zksync',
  TOKEN: 'tokenfi',
  ULTI: 'ultiverse',
  LTC: 'litecoin',
  LDO: 'lido-dao',
  RLC: 'iexec-rlc',
  ONDO: 'ondo-finance',
  OP: 'optimism',
  S: 'sonic-3',
  EIGEN: 'eigenlayer',
  ASTER: 'aster-2',
  PENDLE: 'pendle',
  ACE: 'fusionist',
  APT: 'aptos',
  ARB: 'arbitrum',
  ENA: 'ethena',
  METIS: 'metis-token',
  MARSCOIN: 'marscoin-4',
  PLASMA: 'plasma',
  XPL: 'plasma',
  STRK: 'starknet',
  GRAM: 'gram-2',
};

const NAME_TO_SYMBOL: Record<string, string> = {
  bitcoin: 'BTC',
  ethereum: 'ETH',
  solana: 'SOL',
  xrp: 'XRP',
  ripple: 'XRP',
  'binance coin': 'BNB',
  binancecoin: 'BNB',
  bnb: 'BNB',
  cardano: 'ADA',
  dogecoin: 'DOGE',
  doge: 'DOGE',
  avalanche: 'AVAX',
  chainlink: 'LINK',
  polkadot: 'DOT',
  polygon: 'MATIC',
  matic: 'MATIC',
  toncoin: 'TON',
  'the open network': 'TON',
  'prev. toncoin': 'TON',
  litecoin: 'LTC',
  tron: 'TRX',
  stellar: 'XLM',
  monero: 'XMR',
  cosmos: 'ATOM',
  near: 'NEAR',
  'internet computer': 'ICP',
  filecoin: 'FIL',
  aptos: 'APT',
  sui: 'SUI',
  pendle: 'PENDLE',
  arbitrum: 'ARB',
  optimism: 'OP',
  '0x protocol': 'ZRX',
  sei: 'SEI',
  aethir: 'ATH',
  wormhole: 'W',
  wayfinder: 'PROMPT',
  'tether usdt': 'USDT',
  tether: 'USDT',
  usdt: 'USDT',
  usdc: 'USDC',
  'usd coin': 'USDC',
  'ethereum name service': 'ENS',
  worldcoin: 'WLD',
  arkham: 'ARKM',
  coin98: 'C98',
  hashflow: 'HFT',
  chia: 'XCH',
  'pyth network': 'PYTH',
  zksync: 'ZK',
  tokenfi: 'TOKEN',
  ultiverse: 'ULTI',
  'lido dao': 'LDO',
  lido: 'LDO',
  'iexec rlc': 'RLC',
  rlc: 'RLC',
  ondo: 'ONDO',
  sonic: 'S',
  eigenccloud: 'EIGEN',
  eigencloud: 'EIGEN',
  aster: 'ASTER',
  fusionist: 'ACE',
  ace: 'ACE',
  ethena: 'ENA',
  marscoin: 'MARSCOIN',
  plasma: 'PLASMA',
  xpl: 'XPL',
  starknet: 'STRK',
  strk: 'STRK',
  gram: 'GRAM',
  metis: 'METIS',
};

const PRICE_CHUNK_SIZE = 30;
const PRICE_CHUNK_DELAY_MS = 120;
const SEARCH_CONCURRENCY = 4;
const RETRY_DELAY_MS = 800;
const PRICE_CACHE_KEY = 'trade-journal:crypto-prices:v1';
const ID_CACHE_KEY = 'trade-journal:coingecko-ids:v1';
const PRICE_CACHE_TTL_MS = 10 * 60 * 1000;

type CoinSearchHit = {
  id: string;
  symbol: string;
  name: string;
  market_cap_rank?: number;
  thumb?: string;
};

function rankSearchResults(coins: CoinSearchHit[], query: string): CoinSearchHit[] {
  if (coins.length === 0) return [];

  const canonical = resolveAssetSymbol(query).toUpperCase();
  const exactSymbol = coins.filter((c) => c.symbol.toUpperCase() === canonical);
  const pool = exactSymbol.length > 0 ? exactSymbol : coins;

  return [...pool].sort((a, b) => {
    const aKnown = COINGECKO_IDS[canonical] === a.id ? -1 : 0;
    const bKnown = COINGECKO_IDS[canonical] === b.id ? -1 : 0;
    if (aKnown !== bKnown) return aKnown - bKnown;
    const aRank = a.market_cap_rank ?? Number.MAX_SAFE_INTEGER;
    const bRank = b.market_cap_rank ?? Number.MAX_SAFE_INTEGER;
    if (aRank !== bRank) return aRank - bRank;
    return a.name.localeCompare(b.name);
  });
}

function normalizeTokenKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function pickBestCoinMatch(
  coins: CoinSearchHit[],
  raw: string,
  canonical: string,
): CoinSearchHit | null {
  if (coins.length === 0) return null;

  const rawLower = raw.toLowerCase();
  const rawNorm = normalizeTokenKey(raw);
  const canonicalUpper = canonical.toUpperCase();

  const byExactSymbol = coins.filter((c) => c.symbol.toUpperCase() === canonicalUpper);
  if (byExactSymbol.length === 1) return byExactSymbol[0];
  if (byExactSymbol.length > 1)
    return rankSearchResults(byExactSymbol, canonical)[0] ?? byExactSymbol[0];

  const byExactName = coins.find((c) => c.name.toLowerCase() === rawLower);
  if (byExactName) return byExactName;

  const byNormalizedName = coins.find((c) => normalizeTokenKey(c.name) === rawNorm);
  if (byNormalizedName) return byNormalizedName;

  if (coins.length === 1) return coins[0];

  return null;
}

function cacheCoinId(keys: string[], id: string): void {
  for (const key of keys) {
    if (key) idCache.set(key, id);
  }
  persistIdCache();
}

async function fetchCoinSearch(query: string): Promise<CoinSearchHit[]> {
  const urls = [
    `/api/crypto/search?query=${encodeURIComponent(query)}`,
    `https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(query)}`,
  ];
  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (res.status === 429 || res.status === 503) {
        throw new Error(`rate_limited:${res.status}`);
      }
      if (!res.ok) continue;
      const data = (await res.json()) as { coins?: CoinSearchHit[] };
      return data.coins ?? [];
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('rate_limited:')) throw err;
    }
  }
  return [];
}
export function resolveAssetSymbol(nameOrSymbol: string): string {
  const trimmed = nameOrSymbol.trim().replace(/^"|"$/g, '');
  if (!trimmed) return '';

  const parenMatch = trimmed.match(/\(([^()]+)\)\s*$/);
  if (parenMatch) return parenMatch[1].trim().toUpperCase();

  const key = trimmed.toLowerCase();
  if (NAME_TO_SYMBOL[key]) return NAME_TO_SYMBOL[key];

  for (const [sym, coinId] of Object.entries(COINGECKO_IDS)) {
    if (key === coinId || key.replace(/-/g, ' ') === coinId.replace(/-/g, ' ')) {
      return sym;
    }
  }

  const upper = trimmed.toUpperCase();
  if (/^[A-Z0-9.-]{2,15}$/.test(upper)) return upper;

  return upper;
}

/** Цена актива из карты (по тикеру или полному названию). */
export function getAssetPrice(prices: Map<string, number>, asset: string): number | undefined {
  const canonical = resolveAssetSymbol(asset);
  const upper = asset.toUpperCase();
  return prices.get(canonical) ?? prices.get(upper);
}

/** Изменение цены за 24ч, % (CoinGecko). */
export function getAssetChange24h(changes: Map<string, number>, asset: string): number | undefined {
  const canonical = resolveAssetSymbol(asset);
  const upper = asset.toUpperCase();
  return changes.get(canonical) ?? changes.get(upper);
}

export function priceMapsEqual(a: Map<string, number>, b: Map<string, number>): boolean {
  if (a.size !== b.size) return false;
  for (const [key, value] of a) {
    if (b.get(key) !== value) return false;
  }
  return true;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export type CryptoSearchResult = {
  id: string;
  symbol: string;
  name: string;
  thumb?: string;
};

const idCache = new Map<string, string | null>();
const searchCache = new Map<string, CryptoSearchResult[]>();

type StoredPriceCache = {
  updatedAt: number;
  prices: Record<string, number>;
  changes24h?: Record<string, number>;
};

function loadPersistedIdCache(): void {
  try {
    const raw = localStorage.getItem(ID_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, string>;
    for (const [key, id] of Object.entries(parsed)) {
      if (key && id) idCache.set(key, id);
    }
  } catch {
    /* ignore corrupt cache */
  }
}

function persistIdCache(): void {
  try {
    const payload: Record<string, string> = {};
    for (const [key, id] of idCache.entries()) {
      if (id) payload[key] = id;
    }
    localStorage.setItem(ID_CACHE_KEY, JSON.stringify(payload));
  } catch {
    /* quota / private mode */
  }
}

loadPersistedIdCache();

export function loadCachedCryptoPrices(maxAgeMs = PRICE_CACHE_TTL_MS): Map<string, number> {
  try {
    const raw = localStorage.getItem(PRICE_CACHE_KEY);
    if (!raw) return new Map();
    const parsed = JSON.parse(raw) as StoredPriceCache;
    if (!parsed?.prices || Date.now() - parsed.updatedAt > maxAgeMs) return new Map();
    return new Map(Object.entries(parsed.prices));
  } catch {
    return new Map();
  }
}

export function getCachedCryptoPricesUpdatedAt(): Date | null {
  try {
    const raw = localStorage.getItem(PRICE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredPriceCache;
    return parsed.updatedAt ? new Date(parsed.updatedAt) : null;
  } catch {
    return null;
  }
}

export function loadCachedCryptoChanges24h(maxAgeMs = PRICE_CACHE_TTL_MS): Map<string, number> {
  try {
    const raw = localStorage.getItem(PRICE_CACHE_KEY);
    if (!raw) return new Map();
    const parsed = JSON.parse(raw) as StoredPriceCache;
    if (!parsed?.changes24h || Date.now() - parsed.updatedAt > maxAgeMs) return new Map();
    return new Map(Object.entries(parsed.changes24h));
  } catch {
    return new Map();
  }
}

export function saveCachedCryptoPrices(prices: Map<string, number>): void {
  schedulePriceCacheWrite(
    prices,
    pendingChangeCache ?? loadCachedCryptoChanges24h(Number.POSITIVE_INFINITY),
  );
}

let pendingPriceCache: Map<string, number> | null = null;
let pendingChangeCache: Map<string, number> | null = null;
let priceCacheWriteTimer: ReturnType<typeof setTimeout> | null = null;

function schedulePriceCacheWrite(
  prices: Map<string, number>,
  changes24h: Map<string, number>,
): void {
  pendingPriceCache = prices;
  pendingChangeCache = changes24h;
  if (priceCacheWriteTimer != null) clearTimeout(priceCacheWriteTimer);
  priceCacheWriteTimer = setTimeout(flushCachedCryptoPrices, 400);
}

export function flushCachedCryptoPrices(): void {
  if (priceCacheWriteTimer != null) {
    clearTimeout(priceCacheWriteTimer);
    priceCacheWriteTimer = null;
  }
  if (!pendingPriceCache) return;
  const prices = pendingPriceCache;
  const changes24h = pendingChangeCache ?? new Map<string, number>();
  pendingPriceCache = null;
  pendingChangeCache = null;
  try {
    const payload: StoredPriceCache = {
      updatedAt: Date.now(),
      prices: Object.fromEntries(prices.entries()),
      changes24h: Object.fromEntries(changes24h.entries()),
    };
    localStorage.setItem(PRICE_CACHE_KEY, JSON.stringify(payload));
  } catch {
    /* quota / private mode */
  }
}

function resolveCoinIdSync(symbolOrName: string): string | null {
  const raw = symbolOrName.trim();
  if (!raw) return null;

  const canonical = resolveAssetSymbol(raw);
  const upper = canonical.toUpperCase();
  const cacheKeys = [...new Set([raw.toUpperCase(), upper])];

  for (const key of cacheKeys) {
    const cached = idCache.get(key);
    if (cached) return cached;
  }

  if (COINGECKO_IDS[upper]) {
    cacheCoinId(cacheKeys, COINGECKO_IDS[upper]);
    return COINGECKO_IDS[upper];
  }

  return null;
}

export async function searchCryptoAssets(query: string): Promise<CryptoSearchResult[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const cacheKey = q.toLowerCase();

  try {
    const res = await fetch(
      `https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(q)}`,
    );
    if (!res.ok) return searchCache.get(cacheKey) ?? [];
    const data = (await res.json()) as {
      coins?: CoinSearchHit[];
    };
    const ranked = rankSearchResults(data.coins ?? [], q);
    const results = ranked.slice(0, 8).map((c) => ({
      id: c.id,
      symbol: c.symbol.toUpperCase(),
      name: c.name,
      thumb: c.thumb,
    }));
    if (results.length > 0) searchCache.set(cacheKey, results);
    if (results.length > 0) return results;

    const upper = resolveAssetSymbol(q).toUpperCase();
    const knownId = COINGECKO_IDS[upper];
    if (knownId) {
      const fallback = [{ id: knownId, symbol: upper, name: upper }];
      searchCache.set(cacheKey, fallback);
      return fallback;
    }

    return searchCache.get(cacheKey) ?? [];
  } catch {
    const upper = resolveAssetSymbol(q).toUpperCase();
    const knownId = COINGECKO_IDS[upper];
    if (knownId) {
      return [{ id: knownId, symbol: upper, name: upper }];
    }
    return searchCache.get(cacheKey) ?? [];
  }
}

async function resolveCoinId(symbolOrName: string): Promise<string | null> {
  const instant = resolveCoinIdSync(symbolOrName);
  if (instant) return instant;

  const raw = symbolOrName.trim();
  const canonical = resolveAssetSymbol(raw);
  const upper = canonical.toUpperCase();
  const cacheKeys = [...new Set([raw.toUpperCase(), upper])];
  const searchQueries = [...new Set([raw, upper, canonical].filter(Boolean))];

  for (const query of searchQueries) {
    try {
      const coins = await fetchCoinSearch(query);
      const match = pickBestCoinMatch(coins, raw, upper);
      if (match?.id) {
        cacheCoinId(cacheKeys, match.id);
        return match.id;
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('rate_limited:')) {
        throw err;
      }
    }
  }

  return null;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];
  const results: R[] = new Array(items.length);
  let index = 0;

  async function runWorker(): Promise<void> {
    while (index < items.length) {
      const current = index;
      index += 1;
      results[current] = await worker(items[current]);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => runWorker());
  await Promise.all(workers);
  return results;
}

type PriceChunk = Record<string, { usd?: number; usd_24h_change?: number }>;

async function fetchPriceChunk(chunkIds: string): Promise<PriceChunk> {
  const urls = [
    `/api/crypto/prices?ids=${encodeURIComponent(chunkIds)}`,
    `https://api.coingecko.com/api/v3/simple/price?ids=${chunkIds}&vs_currencies=usd&include_24hr_change=true`,
  ];
  for (const url of urls) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const res = await fetch(url);
        if (res.status === 429 || res.status === 503) {
          await sleep(RETRY_DELAY_MS);
          continue;
        }
        if (!res.ok) break;
        const data = (await res.json()) as PriceChunk;
        if (data && typeof data === 'object' && !Array.isArray(data) && !('error' in data)) {
          return data;
        }
      } catch {
        if (attempt === 0) await sleep(RETRY_DELAY_MS);
      }
    }
  }
  return {};
}

async function fetchDexFallbackPrices(missing: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (missing.length === 0) return out;
  const wanted = new Set(missing.map((s) => s.toUpperCase()));

  try {
    // Static import: hyperliquidApi is already in the graph via exchangePrices/types;
    // dynamic import was ineffective (Vite INEFFECTIVE_DYNAMIC_IMPORT).
    const mids = await fetchHyperliquidSpotMids();
    for (const [asset, price] of mids) {
      if (wanted.has(asset)) out.set(asset, price);
    }
  } catch {
    /* HL unavailable */
  }

  const stillMissing = [...wanted].filter((s) => !out.has(s));
  if (stillMissing.length === 0) return out;

  try {
    const res = await fetch('https://fapi.asterdex.com/fapi/v1/premiumIndex');
    if (res.ok) {
      const data = (await res.json()) as { symbol: string; markPrice: string }[];
      for (const row of data) {
        const asset = row.symbol.replace(/USDT$/, '').toUpperCase();
        if (!stillMissing.includes(asset)) continue;
        const price = parseFloat(row.markPrice);
        if (Number.isFinite(price) && price > 0) out.set(asset, price);
      }
    }
  } catch {
    /* Aster unavailable */
  }

  return out;
}

export async function fetchCryptoPrices(symbols: string[]): Promise<Map<string, number>> {
  const trimmedSymbols = symbols.map((s) => s.trim()).filter(Boolean);
  if (trimmedSymbols.length === 0) return new Map();

  const lookupEntries = new Map<string, string>();
  for (const raw of trimmedSymbols) {
    const canonical = resolveAssetSymbol(raw).toUpperCase();
    if (!lookupEntries.has(canonical)) lookupEntries.set(canonical, raw);
  }

  const idToCanonical = new Map<string, string[]>();
  const unresolved: Array<{ canonical: string; raw: string }> = [];

  for (const [canonical, raw] of lookupEntries) {
    const id = resolveCoinIdSync(raw);
    if (id) {
      const list = idToCanonical.get(id) ?? [];
      if (!list.includes(canonical)) list.push(canonical);
      idToCanonical.set(id, list);
    } else {
      unresolved.push({ canonical, raw });
    }
  }

  if (unresolved.length > 0) {
    const resolved = await mapWithConcurrency(unresolved, SEARCH_CONCURRENCY, async (entry) => {
      try {
        const id = await resolveCoinId(entry.raw);
        return id ? { id, canonical: entry.canonical } : null;
      } catch {
        return null;
      }
    });

    for (const item of resolved) {
      if (!item) continue;
      const list = idToCanonical.get(item.id) ?? [];
      if (!list.includes(item.canonical)) list.push(item.canonical);
      idToCanonical.set(item.id, list);
    }
  }

  const pricesByCanonical = new Map<string, number>();
  const changesByCanonical = new Map<string, number>();

  if (idToCanonical.size > 0) {
    const allIds = [...idToCanonical.keys()];
    const chunkPromises: Promise<PriceChunk>[] = [];

    for (let i = 0; i < allIds.length; i += PRICE_CHUNK_SIZE) {
      const chunkIds = allIds.slice(i, i + PRICE_CHUNK_SIZE).join(',');
      chunkPromises.push(
        (async () => {
          if (i > 0) await sleep(PRICE_CHUNK_DELAY_MS);
          return fetchPriceChunk(chunkIds);
        })(),
      );
    }

    const chunkResults = await Promise.all(chunkPromises);
    for (const data of chunkResults) {
      for (const [id, val] of Object.entries(data)) {
        const syms = idToCanonical.get(id);
        if (!syms) continue;
        for (const sym of syms) {
          if (val.usd != null) pricesByCanonical.set(sym, val.usd);
          if (val.usd_24h_change != null && Number.isFinite(val.usd_24h_change)) {
            changesByCanonical.set(sym, val.usd_24h_change);
          }
        }
      }
    }
  }

  const missing = [...lookupEntries.keys()].filter((sym) => !pricesByCanonical.has(sym));
  if (missing.length > 0) {
    const dex = await fetchDexFallbackPrices(missing);
    for (const [asset, price] of dex) {
      pricesByCanonical.set(asset, price);
      if (asset === 'XPL' && lookupEntries.has('PLASMA')) pricesByCanonical.set('PLASMA', price);
      if (asset === 'PLASMA' && lookupEntries.has('XPL')) pricesByCanonical.set('XPL', price);
    }
  }

  const result = new Map<string, number>();
  const changesResult = new Map<string, number>();
  for (const [canonical] of lookupEntries) {
    const price = pricesByCanonical.get(canonical);
    if (price != null) result.set(canonical, price);
    const change = changesByCanonical.get(canonical);
    if (change != null) changesResult.set(canonical, change);
  }
  for (const raw of trimmedSymbols) {
    const upper = raw.toUpperCase();
    const canonical = resolveAssetSymbol(raw);
    const price = pricesByCanonical.get(canonical);
    if (price != null) {
      result.set(canonical, price);
      if (upper) result.set(upper, price);
    }
    const change = changesByCanonical.get(canonical);
    if (change != null) {
      changesResult.set(canonical, change);
      if (upper) changesResult.set(upper, change);
    }
  }

  if (result.size > 0) {
    schedulePriceCacheWrite(result, changesResult);
  }

  return result;
}

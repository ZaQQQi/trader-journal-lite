import { fetchCoinGeckoPrices } from './cryptoQuotes.ts';
import { fetchYahooChartPrice } from './stockQuotes.ts';
import { toYahooSymbol } from './topStockSymbols.ts';
import type { PriceAlertAssetClass } from '../src/priceAlertTypes.ts';

/** CoinGecko id → Yahoo symbol when free API is rate-limited. */
const CRYPTO_YAHOO_FALLBACK: Record<string, string> = {
  bitcoin: 'BTC-USD',
  ethereum: 'ETH-USD',
  'iexec-rlc': 'RLC-USD',
  'tether-gold': 'XAUT-USD',
  'cash-cat': 'CASHCAT-USD',
};

/** CoinGecko id совпадает с тикером на бирже (Yahoo *-USD), а не с устаревшей ценой CG. */
const CRYPTO_YAHOO_PRIMARY_IDS = new Set(Object.keys(CRYPTO_YAHOO_FALLBACK));

/** Если отношение цен ≥ factor — считаем, что CoinGecko смотрит не на тот актив. */
export function cryptoQuotesDiverge(
  coingeckoUsd: number,
  yahooUsd: number,
  factor = 2,
): boolean {
  if (
    !Number.isFinite(coingeckoUsd) ||
    !Number.isFinite(yahooUsd) ||
    coingeckoUsd <= 0 ||
    yahooUsd <= 0
  ) {
    return false;
  }
  const ratio =
    coingeckoUsd > yahooUsd ? coingeckoUsd / yahooUsd : yahooUsd / coingeckoUsd;
  return ratio >= factor;
}

/** Выбор USD для крипто-оповещений: Yahoo при расхождении или принудительно для известных id. */
export function pickCryptoUsdQuote(
  coingeckoUsd: number | null | undefined,
  yahooUsd: number | null | undefined,
  quoteId?: string,
): number | null {
  const cg =
    typeof coingeckoUsd === 'number' && Number.isFinite(coingeckoUsd) ? coingeckoUsd : null;
  const y =
    typeof yahooUsd === 'number' && Number.isFinite(yahooUsd) ? yahooUsd : null;
  if (y == null) return cg;
  if (cg == null) return y;
  const id = quoteId?.trim().toLowerCase() ?? '';
  if (CRYPTO_YAHOO_PRIMARY_IDS.has(id)) return y;
  if (cryptoQuotesDiverge(cg, y)) return y;
  return cg;
}

function yahooSymbolForCrypto(quoteId: string, displaySymbol?: string): string | null {
  const id = quoteId.trim().toLowerCase();
  if (!id) return null;
  if (CRYPTO_YAHOO_FALLBACK[id]) return CRYPTO_YAHOO_FALLBACK[id];
  // Не угадываем по хвосту id (cash-cat → CAT = Caterpillar).
  if (!id.includes('-') && /^[a-z0-9]{2,12}$/i.test(id)) {
    return `${id.toUpperCase()}-USD`;
  }
  const sym = displaySymbol?.trim().toUpperCase() ?? '';
  if (/^[A-Z0-9]{2,12}$/.test(sym)) {
    return `${sym}-USD`;
  }
  return null;
}

const COMMODITY_YAHOO: Record<string, string> = {
  GOLD: 'GC=F',
  XAU: 'GC=F',
  SILVER: 'SI=F',
  XAG: 'SI=F',
  OIL: 'CL=F',
  WTI: 'CL=F',
  WTIOIL: 'CL=F',
  BRENT: 'BZ=F',
  BRENTOIL: 'BZ=F',
  COPPER: 'HG=F',
  PLATINUM: 'PL=F',
  NATGAS: 'NG=F',
  GAS: 'NG=F',
};

export function resolveYahooQuoteSymbol(
  displayOrQuoteId: string,
  assetClass: PriceAlertAssetClass,
): string {
  const raw = displayOrQuoteId.trim();
  if (assetClass === 'commodity') {
    const key = raw.toUpperCase();
    if (COMMODITY_YAHOO[key]) return COMMODITY_YAHOO[key];
  }
  if (assetClass === 'crypto') return raw;
  return toYahooSymbol(raw);
}

export async function fetchPriceAlertQuoteUsd(
  assetClass: PriceAlertAssetClass,
  quoteId: string,
  displaySymbol?: string,
): Promise<number | null> {
  const id = quoteId.trim();
  if (!id) return null;

  if (assetClass === 'crypto') {
    const data = await fetchCoinGeckoPrices(id.toLowerCase());
    const row = data[id.toLowerCase()];
    const cgUsd = row?.usd;
    const yahoo = yahooSymbolForCrypto(id, displaySymbol);
    const yahooUsd = yahoo ? await fetchYahooChartPrice(yahoo) : null;
    return pickCryptoUsdQuote(cgUsd, yahooUsd, id);
  }

  const yahoo = resolveYahooQuoteSymbol(id, assetClass);
  return fetchYahooChartPrice(yahoo);
}

/** Shared by price-alerts engine and `/api/price-alert-quotes-batch`. */
const QUOTE_CACHE_TTL_MS = 55_000;
let quoteCacheAt = 0;
const quoteCache = new Map<string, number>();

export function peekPriceAlertQuoteCache(
  keys: ReadonlyArray<string>,
): Map<string, number> | null {
  if (Date.now() - quoteCacheAt >= QUOTE_CACHE_TTL_MS) return null;
  if (keys.length === 0) return new Map();
  if (!keys.every((k) => quoteCache.has(k))) return null;
  const out = new Map<string, number>();
  for (const k of keys) {
    const v = quoteCache.get(k);
    if (v != null) out.set(k, v);
  }
  return out;
}

function rememberQuoteCache(map: Map<string, number>): void {
  if (map.size === 0) return;
  for (const [k, v] of map) quoteCache.set(k, v);
  quoteCacheAt = Date.now();
}

export async function fetchPriceAlertQuotesBatch(
  items: ReadonlyArray<{
    assetClass: PriceAlertAssetClass;
    quoteId: string;
    key: string;
    displaySymbol?: string;
  }>,
  options?: { bypassCache?: boolean },
): Promise<Map<string, number>> {
  if (!options?.bypassCache) {
    const cached = peekPriceAlertQuoteCache(items.map((i) => i.key));
    if (cached) return cached;
  }

  const out = new Map<string, number>();
  const cryptoIds = new Set<string>();
  const yahooJobs: Array<{ key: string; yahoo: string }> = [];

  for (const item of items) {
    if (item.assetClass === 'crypto') {
      cryptoIds.add(item.quoteId.toLowerCase());
    } else {
      yahooJobs.push({
        key: item.key,
        yahoo: resolveYahooQuoteSymbol(item.quoteId, item.assetClass),
      });
    }
  }

  if (cryptoIds.size > 0) {
    try {
      const data = await fetchCoinGeckoPrices([...cryptoIds].join(','));
      for (const item of items) {
        if (item.assetClass !== 'crypto') continue;
        const usd = data[item.quoteId.toLowerCase()]?.usd;
        if (typeof usd === 'number' && Number.isFinite(usd)) {
          out.set(item.key, usd);
        }
      }
    } catch (e) {
      console.warn('[priceAlertQuotes] crypto batch failed:', e);
    }
  }

  for (const item of items) {
    if (item.assetClass !== 'crypto') continue;
    const yahoo = yahooSymbolForCrypto(item.quoteId, item.displaySymbol);
    if (!yahoo) continue;
    try {
      const yahooUsd = await fetchYahooChartPrice(yahoo);
      const cgUsd = out.get(item.key);
      const picked = pickCryptoUsdQuote(cgUsd, yahooUsd, item.quoteId);
      if (picked != null) out.set(item.key, picked);
    } catch (e) {
      console.warn(`[priceAlertQuotes] Yahoo crypto fallback failed for ${yahoo}:`, e);
    }
  }

  for (const job of yahooJobs) {
    try {
      const price = await fetchYahooChartPrice(job.yahoo);
      if (price != null) out.set(job.key, price);
    } catch (e) {
      console.warn(`[priceAlertQuotes] Yahoo quote failed for ${job.yahoo}:`, e);
    }
  }

  rememberQuoteCache(out);
  return out;
}

/**
 * Cached public market data for Gold Dashboard widgets.
 * No API keys. Failures return null / empty — never throw to UI.
 */

export type FearGreedPoint = { value: number; classification: string; atMs: number };

export type FearGreedSnapshot = {
  now: FearGreedPoint | null;
  yesterday: FearGreedPoint | null;
  weekAgo: FearGreedPoint | null;
  error: string | null;
  fetchedAt: number;
};

export type CryptoGlobalSnapshot = {
  btcDominance: number | null;
  ethDominance: number | null;
  totalMarketCapUsd: number | null;
  totalVolumeUsd: number | null;
  /** CoinGecko market_cap_change_percentage_24h_usd when available. */
  marketCapChangePct24h: number | null;
  error: string | null;
  fetchedAt: number;
};

export type MoverRow = { symbol: string; name: string; changePct: number; price: number };

export type MoversSnapshot = {
  gainers: MoverRow[];
  losers: MoverRow[];
  error: string | null;
  fetchedAt: number;
};

export type MarketFundingRow = { asset: string; fundingRate8h: number; markPrice: number | null };

export type MarketFundingSnapshot = {
  highest: MarketFundingRow[];
  lowest: MarketFundingRow[];
  error: string | null;
  fetchedAt: number;
};

export type OpenInterestSnapshot = {
  asset: string;
  openInterestUsd: number | null;
  /** OI in base coins when mark is known. */
  openInterestCoins: number | null;
  markPrice: number | null;
  changePct24h: number | null;
  /** Recent OI samples for mini spark (usd). */
  sparkUsd: number[];
  /** true when asset known but venue has no OI row. */
  unavailable: boolean;
  error: string | null;
  fetchedAt: number;
};

const oiSparkHistory = new Map<string, number[]>();

type CacheEntry<T> = { at: number; data: T };

const cache = new Map<string, CacheEntry<unknown>>();
const TTL_MS = 60_000;

function readCache<T>(key: string): T | null {
  const hit = cache.get(key) as CacheEntry<T> | undefined;
  if (!hit) return null;
  if (Date.now() - hit.at > TTL_MS * 5) return null;
  return hit.data;
}

function writeCache<T>(key: string, data: T): T {
  cache.set(key, { at: Date.now(), data });
  return data;
}

function staleOk<T>(key: string): T | null {
  const hit = cache.get(key) as CacheEntry<T> | undefined;
  return hit?.data ?? null;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** alternative.me Fear & Greed — public, no key. */
export async function fetchFearGreedIndex(): Promise<FearGreedSnapshot> {
  const key = 'fear-greed';
  const fresh = readCache<FearGreedSnapshot>(key);
  if (fresh && Date.now() - fresh.fetchedAt < TTL_MS) return fresh;
  try {
    let raw: {
      data?: Array<{ value?: string; value_classification?: string; timestamp?: string }>;
      error?: string;
    };
    try {
      raw = await fetchJson('/api/markets/fear-greed');
    } catch (proxyErr) {
      console.warn('[gold-dash fng] local proxy failed, trying direct', proxyErr);
      raw = await fetchJson('https://api.alternative.me/fng/?limit=8&format=json');
    }
    if (raw.error) throw new Error(raw.error);
    const points: FearGreedPoint[] = (raw.data ?? [])
      .map((row) => {
        const value = Number(row.value);
        const atMs = Number(row.timestamp) * 1000;
        if (!Number.isFinite(value) || !Number.isFinite(atMs)) return null;
        return {
          value,
          classification: row.value_classification ?? '',
          atMs,
        };
      })
      .filter((p): p is FearGreedPoint => p != null)
      .sort((a, b) => b.atMs - a.atMs);
    const now = points[0] ?? null;
    const dayMs = 86_400_000;
    const yesterday =
      points.find((p) => now && Math.abs(p.atMs - (now.atMs - dayMs)) < dayMs * 0.6) ??
      points[1] ??
      null;
    const weekAgo =
      points.find((p) => now && Math.abs(p.atMs - (now.atMs - 7 * dayMs)) < dayMs * 1.5) ??
      points[points.length - 1] ??
      null;
    return writeCache(key, {
      now,
      yesterday,
      weekAgo,
      error: null,
      fetchedAt: Date.now(),
    });
  } catch (err) {
    const prev = staleOk<FearGreedSnapshot>(key);
    if (prev) return { ...prev, error: String(err) };
    return {
      now: null,
      yesterday: null,
      weekAgo: null,
      error: String(err),
      fetchedAt: Date.now(),
    };
  }
}

/** CoinGecko /global — BTC dominance + total market cap. */
export async function fetchCryptoGlobal(): Promise<CryptoGlobalSnapshot> {
  const key = 'cg-global';
  const fresh = readCache<CryptoGlobalSnapshot>(key);
  if (fresh && Date.now() - fresh.fetchedAt < TTL_MS) return fresh;
  try {
    let raw: {
      data?: {
        market_cap_percentage?: { btc?: number; eth?: number };
        total_market_cap?: { usd?: number };
        total_volume?: { usd?: number };
        market_cap_change_percentage_24h_usd?: number;
      };
      error?: string;
    };
    try {
      raw = await fetchJson('/api/markets/crypto-global');
    } catch (proxyErr) {
      console.warn('[gold-dash global] local proxy failed, trying direct', proxyErr);
      raw = await fetchJson('https://api.coingecko.com/api/v3/global');
    }
    if (raw.error) throw new Error(raw.error);
    const d = raw.data;
    const change = d?.market_cap_change_percentage_24h_usd;
    return writeCache(key, {
      btcDominance: d?.market_cap_percentage?.btc ?? null,
      ethDominance: d?.market_cap_percentage?.eth ?? null,
      totalMarketCapUsd: d?.total_market_cap?.usd ?? null,
      totalVolumeUsd: d?.total_volume?.usd ?? null,
      marketCapChangePct24h: typeof change === 'number' && Number.isFinite(change) ? change : null,
      error: null,
      fetchedAt: Date.now(),
    });
  } catch (err) {
    const prev = staleOk<CryptoGlobalSnapshot>(key);
    if (prev) return { ...prev, error: String(err) };
    return {
      btcDominance: null,
      ethDominance: null,
      totalMarketCapUsd: null,
      totalVolumeUsd: null,
      marketCapChangePct24h: null,
      error: String(err),
      fetchedAt: Date.now(),
    };
  }
}

async function fetchHlUniverseMovers(limit: number): Promise<MoversSnapshot> {
  const { postHyperliquidInfo } = await import('@/hyperliquidApi');
  type Ctx = { midPx?: string; markPx?: string; prevDayPx?: string };
  const packs = await Promise.all([
    postHyperliquidInfo<[{ universe: { name: string }[] }, Ctx[]]>({ type: 'metaAndAssetCtxs' }),
    postHyperliquidInfo<[{ universe: { name: string }[] }, Ctx[]]>({
      type: 'metaAndAssetCtxs',
      dex: 'xyz',
    }).catch(() => null),
  ]);
  const ranked: Array<{ symbol: string; name: string; changePct: number; price: number }> = [];
  for (const pack of packs) {
    if (!pack || !Array.isArray(pack) || pack.length < 2) continue;
    const [meta, ctxs] = pack;
    meta.universe.forEach((u, i) => {
      const ctx = ctxs[i];
      if (!ctx) return;
      const price = parseFloat(ctx.midPx ?? ctx.markPx ?? '0');
      const prev = parseFloat(ctx.prevDayPx ?? '0');
      if (!(price > 0) || !(prev > 0)) return;
      const changePct = ((price - prev) / prev) * 100;
      if (!Number.isFinite(changePct)) return;
      const symbol = (u.name.replace(/^xyz:/i, '') === 'CL' ? 'WTIOIL' : u.name.replace(/^xyz:/i, '')).toUpperCase();
      ranked.push({ symbol, name: symbol, changePct, price });
    });
  }
  const gainers = [...ranked].sort((a, b) => b.changePct - a.changePct).slice(0, limit);
  const losers = [...ranked].sort((a, b) => a.changePct - b.changePct).slice(0, limit);
  return { gainers, losers, error: null, fetchedAt: Date.now() };
}

/** Crypto movers via CoinGecko, with HL ticker fallback. */
export async function fetchCryptoMovers(limit = 8): Promise<MoversSnapshot> {
  const key = `movers-crypto-${limit}`;
  const fresh = readCache<MoversSnapshot>(key);
  if (fresh && Date.now() - fresh.fetchedAt < TTL_MS) return fresh;
  try {
    const { fetchCryptoMarkets } = await import('@/marketQuotes');
    const rows = await fetchCryptoMarkets(100);
    const ranked = rows
      .filter((r) => r.changePct24h != null && Number.isFinite(r.changePct24h))
      .map((r) => ({
        symbol: r.symbol,
        name: r.name,
        changePct: r.changePct24h as number,
        price: r.price,
      }));
    if (ranked.length === 0) {
      console.error('[gold-dash movers] CoinGecko returned no changePct rows — falling back to HL');
      const hl = await fetchHlUniverseMovers(limit);
      return writeCache(key, hl);
    }
    const gainers = [...ranked].sort((a, b) => b.changePct - a.changePct).slice(0, limit);
    const losers = [...ranked].sort((a, b) => a.changePct - b.changePct).slice(0, limit);
    return writeCache(key, { gainers, losers, error: null, fetchedAt: Date.now() });
  } catch (err) {
    console.error('[gold-dash movers] CoinGecko failed', err);
    try {
      const hl = await fetchHlUniverseMovers(limit);
      return writeCache(key, { ...hl, error: null });
    } catch (hlErr) {
      console.error('[gold-dash movers] HL fallback failed', hlErr);
      const prev = staleOk<MoversSnapshot>(key);
      if (prev) return { ...prev, error: String(err) };
      return { gainers: [], losers: [], error: String(err), fetchedAt: Date.now() };
    }
  }
}

/** Stocks movers via existing /api/markets/stocks. */
export async function fetchStockMovers(limit = 8): Promise<MoversSnapshot> {
  const key = `movers-stocks-${limit}`;
  const fresh = readCache<MoversSnapshot>(key);
  if (fresh && Date.now() - fresh.fetchedAt < TTL_MS) return fresh;
  try {
    const res = await fetch('/api/markets/stocks');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as {
      stocks?: Array<{ symbol?: string; name?: string; changePct?: number | null; price?: number }>;
      etf?: Array<{ symbol?: string; name?: string; changePct?: number | null; price?: number }>;
      indices?: Array<{ symbol?: string; name?: string; changePct?: number | null; price?: number }>;
      error?: string;
    };
    const pool = [...(data.stocks ?? []), ...(data.etf ?? []), ...(data.indices ?? [])];
    const ranked = pool
      .map((r) => ({
        symbol: (r.symbol ?? '').toUpperCase(),
        name: r.name ?? r.symbol ?? '',
        changePct: Number(r.changePct),
        price: Number(r.price) || 0,
      }))
      .filter((r) => r.symbol && Number.isFinite(r.changePct));
    if (ranked.length === 0) {
      const msg = data.error || 'stocks API returned no rows';
      console.error('[gold-dash movers] stocks empty', msg);
      return writeCache(key, { gainers: [], losers: [], error: msg, fetchedAt: Date.now() });
    }
    const gainers = [...ranked].sort((a, b) => b.changePct - a.changePct).slice(0, limit);
    const losers = [...ranked].sort((a, b) => a.changePct - b.changePct).slice(0, limit);
    return writeCache(key, { gainers, losers, error: null, fetchedAt: Date.now() });
  } catch (err) {
    console.error('[gold-dash movers] stocks failed', err);
    const prev = staleOk<MoversSnapshot>(key);
    if (prev) return { ...prev, error: String(err) };
    return { gainers: [], losers: [], error: String(err), fetchedAt: Date.now() };
  }
}

/** Commodity movers from HL ticker quotes (GOLD/SILVER/oil…). */
export async function fetchCommodityMovers(limit = 8): Promise<MoversSnapshot> {
  const key = `movers-cmdty-${limit}`;
  const fresh = readCache<MoversSnapshot>(key);
  if (fresh && Date.now() - fresh.fetchedAt < TTL_MS) return fresh;
  try {
    const { fetchHyperliquidTickerQuotes } = await import('@/tickerAssets');
    const cmdty = [
      'GOLD',
      'SILVER',
      'COPPER',
      'WTIOIL',
      'BRENTOIL',
      'NATGAS',
      'PLATINUM',
      'ALUMINIUM',
      'URANIUM',
    ] as const;
    const quotes = await fetchHyperliquidTickerQuotes(cmdty);
    const ranked = quotes
      .filter((q) => q.changePct != null)
      .map((q) => ({
        symbol: q.asset.toUpperCase(),
        name: q.asset.toUpperCase(),
        changePct: q.changePct as number,
        price: q.price,
      }));
    const gainers = [...ranked].sort((a, b) => b.changePct - a.changePct).slice(0, limit);
    const losers = [...ranked].sort((a, b) => a.changePct - b.changePct).slice(0, limit);
    return writeCache(key, { gainers, losers, error: null, fetchedAt: Date.now() });
  } catch (err) {
    console.error('[gold-dash movers] commodities failed', err);
    const prev = staleOk<MoversSnapshot>(key);
    if (prev) return { ...prev, error: String(err) };
    return { gainers: [], losers: [], error: String(err), fetchedAt: Date.now() };
  }
}

/** HL funding extremes via existing derivatives-analysis API. */
export async function fetchMarketFunding(limit = 5): Promise<MarketFundingSnapshot> {
  const key = `mkt-funding-${limit}`;
  const fresh = readCache<MarketFundingSnapshot>(key);
  if (fresh && Date.now() - fresh.fetchedAt < TTL_MS) return fresh;
  try {
    const { fetchDerivativesAnalysis } = await import('@/derivativesAnalysis');
    const snap = await fetchDerivativesAnalysis('1h');
    const hl = snap.rows
      .filter((r) => r.venue === 'hyperliquid' && r.fundingRate8h != null)
      .map((r) => ({
        asset: r.asset,
        fundingRate8h: r.fundingRate8h as number,
        markPrice: r.markPrice,
      }));
    const highest = [...hl].sort((a, b) => b.fundingRate8h - a.fundingRate8h).slice(0, limit);
    const lowest = [...hl].sort((a, b) => a.fundingRate8h - b.fundingRate8h).slice(0, limit);
    return writeCache(key, {
      highest,
      lowest,
      error: snap.errors.hyperliquid ?? null,
      fetchedAt: Date.now(),
    });
  } catch (err) {
    const prev = staleOk<MarketFundingSnapshot>(key);
    if (prev) return { ...prev, error: String(err) };
    return { highest: [], lowest: [], error: String(err), fetchedAt: Date.now() };
  }
}

/** OI for selected asset from derivatives-analysis (+ trends for 24h change when available). */
export async function fetchOpenInterest(asset: string): Promise<OpenInterestSnapshot> {
  const { normalizeHlAssetKey } = await import('@/tradeFeeFunding');
  const sym = normalizeHlAssetKey(asset) || 'BTC';
  const key = `oi-${sym}`;
  const fresh = readCache<OpenInterestSnapshot>(key);
  if (fresh && Date.now() - fresh.fetchedAt < TTL_MS) return fresh;
  try {
    const { fetchDerivativesAnalysis } = await import('@/derivativesAnalysis');
    const snap = await fetchDerivativesAnalysis('1h');
    const candidates = [sym, sym === 'WTIOIL' ? 'CL' : ''].filter(Boolean);
    const row =
      snap.rows.find(
        (r) =>
          r.venue === 'hyperliquid' &&
          candidates.some((c) => r.asset.toUpperCase() === c || normalizeHlAssetKey(r.asset) === c),
      ) ??
      snap.rows.find((r) =>
        candidates.some((c) => r.asset.toUpperCase() === c || normalizeHlAssetKey(r.asset) === c),
      );
    const assetKey = row?.asset ?? sym;
    const trendCandidates = [
      `hyperliquid:${assetKey}`,
      `binance:${assetKey}`,
      `bybit:${assetKey}`,
      `okx:${assetKey}`,
    ];
    let change: number | null = null;
    for (const tk of trendCandidates) {
      const pct = snap.trends?.[tk]?.openInterestUsd?.pct;
      if (typeof pct === 'number' && Number.isFinite(pct)) {
        change = pct;
        break;
      }
    }
    const oiUsd = row?.openInterestUsd ?? null;
    const mark = row?.markPrice ?? null;
    const oiCoins =
      oiUsd != null && mark != null && mark > 0 ? oiUsd / mark : null;
    if (oiUsd != null && Number.isFinite(oiUsd)) {
      const hist = oiSparkHistory.get(sym) ?? [];
      const next = [...hist, oiUsd].slice(-16);
      oiSparkHistory.set(sym, next);
    }
    const sparkUsd = oiSparkHistory.get(sym) ?? [];
    if (change == null && sparkUsd.length >= 2) {
      const first = sparkUsd[0]!;
      const last = sparkUsd[sparkUsd.length - 1]!;
      if (first > 0 && Number.isFinite(last)) {
        change = ((last - first) / first) * 100;
      }
    }
    const unavailable = !row || oiUsd == null;
    return writeCache(key, {
      asset: sym,
      openInterestUsd: oiUsd,
      openInterestCoins: oiCoins,
      markPrice: mark,
      changePct24h: typeof change === 'number' && Number.isFinite(change) ? change : null,
      sparkUsd,
      unavailable,
      error: unavailable ? null : null,
      fetchedAt: Date.now(),
    });
  } catch (err) {
    const prev = staleOk<OpenInterestSnapshot>(key);
    if (prev) return { ...prev, error: String(err) };
    return {
      asset: sym,
      openInterestUsd: null,
      openInterestCoins: null,
      markPrice: null,
      changePct24h: null,
      sparkUsd: [],
      unavailable: true,
      error: String(err),
      fetchedAt: Date.now(),
    };
  }
}

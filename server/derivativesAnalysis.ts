import {
  ANALYSIS_TOP_ASSETS,
  ANALYSIS_VENUES,
  type AnalysisInterval,
  type AnalysisMetricTrends,
  type AnalysisSnapshot,
  type AnalysisVenueId,
  type VenueAssetMetrics,
} from '../src/analysisTypes.ts';
import {
  buildAnalysisTrends,
  fetchAnalysisTrendBaselines,
  parseAnalysisInterval,
} from './analysisHistory.ts';

const HL_INFO = 'https://api.hyperliquid.xyz/info';
const BINANCE_FAPI = 'https://fapi.binance.com';
const BYBIT_API = 'https://api.bybit.com';
const OKX_API = 'https://www.okx.com';

const TOP_SET = new Set<string>(ANALYSIS_TOP_ASSETS);

type HlAssetCtx = {
  funding?: string;
  openInterest?: string;
  markPx?: string;
  midPx?: string;
  dayNtlVlm?: string;
};

function parseNum(raw: string | undefined | null): number | null {
  if (raw == null || raw === '') return null;
  const n = parseFloat(raw);
  return Number.isFinite(n) ? n : null;
}

function hlAssetFromCoin(coin: string): string {
  const base = coin.replace(/^xyz:/i, '').toUpperCase();
  return base === 'CL' ? 'WTIOIL' : base;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return (await res.json()) as T;
}

function ratioFromBuySell(buy: number | null, sell: number | null): number | null {
  if (buy == null || sell == null || sell <= 0) return null;
  return buy / sell;
}

async function fetchBybitLongShortRatios(): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  await Promise.all(
    ANALYSIS_TOP_ASSETS.map(async (asset) => {
      const symbol = `${asset}USDT`;
      try {
        const json = await fetchJson<{ result?: { list?: { buyRatio: string; sellRatio: string }[] } }>(
          `${BYBIT_API}/v5/market/account-ratio?category=linear&symbol=${symbol}&period=1h&limit=1`,
        );
        const row = json.result?.list?.[0];
        if (!row) return;
        const ratio = ratioFromBuySell(parseNum(row.buyRatio), parseNum(row.sellRatio));
        if (ratio != null) map.set(asset, ratio);
      } catch {
        /* symbol may not exist on Bybit */
      }
    }),
  );
  return map;
}

async function fetchOkxLongShortRatios(): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  await Promise.all(
    ANALYSIS_TOP_ASSETS.map(async (asset) => {
      const instId = `${asset}-USDT-SWAP`;
      try {
        const json = await fetchJson<{ data?: [string, string][] }>(
          `${OKX_API}/api/v5/rubik/stat/contracts/long-short-account-ratio-contract?instId=${encodeURIComponent(instId)}&period=1H`,
        );
        const latest = json.data?.[0];
        const ratio = latest ? parseNum(latest[1]) : null;
        if (ratio != null) map.set(asset, ratio);
      } catch {
        /* no USDT-SWAP on OKX */
      }
    }),
  );
  return map;
}

async function enrichLongShortRatios(rows: VenueAssetMetrics[]): Promise<void> {
  const [bybit, okx] = await Promise.all([fetchBybitLongShortRatios(), fetchOkxLongShortRatios()]);
  for (const row of rows) {
    if (row.venue === 'bybit') row.longShortRatio = bybit.get(row.asset) ?? row.longShortRatio;
    if (row.venue === 'okx') row.longShortRatio = okx.get(row.asset) ?? row.longShortRatio;
  }
}

async function fetchHyperliquidMetrics(): Promise<VenueAssetMetrics[]> {
  async function loadPack(dex?: string): Promise<VenueAssetMetrics[]> {
    const body = dex ? { type: 'metaAndAssetCtxs', dex } : { type: 'metaAndAssetCtxs' };
    const res = await fetch(HL_INFO, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`Hyperliquid: ${res.status}`);
    const data = (await res.json()) as [{ universe: { name: string }[] }, HlAssetCtx[]];
    if (!Array.isArray(data) || data.length < 2) return [];

    const [meta, ctxs] = data;
    const out: VenueAssetMetrics[] = [];
    meta.universe.forEach((u, i) => {
      const asset = hlAssetFromCoin(u.name);
      if (!TOP_SET.has(asset)) return;
      const ctx = ctxs[i];
      if (!ctx) return;
      const mark = parseNum(ctx.markPx ?? ctx.midPx);
      const fundingHourly = parseNum(ctx.funding);
      const oiBase = parseNum(ctx.openInterest);
      const vol = parseNum(ctx.dayNtlVlm);
      out.push({
        venue: 'hyperliquid',
        asset,
        markPrice: mark,
        fundingRate8h: fundingHourly != null ? fundingHourly * 8 : null,
        openInterestUsd: mark != null && oiBase != null ? oiBase * mark : null,
        volume24hUsd: vol,
        longShortRatio: null,
      });
    });
    return out;
  }

  const [main, xyz] = await Promise.all([loadPack(), loadPack('xyz')]);
  const byAsset = new Map<string, VenueAssetMetrics>();
  for (const row of [...main, ...xyz]) {
    const prev = byAsset.get(row.asset);
    if (!prev) {
      byAsset.set(row.asset, row);
      continue;
    }
    byAsset.set(row.asset, {
      ...prev,
      openInterestUsd: (prev.openInterestUsd ?? 0) + (row.openInterestUsd ?? 0),
      volume24hUsd: (prev.volume24hUsd ?? 0) + (row.volume24hUsd ?? 0),
      fundingRate8h: row.fundingRate8h ?? prev.fundingRate8h,
      markPrice: row.markPrice ?? prev.markPrice,
    });
  }
  return [...byAsset.values()];
}

type BinancePremium = {
  symbol: string;
  markPrice: string;
  lastFundingRate: string;
};

type BinanceOi = { symbol: string; openInterest: string };

type BinanceLsRatio = { symbol: string; longShortRatio: string };

async function fetchBinanceMetrics(): Promise<VenueAssetMetrics[]> {
  const [premium, tickers24h] = await Promise.all([
    fetchJson<BinancePremium[]>(`${BINANCE_FAPI}/fapi/v1/premiumIndex`),
    fetchJson<{ symbol: string; quoteVolume: string }[]>(`${BINANCE_FAPI}/fapi/v1/ticker/24hr`),
  ]);
  const bySymbol = new Map<string, BinancePremium>();
  for (const row of premium) {
    if (row.symbol.endsWith('USDT')) bySymbol.set(row.symbol, row);
  }
  const volBySymbol = new Map<string, number>();
  for (const row of tickers24h) {
    if (row.symbol.endsWith('USDT')) {
      const vol = parseNum(row.quoteVolume);
      if (vol != null) volBySymbol.set(row.symbol, vol);
    }
  }

  const tasks = ANALYSIS_TOP_ASSETS.map(async (asset) => {
    const symbol = `${asset}USDT`;
    const prem = bySymbol.get(symbol);
    if (!prem) return null;

    let oiUsd: number | null = null;
    let lsRatio: number | null = null;
    try {
      const [oi, ls] = await Promise.all([
        fetchJson<BinanceOi>(`${BINANCE_FAPI}/fapi/v1/openInterest?symbol=${symbol}`),
        fetchJson<BinanceLsRatio[]>(
          `${BINANCE_FAPI}/futures/data/globalLongShortAccountRatio?symbol=${symbol}&period=1h&limit=1`,
        ),
      ]);
      const mark = parseNum(prem.markPrice);
      const oiBase = parseNum(oi.openInterest);
      oiUsd = mark != null && oiBase != null ? oiBase * mark : null;
      lsRatio = parseNum(ls[0]?.longShortRatio);
    } catch {
      /* optional metrics */
    }

    const row: VenueAssetMetrics = {
      venue: 'binance',
      asset,
      markPrice: parseNum(prem.markPrice),
      fundingRate8h: parseNum(prem.lastFundingRate),
      openInterestUsd: oiUsd,
      volume24hUsd: volBySymbol.get(symbol) ?? null,
      longShortRatio: lsRatio,
    };
    return row;
  });

  const rows = await Promise.all(tasks);
  return rows.filter((row): row is VenueAssetMetrics => row != null);
}

type BybitTicker = {
  symbol: string;
  lastPrice: string;
  fundingRate: string;
  openInterest: string;
  turnover24h: string;
};

async function fetchBybitMetrics(): Promise<VenueAssetMetrics[]> {
  const json = await fetchJson<{ result?: { list?: BybitTicker[] } }>(
    `${BYBIT_API}/v5/market/tickers?category=linear`,
  );
  const out: VenueAssetMetrics[] = [];
  for (const row of json.result?.list ?? []) {
    if (!row.symbol.endsWith('USDT')) continue;
    const asset = row.symbol.replace(/USDT$/, '');
    if (!TOP_SET.has(asset)) continue;
    const mark = parseNum(row.lastPrice);
    const oiBase = parseNum(row.openInterest);
    out.push({
      venue: 'bybit',
      asset,
      markPrice: mark,
      fundingRate8h: parseNum(row.fundingRate),
      openInterestUsd: mark != null && oiBase != null ? oiBase * mark : null,
      volume24hUsd: parseNum(row.turnover24h),
      longShortRatio: null,
    });
  }
  return out;
}

type OkxTicker = {
  instId: string;
  last: string;
  fundingRate: string;
  openInterest: string;
  volCcy24h: string;
};

function okxAssetFromInstId(instId: string): string | null {
  const m = instId.match(/^([A-Z0-9]+)-USDT-SWAP$/);
  return m?.[1] ?? null;
}

async function fetchOkxMetrics(): Promise<VenueAssetMetrics[]> {
  const json = await fetchJson<{ data?: OkxTicker[] }>(
    `${OKX_API}/api/v5/market/tickers?instType=SWAP`,
  );
  const out: VenueAssetMetrics[] = [];
  for (const row of json.data ?? []) {
    const asset = okxAssetFromInstId(row.instId);
    if (!asset || !TOP_SET.has(asset)) continue;
    const mark = parseNum(row.last);
    const oiRaw = parseNum(row.openInterest);
    out.push({
      venue: 'okx',
      asset,
      markPrice: mark,
      fundingRate8h: parseNum(row.fundingRate),
      openInterestUsd: oiRaw,
      volume24hUsd: parseNum(row.volCcy24h),
      longShortRatio: null,
    });
  }
  return out;
}

const FETCHERS: Record<AnalysisVenueId, () => Promise<VenueAssetMetrics[]>> = {
  hyperliquid: fetchHyperliquidMetrics,
  binance: fetchBinanceMetrics,
  bybit: fetchBybitMetrics,
  okx: fetchOkxMetrics,
};

export async function fetchDerivativesAnalysisSnapshot(
  intervalInput?: AnalysisInterval | string | null,
): Promise<AnalysisSnapshot> {
  const interval = parseAnalysisInterval(intervalInput ?? '1h');
  const rows: VenueAssetMetrics[] = [];
  const errors: Partial<Record<AnalysisVenueId, string>> = {};

  await Promise.all(
    ANALYSIS_VENUES.map(async (venue) => {
      try {
        rows.push(...(await FETCHERS[venue]()));
      } catch (err) {
        errors[venue] = err instanceof Error ? err.message : `${venue}: error`;
      }
    }),
  );

  try {
    await enrichLongShortRatios(rows);
  } catch {
    /* L/S enrichment is optional */
  }

  let trends: AnalysisMetricTrends = {};
  try {
    const { baselines, currentVolume } = await fetchAnalysisTrendBaselines(interval);
    trends = buildAnalysisTrends(rows, baselines, currentVolume);
  } catch {
    /* trend baselines are optional */
  }

  return { rows, errors, fetchedAt: Date.now(), interval, trends };
}

import {
  type PerpFundingRatesMap,
  setPerpFundingRate,
} from './portfolioFundingUsdPerDay';

const HL_INFO = 'https://api.hyperliquid.xyz/info';

type HlCtx = { funding?: string };

async function postHl<T>(body: Record<string, unknown>): Promise<T> {
  const res = await fetch(HL_INFO, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Hyperliquid: ${res.status}`);
  return res.json() as Promise<T>;
}

function hlAssetFromCoin(coin: string): string {
  const cleaned = coin.replace(/^xyz:/i, '').toUpperCase();
  return cleaned === 'CL' ? 'WTIOIL' : cleaned;
}

async function loadHlRates(map: PerpFundingRatesMap, dex?: string): Promise<void> {
  const body = dex ? { type: 'metaAndAssetCtxs', dex } : { type: 'metaAndAssetCtxs' };
  const data = await postHl<[{ universe: { name: string }[] }, HlCtx[]]>(body);
  if (!Array.isArray(data) || data.length < 2) return;
  const [meta, ctxs] = data;
  meta.universe.forEach((u, i) => {
    const ctx = ctxs[i];
    if (!ctx?.funding) return;
    const rate = parseFloat(ctx.funding);
    if (!Number.isFinite(rate)) return;
    const asset = hlAssetFromCoin(u.name);
    setPerpFundingRate(map, 'hyperliquid', asset, rate, 'hourly', dex ?? 'main');
  });
}

async function loadAsterRates(map: PerpFundingRatesMap): Promise<void> {
  const res = await fetch('https://fapi.asterdex.com/fapi/v1/premiumIndex');
  if (!res.ok) return;
  const rows = (await res.json()) as { symbol: string; lastFundingRate?: string }[];
  for (const row of rows) {
    if (!row.symbol?.endsWith('USDT')) continue;
    const rate = parseFloat(row.lastFundingRate ?? '');
    if (!Number.isFinite(rate)) continue;
    const asset = row.symbol.replace(/USDT$/, '').toUpperCase();
    setPerpFundingRate(map, 'aster', asset, rate, '8h');
  }
}

let cache: { at: number; map: PerpFundingRatesMap } | null = null;
const CACHE_MS = 60_000;

export async function fetchPerpFundingRatesCached(force = false): Promise<PerpFundingRatesMap> {
  const now = Date.now();
  if (!force && cache && now - cache.at < CACHE_MS) return cache.map;
  const map: PerpFundingRatesMap = new Map();
  try {
    await Promise.all([loadHlRates(map), loadHlRates(map, 'xyz'), loadAsterRates(map)]);
  } catch {
    /* keep partial */
  }
  cache = { at: now, map };
  return map;
}

export function clearPerpFundingRatesCacheForTests(): void {
  cache = null;
}
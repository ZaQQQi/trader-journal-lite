import { fetchCryptoPrices } from '@/cryptoPrices';
import { postHyperliquidInfo } from '@/hyperliquidApi';

export type PriceRequest = { venue: string; asset: string };

const EXCHANGE_ALIASES: Record<string, string> = {
  binance: 'binance',
  bybit: 'bybit',
  okx: 'okx',
  bitget: 'bitget',
  hyperliquid: 'hyperliquid',
  hyper: 'hyperliquid',
  aster: 'aster',
  lighter: 'lighter',
  edgex: 'edgex',
  'apex protocol': 'apex',
  uniswap: 'uniswap',
};

export function parseExchangeName(venue: string): string {
  const name = (venue.split(' · ')[0] ?? venue).trim().toLowerCase();
  return EXCHANGE_ALIASES[name] ?? name;
}

/** UI label: «Hyperliquid · Hyperliquid» → «Hyperliquid» */
export function formatVenueDisplay(venue: string): string {
  const trimmed = venue.trim();
  if (!trimmed) return '';
  const parts = trimmed
    .split(/\s*[·•|]\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2 && parts[0].toLowerCase() === parts[1].toLowerCase()) {
    return parts[0];
  }
  if (parts.length >= 2) return `${parts[0]} · ${parts[1]}`;
  return trimmed;
}

export function normalizeAsset(asset: string): string {
  return asset
    .replace(/\s*\([^)]*\)\s*$/, '')
    .trim()
    .toUpperCase();
}

/** Журнальный тикер → символ на Hyperliquid xyz (HIP-3). */
const HYPERLIQUID_XYZ_ALIASES: Record<string, string> = {
  WTIOIL: 'CL',
  'НЕФТЬ WTI': 'CL',
  'Нефть WTI': 'CL',
  'НЕФТЬ BRENT': 'BRENTOIL',
  'Нефть Brent': 'BRENTOIL',
  XAU: 'GOLD',
  XAG: 'SILVER',
  XCU: 'COPPER',
  XPT: 'PLATINUM',
  'ПРИРОДНЫЙ ГАЗ': 'NATGAS',
  'Природный газ': 'NATGAS',
  АЛЮМИНИЙ: 'ALUMINIUM',
  Алюминий: 'ALUMINIUM',
  УРАН: 'URANIUM',
  Уран: 'URANIUM',
};

function hyperliquidXyzSymbol(asset: string): string {
  const base = normalizeAsset(asset);
  const mapped = HYPERLIQUID_XYZ_ALIASES[base] ?? base;
  return `xyz:${mapped}`;
}

export function livePriceKey(venue: string, asset: string): string {
  const exchange = parseExchangeName(venue);
  return `${exchange}:${normalizeAsset(asset)}`;
}

function toSymbolUsdt(asset: string): string {
  const base = normalizeAsset(asset);
  return base.endsWith('USDT') ? base : `${base}USDT`;
}

async function fetchHyperliquid(assets: Set<string>): Promise<Map<string, number>> {
  const out = new Map<string, number>();

  async function loadMids(dex?: string): Promise<Record<string, string>> {
    const body = dex ? { type: 'allMids', dex } : { type: 'allMids' };
    return postHyperliquidInfo<Record<string, string>>(body);
  }

  const [mainMids, xyzMids] = await Promise.all([loadMids(), loadMids('xyz')]);

  for (const asset of assets) {
    const sym = normalizeAsset(asset);
    const px = mainMids[sym] ?? xyzMids[hyperliquidXyzSymbol(sym)];
    if (px != null) out.set(sym, parseFloat(px));
  }
  return out;
}

async function fetchAster(assets: Set<string>): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const res = await fetch('https://fapi.asterdex.com/fapi/v1/premiumIndex');
  if (!res.ok) return out;
  const data = (await res.json()) as { symbol: string; markPrice: string }[];
  const wanted = new Set([...assets].map(toSymbolUsdt));
  for (const row of data) {
    if (!wanted.has(row.symbol)) continue;
    const asset = row.symbol.replace(/USDT$/, '');
    out.set(asset, parseFloat(row.markPrice));
  }
  return out;
}

async function fetchLighter(assets: Set<string>): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const res = await fetch(
    'https://mainnet.zklighter.elliot.ai/api/v1/orderBookDetails?filter=perp',
  );
  if (!res.ok) return out;
  const data = (await res.json()) as {
    order_book_details?: { symbol: string; mark_price?: string }[];
  };
  for (const row of data.order_book_details ?? []) {
    const asset = normalizeAsset(row.symbol);
    if (!assets.has(asset) || row.mark_price == null) continue;
    out.set(asset, parseFloat(row.mark_price));
  }
  return out;
}

async function fetchApex(assets: Set<string>): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const res = await fetch('https://omni.apex.exchange/api/v3/ticker');
  if (!res.ok) return out;
  const data = (await res.json()) as {
    data?: { symbol: string; markPrice: string }[];
  };
  const wanted = new Set([...assets].map(toSymbolUsdt));
  for (const row of data.data ?? []) {
    if (!wanted.has(row.symbol)) continue;
    const asset = row.symbol.replace(/USDT$/, '');
    out.set(asset, parseFloat(row.markPrice));
  }
  return out;
}

type EdgexMeta = { symbolToContractId: Map<string, string> };

let edgexMeta: EdgexMeta | null = null;

async function loadEdgexMeta(): Promise<EdgexMeta> {
  if (edgexMeta) return edgexMeta;
  const res = await fetch('https://edgex-prod-v2.edgex.exchange/api/v2/public/meta/getMetaData');
  if (!res.ok) return { symbolToContractId: new Map() };
  const json = (await res.json()) as {
    data?: {
      coinList?: { coinId: string | number; coinName: string }[];
      contractList?: { contractId: string; baseCoinId: string | number; enableDisplay?: boolean }[];
    };
  };
  const coinIdToName = new Map<string, string>();
  for (const coin of json.data?.coinList ?? []) {
    coinIdToName.set(String(coin.coinId), normalizeAsset(coin.coinName));
  }
  const symbolToContractId = new Map<string, string>();
  for (const c of json.data?.contractList ?? []) {
    if (c.enableDisplay === false) continue;
    const base = coinIdToName.get(String(c.baseCoinId));
    if (base && !symbolToContractId.has(base)) {
      symbolToContractId.set(base, c.contractId);
    }
  }
  edgexMeta = { symbolToContractId };
  return edgexMeta;
}

async function fetchEdgex(assets: Set<string>): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const meta = await loadEdgexMeta();
  await Promise.all(
    [...assets].map(async (asset) => {
      const contractId = meta.symbolToContractId.get(asset);
      if (!contractId) return;
      const res = await fetch(
        `https://edgex-prod-v2.edgex.exchange/api/v2/public/quote/getTicker?contractId=${contractId}`,
      );
      if (!res.ok) return;
      const json = (await res.json()) as {
        data?: { markPrice?: string; lastPrice?: string }[];
      };
      const row = json.data?.[0];
      const px = row?.markPrice ?? row?.lastPrice;
      if (px != null) out.set(asset, parseFloat(px));
    }),
  );
  return out;
}

type ExchangeFetcher = (assets: Set<string>) => Promise<Map<string, number>>;

const FETCHERS: Record<string, ExchangeFetcher> = {
  hyperliquid: fetchHyperliquid,
  aster: fetchAster,
  lighter: fetchLighter,
  apex: fetchApex,
  edgex: fetchEdgex,
};

export async function fetchExchangePrices(requests: PriceRequest[]): Promise<Map<string, number>> {
  const prices = new Map<string, number>();
  if (requests.length === 0) return prices;

  const byExchange = new Map<string, Set<string>>();
  const fallbackAssets = new Set<string>();

  for (const { venue, asset } of requests) {
    const sym = normalizeAsset(asset);
    if (!sym) continue;
    const exchange = parseExchangeName(venue);
    if (!venue.trim() || !FETCHERS[exchange]) {
      fallbackAssets.add(sym);
      continue;
    }
    if (!byExchange.has(exchange)) byExchange.set(exchange, new Set());
    byExchange.get(exchange)!.add(sym);
  }

  await Promise.all(
    [...byExchange.entries()].map(async ([exchange, assets]) => {
      const fetcher = FETCHERS[exchange];
      if (!fetcher) return;
      try {
        const map = await fetcher(assets);
        for (const [asset, price] of map) {
          prices.set(`${exchange}:${asset}`, price);
        }
      } catch {
        for (const asset of assets) fallbackAssets.add(asset);
      }
    }),
  );

  if (fallbackAssets.size > 0) {
    try {
      const cg = await fetchCryptoPrices([...fallbackAssets]);
      for (const [asset, price] of cg) {
        prices.set(`coingecko:${asset}`, price);
        if (
          ![...prices.keys()].some((k) => k.endsWith(`:${asset}`) && !k.startsWith('coingecko:'))
        ) {
          prices.set(asset, price);
        }
      }
    } catch {
      /* ignore */
    }
  }

  return prices;
}

export function lookupLivePrice(
  prices: Map<string, number>,
  venue: string,
  asset: string,
): number | undefined {
  const sym = normalizeAsset(asset);
  const exchange = parseExchangeName(venue);
  return (
    prices.get(livePriceKey(venue, sym)) ??
    (exchange ? prices.get(`${exchange}:${sym}`) : undefined) ??
    prices.get(`coingecko:${sym}`) ??
    prices.get(sym)
  );
}

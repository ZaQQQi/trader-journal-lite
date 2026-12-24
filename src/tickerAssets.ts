export const TICKER_VENUE = 'Hyperliquid · Hyperliquid';

export const TOP_TICKER_ASSETS = [
  'BTC',
  'ETH',
  'SOL',
  'HYPE',
  'XRP',
  'BNB',
  'DOGE',
  'AVAX',
  'LINK',
  'SILVER',
  'GOLD',
  'COPPER',
  'BRENTOIL',
  'WTIOIL',
] as const;

export type TickerQuote = {
  asset: string;
  price: number;
  changePct?: number;
};

const HL_INFO_URL = 'https://api.hyperliquid.xyz/info';

type HlAssetCtx = {
  midPx?: string;
  markPx?: string;
  prevDayPx?: string;
};

function calcDayChangePct(price: number, prevDayPx: number): number | undefined {
  if (!Number.isFinite(price) || !Number.isFinite(prevDayPx) || prevDayPx <= 0) return undefined;
  return ((price - prevDayPx) / prevDayPx) * 100;
}

function journalAssetFromHlCoin(coin: string): string {
  const base = coin.replace(/^xyz:/i, '').toUpperCase();
  return base === 'CL' ? 'WTIOIL' : base;
}

async function loadHlMetaAndCtxs(
  dex?: string,
): Promise<[{ universe: { name: string }[] }, HlAssetCtx[]] | null> {
  const body = dex ? { type: 'metaAndAssetCtxs', dex } : { type: 'metaAndAssetCtxs' };
  const res = await fetch(HL_INFO_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) return null;
  const data = await res.json();
  if (!Array.isArray(data) || data.length < 2) return null;
  return data as [{ universe: { name: string }[] }, HlAssetCtx[]];
}

/** Цены и дневное изменение % с Hyperliquid (mid vs prevDayPx). */
export async function fetchHyperliquidTickerQuotes(
  assets: readonly string[],
): Promise<TickerQuote[]> {
  const [main, xyz] = await Promise.all([loadHlMetaAndCtxs(), loadHlMetaAndCtxs('xyz')]);
  const byAsset = new Map<string, TickerQuote>();

  for (const pack of [main, xyz]) {
    if (!pack) continue;
    const [meta, ctxs] = pack;
    meta.universe.forEach((u, i) => {
      const ctx = ctxs[i];
      if (!ctx) return;
      const price = parseFloat(ctx.midPx ?? ctx.markPx ?? '0');
      if (!Number.isFinite(price) || price <= 0) return;
      const prevDayPx = parseFloat(ctx.prevDayPx ?? '0');
      const asset = journalAssetFromHlCoin(u.name);
      byAsset.set(asset, {
        asset,
        price,
        changePct: calcDayChangePct(price, prevDayPx),
      });
    });
  }

  return assets.flatMap((asset) => {
    const quote = byAsset.get(asset.toUpperCase());
    return quote ? [quote] : [];
  });
}

export function formatTickerChangePct(changePct: number): string {
  const sign = changePct >= 0 ? '+' : '';
  return (
    sign +
    changePct.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) +
    '%'
  );
}

export type TickerAsset = (typeof TOP_TICKER_ASSETS)[number];

export function formatTickerPrice(price: number): string {
  if (price >= 10_000) {
    return price.toLocaleString('en-US', { maximumFractionDigits: 0 });
  }
  if (price >= 100) {
    return price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  if (price >= 1) {
    return price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  }
  return price.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 6 });
}

import { apiGet, apiMutate } from '@/apiClient';
import type { PriceAlertAssetClass } from '@/priceAlertTypes';

export async function testTelegramBotApi(input: {
  botId?: string;
  botToken?: string;
  chatId?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const res = await apiMutate('/api/telegram-bot/test', JSON.stringify(input), 'POST');
  const data = (await res.json()) as { ok?: boolean; error?: string };
  if (!res.ok) {
    return { ok: false, error: data.error ?? `HTTP ${res.status}` };
  }
  return { ok: data.ok === true, error: data.error };
}

export async function fetchPriceAlertQuoteUsd(
  assetClass: PriceAlertAssetClass,
  quoteId: string,
  displaySymbol?: string,
): Promise<number | null> {
  const key = `${assetClass}:${quoteId}`;
  const batch = await fetchPriceAlertQuotesBatch([
    { key, assetClass, quoteId, displaySymbol },
  ]);
  return batch[key] ?? null;
}

export type PriceAlertQuoteRequest = {
  key: string;
  assetClass: PriceAlertAssetClass;
  quoteId: string;
  displaySymbol?: string;
};

/** Один запрос CoinGecko/Yahoo на все активы в таблице оповещений. */
export async function fetchPriceAlertQuotesBatch(
  items: PriceAlertQuoteRequest[],
): Promise<Record<string, number | null>> {
  if (items.length === 0) return {};
  const res = await apiMutate(
    '/api/price-alert-quotes-batch',
    JSON.stringify({ items }),
    'POST',
  );
  if (!res.ok) return {};
  const data = (await res.json()) as { prices?: Record<string, number | null> };
  const prices = data.prices ?? {};
  const out: Record<string, number | null> = {};
  for (const item of items) {
    const raw = prices[item.key];
    out[item.key] =
      typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
  }
  return out;
}

export type CryptoSearchCoin = {
  id: string;
  symbol: string;
  name: string;
  marketCapRank?: number | null;
};

export type StockSearchHit = {
  symbol: string;
  name: string;
  exchange?: string;
};

export async function searchCryptoForAlerts(query: string): Promise<CryptoSearchCoin[]> {
  const q = query.trim();
  if (!q) return [];
  const res = await apiGet(`/api/crypto/search?query=${encodeURIComponent(q)}`);
  if (!res.ok) return [];
  const data = (await res.json()) as { coins?: Array<Record<string, unknown>> };
  const coins = data.coins ?? [];
  return coins
    .map((c) => ({
      id: typeof c.id === 'string' ? c.id : '',
      symbol: typeof c.symbol === 'string' ? c.symbol.toUpperCase() : '',
      name: typeof c.name === 'string' ? c.name : '',
      marketCapRank:
        typeof c.market_cap_rank === 'number' && Number.isFinite(c.market_cap_rank)
          ? c.market_cap_rank
          : null,
    }))
    .filter((c) => c.id && c.symbol)
    .slice(0, 12);
}

export async function searchStockForAlerts(query: string): Promise<StockSearchHit[]> {
  const q = query.trim();
  if (!q) return [];
  const res = await apiGet(`/api/stock/search?query=${encodeURIComponent(q)}`);
  if (!res.ok) return [];
  const data = (await res.json()) as { quotes?: StockSearchHit[] };
  return Array.isArray(data.quotes) ? data.quotes.slice(0, 12) : [];
}

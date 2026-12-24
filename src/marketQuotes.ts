import type { CryptoMarketRow } from '@/marketTypes';

const COINGECKO_MARKETS_URL =
  'https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&sparkline=false';

type CoinGeckoMarket = {
  symbol?: string;
  name?: string;
  image?: string;
  current_price?: number;
  market_cap?: number;
  market_cap_rank?: number;
  total_volume?: number;
  price_change_percentage_24h?: number;
};

export async function fetchCryptoMarkets(limit = 100): Promise<CryptoMarketRow[]> {
  const res = await fetch(`${COINGECKO_MARKETS_URL}&per_page=${limit}&page=1`);
  if (!res.ok) {
    throw new Error(`CoinGecko HTTP ${res.status}`);
  }

  const data = (await res.json()) as CoinGeckoMarket[];
  return data
    .map((coin) => ({
      symbol: (coin.symbol ?? '').toUpperCase(),
      name: coin.name ?? coin.symbol ?? '—',
      rank: coin.market_cap_rank ?? 0,
      price: coin.current_price ?? 0,
      changePct24h: coin.price_change_percentage_24h ?? null,
      marketCap: coin.market_cap ?? null,
      volume24h: coin.total_volume ?? null,
      image: coin.image,
    }))
    .filter((row) => row.symbol && row.price > 0);
}

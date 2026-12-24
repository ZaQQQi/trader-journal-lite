const COINGECKO_PRICE =
  'https://api.coingecko.com/api/v3/simple/price?vs_currencies=usd&include_24hr_change=true';
const COINGECKO_SEARCH = 'https://api.coingecko.com/api/v3/search';

const FETCH_HEADERS = {
  Accept: 'application/json',
  'User-Agent': 'TraderJournal/3.1 (local)',
};

function parseIds(raw: string | null): string {
  return (raw ?? '')
    .split(',')
    .map((id) => id.trim().toLowerCase())
    .filter((id) => /^[a-z0-9-]{1,64}$/.test(id))
    .slice(0, 80)
    .join(',');
}

export async function fetchCoinGeckoPrices(
  idsQuery: string | null,
): Promise<Record<string, { usd?: number; usd_24h_change?: number }>> {
  const ids = parseIds(idsQuery);
  if (!ids) return {};
  const res = await fetch(`${COINGECKO_PRICE}&ids=${encodeURIComponent(ids)}`, {
    headers: FETCH_HEADERS,
  });
  if (!res.ok) {
    console.warn(`[cryptoQuotes] CoinGecko HTTP ${res.status} for ids=${ids}`);
    return {};
  }
  return (await res.json()) as Record<string, { usd?: number; usd_24h_change?: number }>;
}

export async function fetchCoinGeckoSearch(query: string): Promise<{ coins: unknown[] }> {
  const q = query.trim().slice(0, 80);
  if (!q) return { coins: [] };
  const res = await fetch(`${COINGECKO_SEARCH}?query=${encodeURIComponent(q)}`, {
    headers: FETCH_HEADERS,
  });
  if (!res.ok) {
    throw new Error(`CoinGecko HTTP ${res.status}`);
  }
  return (await res.json()) as { coins: unknown[] };
}

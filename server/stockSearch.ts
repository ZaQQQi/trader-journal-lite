const FETCH_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  Accept: 'application/json',
};

export type StockSearchHit = {
  symbol: string;
  name: string;
  exchange?: string;
};

export async function searchYahooSymbols(query: string): Promise<StockSearchHit[]> {
  const q = query.trim();
  if (q.length < 1) return [];

  const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=12&newsCount=0`;
  try {
    const res = await fetch(url, { headers: FETCH_HEADERS });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      quotes?: Array<{
        symbol?: string;
        shortname?: string;
        longname?: string;
        quoteType?: string;
        exchange?: string;
      }>;
    };
    const out: StockSearchHit[] = [];
    for (const row of data.quotes ?? []) {
      const symbol = typeof row.symbol === 'string' ? row.symbol.trim() : '';
      if (!symbol) continue;
      const quoteType = (row.quoteType ?? '').toUpperCase();
      if (quoteType && quoteType !== 'EQUITY' && quoteType !== 'ETF') continue;
      const name =
        (typeof row.longname === 'string' && row.longname.trim()) ||
        (typeof row.shortname === 'string' && row.shortname.trim()) ||
        symbol;
      out.push({
        symbol,
        name,
        exchange: typeof row.exchange === 'string' ? row.exchange : undefined,
      });
      if (out.length >= 12) break;
    }
    return out;
  } catch {
    return [];
  }
}

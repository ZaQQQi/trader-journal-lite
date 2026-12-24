import { toYahooSymbol } from './topStockSymbols.ts';

export type EarningsEvent = {
  symbol: string;
  at: string | null;
  epsEstimate: string;
};

const FETCH_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  Accept: 'application/json',
};

const CACHE_MS = 30 * 60 * 1000;
const MAX_SYMBOLS = 16;

const cache = new Map<string, { at: number; event: EarningsEvent | null }>();

function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value && typeof value === 'object' && 'raw' in value) {
    const raw = (value as { raw?: unknown }).raw;
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  }
  return null;
}

function asText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (value && typeof value === 'object' && 'fmt' in value) {
    const fmt = (value as { fmt?: unknown }).fmt;
    if (typeof fmt === 'string') return fmt.trim();
  }
  return '';
}

function parseEarningsPayload(symbol: string, json: unknown): EarningsEvent | null {
  const result = (json as { quoteSummary?: { result?: unknown[] } })?.quoteSummary?.result;
  const first = Array.isArray(result) ? result[0] : null;
  const calendar = first && typeof first === 'object' ? (first as { calendarEvents?: unknown }).calendarEvents : null;
  if (!calendar || typeof calendar !== 'object') return null;
  const earnings = (calendar as { earnings?: unknown }).earnings;
  if (!earnings || typeof earnings !== 'object') return null;
  const dates = (earnings as { earningsDate?: unknown }).earningsDate;
  const dateItems = Array.isArray(dates) ? dates : [];
  let at: string | null = null;
  for (const item of dateItems) {
    const ts = asNumber(item);
    if (ts != null && ts > 0) {
      at = new Date(ts * 1000).toISOString();
      break;
    }
  }
  const eps = asText((earnings as { earningsAverage?: unknown }).earningsAverage);
  if (!at && !eps) return null;
  return { symbol, at, epsEstimate: eps };
}

async function fetchOne(symbol: string): Promise<EarningsEvent | null> {
  const yahoo = toYahooSymbol(symbol);
  const cached = cache.get(yahoo);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.event;

  const hosts = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com'];
  let event: EarningsEvent | null = null;
  for (const host of hosts) {
    try {
      const url = `${host}/v10/finance/quoteSummary/${encodeURIComponent(yahoo)}?modules=calendarEvents`;
      const res = await fetch(url, { headers: FETCH_HEADERS, signal: AbortSignal.timeout(10_000) });
      if (!res.ok) continue;
      event = parseEarningsPayload(symbol.toUpperCase(), await res.json());
      break;
    } catch {
      /* try next host */
    }
  }
  cache.set(yahoo, { at: Date.now(), event });
  return event;
}

export async function fetchEarningsCalendar(symbols: string[]): Promise<{
  events: EarningsEvent[];
  error?: string;
}> {
  const unique = [...new Set(symbols.map((s) => s.trim().toUpperCase()).filter(Boolean))].slice(0, MAX_SYMBOLS);
  const events: EarningsEvent[] = [];
  let error: string | undefined;
  for (const symbol of unique) {
    try {
      const row = await fetchOne(symbol);
      if (row) events.push(row);
    } catch (err) {
      error = err instanceof Error ? err.message : 'earnings fetch failed';
    }
  }
  events.sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''));
  return { events, error };
}

export { parseEarningsPayload };

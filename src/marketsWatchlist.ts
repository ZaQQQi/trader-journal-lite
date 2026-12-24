import { cryptoToTv, equityToTv, etfToTv, indexToTv } from '@/chartTvSymbol';
import {
  loadMultiChartsLocal,
  saveMultiCharts,
  type MultiChartSettings,
} from '@/multiChartsStorage';
import { navigateAppView } from '@/appNavigation';

export const MARKETS_WATCHLIST_KEY = 'trade-journal:markets-watchlist:v1';

export type WatchlistEntry = {
  symbol: string;
  kind: 'crypto' | 'stock' | 'etf' | 'index';
};

function normalizeEntry(raw: unknown): WatchlistEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Partial<WatchlistEntry>;
  if (typeof item.symbol !== 'string' || !item.symbol.trim()) return null;
  const kind =
    item.kind === 'stock' || item.kind === 'etf' || item.kind === 'index' ? item.kind : 'crypto';
  return { symbol: item.symbol.trim().toUpperCase(), kind };
}

export function loadMarketsWatchlist(): WatchlistEntry[] {
  try {
    const raw = localStorage.getItem(MARKETS_WATCHLIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown[];
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalizeEntry).filter((item): item is WatchlistEntry => item != null);
  } catch {
    return [];
  }
}

function persistWatchlist(entries: WatchlistEntry[]): WatchlistEntry[] {
  localStorage.setItem(MARKETS_WATCHLIST_KEY, JSON.stringify(entries));
  window.dispatchEvent(new CustomEvent('markets-watchlist-changed'));
  return entries;
}

export function isInWatchlist(symbol: string, kind: WatchlistEntry['kind']): boolean {
  const key = `${kind}:${symbol.trim().toUpperCase()}`;
  return loadMarketsWatchlist().some((e) => `${e.kind}:${e.symbol}` === key);
}

export function toggleWatchlistSymbol(
  symbol: string,
  kind: WatchlistEntry['kind'],
): WatchlistEntry[] {
  const normalized = symbol.trim().toUpperCase();
  const key = `${kind}:${normalized}`;
  const current = loadMarketsWatchlist();
  const exists = current.some((e) => `${e.kind}:${e.symbol}` === key);
  const next = exists
    ? current.filter((e) => `${e.kind}:${e.symbol}` !== key)
    : [{ symbol: normalized, kind }, ...current].slice(0, 24);
  return persistWatchlist(next);
}

function entryToTvSymbol(entry: WatchlistEntry): string {
  switch (entry.kind) {
    case 'crypto':
      return cryptoToTv(entry.symbol);
    case 'etf':
      return etfToTv(entry.symbol);
    case 'index':
      return indexToTv(entry.symbol);
    default:
      return equityToTv(entry.symbol);
  }
}

export function openWatchlistInMultiCharts(entries: WatchlistEntry[]): void {
  if (entries.length === 0) return;
  const current = loadMultiChartsLocal();
  const symbols = [...current.symbols];
  const tvSymbols = entries.map(entryToTvSymbol);
  for (let i = 0; i < current.chartCount; i++) {
    symbols[i] = tvSymbols[i] ?? symbols[i];
  }
  const next: MultiChartSettings = { ...current, symbols };
  saveMultiCharts(next);
  navigateAppView('multiCharts');
}

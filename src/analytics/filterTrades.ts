import { formatVenueDisplay } from '@/exchangePrices';
import type { Trade } from '@/types';
import type { AnalyticsFilters, AnalyticsRangeId, VenueFilterOption } from '@/analytics/types';
import { closedTradeTimeMs, parseTradeTimeMs } from '@/analytics/tradeTime';
import {
  matchesWalletFilter,
  resolveTradeWalletAddress,
  WALLET_FILTER_NONE,
} from '@/tradeTableWalletFilter';
import type { TradeWalletResolveContext } from '@/tradeTableWalletFilter';

const DAY_MS = 24 * 60 * 60 * 1000;

export function rangeStartMs(range: AnalyticsRangeId, nowMs = Date.now()): number | null {
  switch (range) {
    case '7d':
      return nowMs - 7 * DAY_MS;
    case '30d':
      return nowMs - 30 * DAY_MS;
    case '90d':
      return nowMs - 90 * DAY_MS;
    case '180d':
      return nowMs - 180 * DAY_MS;
    case 'ytd': {
      const d = new Date(nowMs);
      return new Date(d.getFullYear(), 0, 1).getTime();
    }
    case 'all':
      return null;
    default:
      return null;
  }
}

function normalizeFilterToken(value: string | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

export function tradeVenueKey(trade: Trade): string {
  return (trade.venue || trade.dex || '').trim() || '—';
}

export function matchesVenue(trade: Trade, venueFilter: string): boolean {
  const want = normalizeFilterToken(venueFilter);
  if (!want || want === 'all') return true;
  const venue = normalizeFilterToken(trade.venue);
  const dex = normalizeFilterToken(trade.dex);
  const key = tradeVenueKey(trade);
  const displayWant = normalizeFilterToken(formatVenueDisplay(venueFilter));
  const displayKey = normalizeFilterToken(formatVenueDisplay(key));
  if (displayWant && displayKey === displayWant) return true;
  return venue === want || dex === want || venue.includes(want) || dex.includes(want);
}

export function matchesWallet(
  trade: Trade,
  walletFilter: string | undefined,
  ctx: TradeWalletResolveContext = {},
): boolean {
  const want = (walletFilter ?? 'all').trim();
  if (!want || want === 'all') return true;
  if (want === WALLET_FILTER_NONE) return resolveTradeWalletAddress(trade, ctx) == null;
  return matchesWalletFilter(trade, want, ctx);
}

export function matchesAsset(trade: Trade, assetFilter: string): boolean {
  const want = normalizeFilterToken(assetFilter);
  if (!want || want === 'all') return true;
  return normalizeFilterToken(trade.asset) === want;
}

/**
 * Filter trades for analytics. Open positions keep entryDate for venue/asset
 * filters; period filter uses exitDate when closed, else entryDate.
 */
export function filterTradesForAnalytics(
  trades: Trade[],
  filters: AnalyticsFilters,
  nowMs = Date.now(),
  walletCtx: TradeWalletResolveContext = {},
): Trade[] {
  const from =
    filters.fromMs != null
      ? filters.fromMs
      : rangeStartMs(filters.range, nowMs);
  const to = filters.toMs ?? nowMs;

  return trades.filter((trade) => {
    if (!matchesVenue(trade, filters.venue)) return false;
    if (!matchesAsset(trade, filters.asset)) return false;
    if (!matchesWallet(trade, filters.wallet, walletCtx)) return false;

    if (from == null && filters.toMs == null) return true;

    const timeMs =
      trade.exitPrice != null ? closedTradeTimeMs(trade) : parseTradeTimeMs(trade.entryDate);
    if (!Number.isFinite(timeMs)) return false;
    if (from != null && timeMs < from) return false;
    if (timeMs > to) return false;
    return true;
  });
}

export function listVenueOptions(trades: Trade[]): string[] {
  const set = new Set<string>();
  for (const trade of trades) {
    const key = tradeVenueKey(trade);
    if (key !== '—') set.add(key);
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}

export function listAssetOptions(trades: Trade[]): string[] {
  const set = new Set<string>();
  for (const trade of trades) {
    const a = trade.asset?.trim();
    if (a) set.add(a);
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}

/** Venue dropdown: collapsed labels, deduped display (values stay raw venue keys). */
export function listVenueFilterOptions(trades: Trade[]): VenueFilterOption[] {
  const raw = listVenueOptions(trades);
  const seen = new Set<string>();
  const out: VenueFilterOption[] = [];
  for (const value of raw) {
    const label = formatVenueDisplay(value) || value;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ value, label });
  }
  return out.sort((a, b) => a.label.localeCompare(b.label));
}

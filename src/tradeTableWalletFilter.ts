import { isAsterTrade } from '@/asterFills';
import { formatVenueDisplay } from '@/exchangePrices';
import { findMyWalletNameByAddress, normalizeAddress } from '@/lite/walletLabels';
import { shortHyperWalletAddress, type HyperliquidSyncWallet } from '@/hyperliquidSyncWallets';
import type { MyWalletEntry } from '@/myWalletTypes';
import {
  getTradePnl,
  isPerpTrade,
  isSpotTrade,
  isTradeClosed,
  isTradeOpen,
  type InstrumentType,
  type Market,
  type Trade,
} from '@/types';

/** «Все · Кошелёк» */
export const WALLET_FILTER_ALL = '';
/** Сделки без привязанного кошелька */
export const WALLET_FILTER_NONE = '__none__';

export const TRADE_TABLE_WALLET_FILTER_KEY = 'trade-journal:trade-table-wallet-filter:v1';

export type TradeWalletFilterOption = {
  /** Normalized address, WALLET_FILTER_NONE, or WALLET_FILTER_ALL (not listed). */
  value: string;
  label: string;
};

export type TradeWalletResolveContext = {
  /** Connected DEX Aster user — used when Aster trades lack `walletAddress`. */
  asterUserAddress?: string | null;
  myWallets?: MyWalletEntry[];
  syncWallets?: HyperliquidSyncWallet[];
};

/**
 * Resolve the wallet key for a journal trade.
 * Hyperliquid: `trade.walletAddress`.
 * Aster: `walletAddress` or Connected DEX Aster user when trade is Aster.
 * Manual / unknown without address → null («Без кошелька»).
 * Does not consult hyperliquid-saved-wallets (observed/whales).
 */
export function resolveTradeWalletAddress(
  trade: Trade,
  ctx: TradeWalletResolveContext = {},
): string | null {
  const direct = trade.walletAddress?.trim();
  if (direct) return normalizeAddress(direct);

  if (isAsterTrade(trade)) {
    const aster = ctx.asterUserAddress?.trim();
    if (aster) return normalizeAddress(aster);
  }

  return null;
}

export function matchesWalletFilter(
  trade: Trade,
  walletFilter: string,
  ctx: TradeWalletResolveContext = {},
): boolean {
  const want = (walletFilter ?? '').trim();
  if (!want || want === WALLET_FILTER_ALL) return true;

  const resolved = resolveTradeWalletAddress(trade, ctx);
  if (want === WALLET_FILTER_NONE) return resolved == null;
  if (resolved == null) return false;
  return resolved === normalizeAddress(want);
}

export function filterTradesByWallet(
  trades: Trade[],
  walletFilter: string,
  ctx: TradeWalletResolveContext = {},
): Trade[] {
  if (!walletFilter || walletFilter === WALLET_FILTER_ALL) return trades;
  return trades.filter((trade) => matchesWalletFilter(trade, walletFilter, ctx));
}

/** Table filters that also scope closed-stats (status tab is separate). */
export type TradeTableSelectionFilters = {
  walletFilter: string;
  instrumentFilter: 'all' | InstrumentType;
  marketFilter: Market | '';
  assetFilter: string;
  venueFilter: string;
};

export const DEFAULT_TRADE_TABLE_SELECTION_FILTERS: TradeTableSelectionFilters = {
  walletFilter: WALLET_FILTER_ALL,
  instrumentFilter: 'all',
  marketFilter: '',
  assetFilter: '',
  venueFilter: '',
};

/**
 * Apply wallet + instrument + market + asset + venue (no open/closed tab).
 * Used by the trades table and by «Статистика закрытых».
 */
export function applyTradeTableSelectionFilters(
  trades: Trade[],
  filters: TradeTableSelectionFilters,
  ctx: TradeWalletResolveContext = {},
): Trade[] {
  let list = filterTradesByWallet(trades, filters.walletFilter, ctx);
  if (filters.instrumentFilter === 'perp') list = list.filter(isPerpTrade);
  else if (filters.instrumentFilter === 'spot') list = list.filter(isSpotTrade);
  if (filters.marketFilter) list = list.filter((t) => t.market === filters.marketFilter);
  if (filters.assetFilter) list = list.filter((t) => t.asset === filters.assetFilter);
  if (filters.venueFilter) {
    list = list.filter((t) => (t.venue || t.dex || '') === filters.venueFilter);
  }
  return list;
}

export function countTradesByStatus(trades: Trade[]): {
  open: number;
  closed: number;
  all: number;
} {
  let open = 0;
  let closed = 0;
  for (const trade of trades) {
    if (isTradeOpen(trade)) open += 1;
    else if (isTradeClosed(trade)) closed += 1;
  }
  return { open, closed, all: trades.length };
}

export type TradePnlMeta = {
  marginUsed?: number;
  unrealizedPnl?: number;
};

export function sumTradesPnl(
  trades: Trade[],
  prices?: Map<string, number>,
  metaMap?: Map<string, TradePnlMeta>,
): number {
  let total = 0;
  for (const trade of trades) {
    const meta = metaMap?.get(trade.id);
    total += getTradePnl(trade, prices, {
      marginUsed: meta?.marginUsed,
      unrealizedPnl: meta?.unrealizedPnl,
    }).pnl;
  }
  return total;
}

function venueHintForAddress(
  address: string,
  sampleVenue: string,
  syncWallets: HyperliquidSyncWallet[],
): string {
  const sync = syncWallets.find((w) => normalizeAddress(w.address) === address);
  if (sync) {
    const formatted = formatVenueDisplay(sampleVenue || 'Hyperliquid');
    return formatted || 'Hyperliquid';
  }
  if (sampleVenue.trim()) return formatVenueDisplay(sampleVenue) || sampleVenue.trim();
  return '—';
}

function syncWalletName(
  address: string,
  syncWallets: HyperliquidSyncWallet[],
): string | undefined {
  const hit = syncWallets.find((w) => normalizeAddress(w.address) === address);
  const name = hit?.name?.trim();
  if (!name) return undefined;
  // Ignore auto-generated short-address names — prefer venue · short form.
  if (name === shortHyperWalletAddress(address)) return undefined;
  return name;
}

/**
 * Human-readable wallet label for filter/column.
 * Prefer My Wallets name; then Connected DEX sync name; else venue · 0x12…ab34.
 * Never uses hyperliquid-saved-wallets.
 */
export function formatTradeWalletLabel(
  address: string,
  sampleVenue: string,
  ctx: TradeWalletResolveContext = {},
): string {
  const key = normalizeAddress(address);
  const myWallets = ctx.myWallets ?? [];
  const syncWallets = ctx.syncWallets ?? [];

  const fromMy = findMyWalletNameByAddress(myWallets, key);
  if (fromMy) return fromMy;

  const fromSync = syncWalletName(key, syncWallets);
  if (fromSync) return fromSync;

  const venue = venueHintForAddress(key, sampleVenue, syncWallets);
  return `${venue} · ${shortHyperWalletAddress(key)}`;
}

export function formatTradeWalletLabelForTrade(
  trade: Trade,
  ctx: TradeWalletResolveContext = {},
  noWalletLabel = 'Без кошелька',
): string {
  const address = resolveTradeWalletAddress(trade, ctx);
  if (!address) return noWalletLabel;
  return formatTradeWalletLabel(address, trade.venue || trade.dex || '', ctx);
}

/**
 * Dropdown options: only wallets that appear in trades (+ «Без кошелька» when needed).
 */
export function listTradeWalletFilterOptions(
  trades: Trade[],
  ctx: TradeWalletResolveContext = {},
  noWalletLabel = 'Без кошелька',
): TradeWalletFilterOption[] {
  const syncWallets = ctx.syncWallets ?? [];
  const byAddress = new Map<string, string>(); // address → sample venue
  let hasNone = false;

  for (const trade of trades) {
    const address = resolveTradeWalletAddress(trade, ctx);
    if (!address) {
      hasNone = true;
      continue;
    }
    if (!byAddress.has(address)) {
      byAddress.set(address, trade.venue || trade.dex || '');
    }
  }

  const options: TradeWalletFilterOption[] = [...byAddress.entries()]
    .map(([address, venue]) => ({
      value: address,
      label: formatTradeWalletLabel(address, venue, { ...ctx, syncWallets }),
    }))
    .sort((a, b) => a.label.localeCompare(b.label, 'ru'));

  if (hasNone) {
    options.push({ value: WALLET_FILTER_NONE, label: noWalletLabel });
  }

  return options;
}

export function loadTradeTableWalletFilter(): string {
  try {
    const raw = localStorage.getItem(TRADE_TABLE_WALLET_FILTER_KEY);
    if (raw == null || raw === '') return WALLET_FILTER_ALL;
    const parsed = JSON.parse(raw) as { walletFilter?: unknown };
    if (parsed && typeof parsed.walletFilter === 'string') {
      return parsed.walletFilter;
    }
  } catch {
    /* ignore */
  }
  return WALLET_FILTER_ALL;
}

export function saveTradeTableWalletFilter(walletFilter: string): void {
  try {
    localStorage.setItem(
      TRADE_TABLE_WALLET_FILTER_KEY,
      JSON.stringify({ walletFilter: walletFilter || WALLET_FILTER_ALL }),
    );
  } catch {
    /* ignore quota / private mode */
  }
}

/** Drop stale selection when the wallet no longer appears in options. */
export function sanitizeWalletFilter(
  walletFilter: string,
  options: TradeWalletFilterOption[],
): string {
  if (!walletFilter || walletFilter === WALLET_FILTER_ALL) return WALLET_FILTER_ALL;
  if (options.some((opt) => opt.value === walletFilter)) return walletFilter;
  return WALLET_FILTER_ALL;
}

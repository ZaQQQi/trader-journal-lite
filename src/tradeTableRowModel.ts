import {
  type Trade,
  MARKET_LABELS,
  INSTRUMENT_LABELS,
  isTradeClosed,
  isTradeOpen,
  isPerpTrade,
  isSpotTrade,
  tradeSupportsLivePrice,
  getTradePnl,
  formatMoney,
  formatPct,
  formatDate,
  formatPrice,
  resolveTradeNotional,
  formatSizeInput,
  quoteUnitLabel,
} from '@/types';
import { resolveTradeMarket, marketLabelClass } from '@/inferAssetMarket';
import { lookupLivePrice, parseExchangeName, formatVenueDisplay } from '@/exchangePrices';
import { legCount } from '@/tradeAveraging';
import type { DexPositionMeta } from '@/dexPositionMeta';

export type TradeRowData = {
  trade: Trade;
  venue: string;
  venueLabel: string;
  open: boolean;
  closed: boolean;
  live: boolean;
  perp: boolean;
  posMeta?: DexPositionMeta;
  pnl: number;
  pnlPct: number;
  pnlColor: string;
  pnlLabel: string;
  pnlPctLabel: string;
  marketLabel: string;
  marketClass: string;
  instrumentBadge: string | null;
  instrumentBadgeClass: string;
  leverageLabel: string | null;
  legCount: number;
  sideBadge: 'Long' | 'Short' | null;
  entryDateLabel: string;
  entryPriceLabel: string;
  exitBlock: 'closed' | 'live' | 'open';
  exitDateLabel: string;
  exitPriceLabel: string;
  exitLiveExchange: string;
  sizeLabel: string;
  note: string | undefined;
};

function resolveTradeLeverage(trade: Trade, posMeta?: DexPositionMeta): number | undefined {
  if (isSpotTrade(trade)) return undefined;
  const direct = posMeta?.leverage ?? trade.leverage;
  if (direct != null && direct > 0) return direct;
  const margin = posMeta?.marginUsed ?? trade.margin;
  const notional = resolveTradeNotional(trade);
  if (margin != null && margin > 0 && notional != null && notional.positionValue > 0) {
    return Math.round((notional.positionValue / margin) * 10) / 10;
  }
  return undefined;
}

function formatSize(trade: Trade): string {
  const parts: string[] = [];
  const notional = resolveTradeNotional(trade);
  if (notional != null && notional.size > 0) {
    parts.push(`${formatSizeInput(notional.size)} ${trade.asset}`);
  } else if (trade.size > 0) {
    parts.push(`${trade.size.toLocaleString('ru-RU')} ${trade.asset}`);
  }
  if (notional != null && notional.positionValue > 0) {
    parts.push(
      `${notional.positionValue.toLocaleString('ru-RU')} ${quoteUnitLabel(trade.quoteUnit)}`,
    );
  }
  return parts.join(' · ') || '—';
}

function formatLeverageLabel(leverage?: number): string | null {
  if (leverage == null || leverage <= 0) return null;
  return Number.isInteger(leverage)
    ? `${leverage}x`
    : `${leverage.toLocaleString('ru-RU', { maximumFractionDigits: 1 })}x`;
}

function markPriceFromWalletMeta(trade: Trade, posMeta?: DexPositionMeta): number | undefined {
  if (posMeta?.unrealizedPnl == null) return undefined;
  const entry = posMeta.entryPrice ?? trade.entryPrice;
  const notional = resolveTradeNotional(trade);
  const size = notional?.size ?? trade.size;
  if (size <= 0 || !Number.isFinite(entry)) return undefined;
  const side = trade.side ?? 'long';
  const mark =
    side === 'long'
      ? entry + posMeta.unrealizedPnl / size
      : entry - posMeta.unrealizedPnl / size;
  return Number.isFinite(mark) && mark > 0 ? mark : undefined;
}

export function buildTradeRowData(
  trade: Trade,
  prices: Map<string, number>,
  posMeta?: DexPositionMeta,
): TradeRowData {
  const venue = trade.venue || trade.dex || '';
  const open = isTradeOpen(trade);
  const closed = isTradeClosed(trade);
  const perp = isPerpTrade(trade);
  const walletMark = markPriceFromWalletMeta(trade, posMeta);
  const feedPrice =
    tradeSupportsLivePrice(trade) && !closed
      ? lookupLivePrice(prices, venue, trade.asset)
      : undefined;
  const currentPrice = feedPrice ?? walletMark;
  const {
    pnl,
    pnlPct,
    closed: pnlClosed,
    live,
  } = getTradePnl(trade, prices, {
    marginUsed: posMeta?.marginUsed,
    unrealizedPnl: posMeta?.unrealizedPnl,
    markPrice: walletMark ?? feedPrice,
  });
  const pnlColor = !pnlClosed && !live ? 'text-ink-500' : pnl >= 0 ? 'text-success' : 'text-danger';
  const exchange = parseExchangeName(venue);
  const leverage = resolveTradeLeverage(trade, posMeta);
  const legs = legCount(trade);

  let exitBlock: TradeRowData['exitBlock'] = 'open';
  if (trade.exitDate) exitBlock = 'closed';
  else if (live) exitBlock = 'live';

  let instrumentBadge: string | null = null;
  let instrumentBadgeClass = '';
  if (isSpotTrade(trade)) {
    instrumentBadge = INSTRUMENT_LABELS.spot;
    instrumentBadgeClass = 'bg-violet-500/15 text-violet-400';
  } else if (isPerpTrade(trade)) {
    // HIP-3 / xyz (stocks, commodities) also get an explicit Perp badge.
    instrumentBadge = INSTRUMENT_LABELS.perp;
    instrumentBadgeClass = 'bg-cyan-500/15 text-cyan-400';
  }

  const tradeMarket = resolveTradeMarket(trade);

  return {
    trade,
    venue,
    venueLabel: venue ? formatVenueDisplay(venue) : '',
    open,
    closed,
    live,
    perp,
    posMeta,
    pnl,
    pnlPct,
    pnlColor,
    pnlLabel: pnlClosed || live ? formatMoney(pnl) : '—',
    pnlPctLabel: pnlClosed || live ? formatPct(pnlPct) : '—',
    marketLabel: MARKET_LABELS[tradeMarket],
    marketClass: marketLabelClass(tradeMarket),
    instrumentBadge,
    instrumentBadgeClass,
    leverageLabel: formatLeverageLabel(leverage),
    legCount: legs,
    sideBadge: isPerpTrade(trade) ? (trade.side === 'short' ? 'Short' : 'Long') : null,
    entryDateLabel: formatDate(trade.entryDate),
    entryPriceLabel: `$${trade.entryPrice.toLocaleString('ru-RU')}`,
    exitBlock,
    exitDateLabel: trade.exitDate ? formatDate(trade.exitDate) : '',
    exitPriceLabel: trade.exitDate
      ? `$${(trade.exitPrice ?? 0).toLocaleString('ru-RU')}`
      : currentPrice != null
        ? `$${currentPrice.toLocaleString('ru-RU')}`
        : '',
    exitLiveExchange: exchange || 'market',
    sizeLabel: formatSize(trade),
    note: trade.note,
  };
}

function rowDataEqual(a: TradeRowData, b: TradeRowData): boolean {
  return (
    a.trade === b.trade &&
    a.pnl === b.pnl &&
    a.pnlPct === b.pnlPct &&
    a.live === b.live &&
    a.closed === b.closed &&
    a.exitBlock === b.exitBlock &&
    a.exitPriceLabel === b.exitPriceLabel &&
    a.pnlLabel === b.pnlLabel &&
    a.pnlPctLabel === b.pnlPctLabel &&
    a.posMeta === b.posMeta &&
    a.leverageLabel === b.leverageLabel &&
    a.sizeLabel === b.sizeLabel
  );
}

export function buildStableTradeRows(
  trades: Trade[],
  prices: Map<string, number>,
  metaMap: Map<string, DexPositionMeta>,
  cache: Map<string, TradeRowData>,
): TradeRowData[] {
  const nextCache = new Map<string, TradeRowData>();
  const rows: TradeRowData[] = [];

  for (const trade of trades) {
    const computed = buildTradeRowData(trade, prices, metaMap.get(trade.id));
    const prev = cache.get(trade.id);
    const stable = prev && rowDataEqual(prev, computed) ? prev : computed;
    nextCache.set(trade.id, stable);
    rows.push(stable);
  }

  cache.clear();
  for (const [id, row] of nextCache) cache.set(id, row);
  return rows;
}

export function fundingColor(n: number | undefined): string {
  if (n == null || n === 0) return 'text-ink-500';
  return n > 0 ? 'text-success' : 'text-danger';
}

export function formatFundingLabel(n: number | undefined): string {
  return n != null ? formatMoney(n) : '—';
}

export function formatLiqLabel(meta?: DexPositionMeta): string {
  if (meta?.liquidationPrice != null) return formatPrice(meta.liquidationPrice);
  return '';
}

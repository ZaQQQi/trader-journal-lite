export type Market = 'crypto' | 'stocks' | 'commodities';

export type QuoteUnit = 'usd' | 'usdt' | 'usdc';

export type TradeSide = 'long' | 'short';

/** Perp или Spot — актуально для крипто на DEX (Hyperliquid и др.). */
export type InstrumentType = 'perp' | 'spot';

/** Pre-trade emotion (journal psychology). */
export type TradeEmotion =
  | 'calm'
  | 'fear'
  | 'greed'
  | 'fomo'
  | 'revenge'
  | 'fatigue'
  | 'confidence';

export const TRADE_EMOTIONS: readonly TradeEmotion[] = [
  'calm',
  'fear',
  'greed',
  'fomo',
  'revenge',
  'fatigue',
  'confidence',
] as const;

export type TradeChecklistItem = {
  id: string;
  done: boolean;
};

/** Disk-backed image under /api/trade-attachments/:id (metadata only in Trade JSON). */
export type TradeAttachmentRef = {
  id: string;
  name: string;
  size: number;
  w?: number;
  h?: number;
  createdAt: string;
  mime?: string;
};

export type Trade = {
  id: string;
  market: Market;
  instrumentType: InstrumentType;
  asset: string;
  venue: string;
  dex: string;
  side: TradeSide;
  entryDate: string;
  entryPrice: number;
  size: number;
  quoteVolume?: number;
  quoteUnit: QuoteUnit;
  margin?: number;
  leverage?: number;
  exitDate?: string;
  exitPrice?: number;
  fee?: number;
  /**
   * Сумма комиссий open+close (абсолют, ≥ 0). Предпочтительно для UI/net;
   * при отсутствии читаем legacy `fee`.
   */
  fees?: number;
  /** Комиссия открытия (для period-фильтра). */
  feesOpen?: number;
  /** Комиссия закрытия (для period-фильтра). */
  feesClose?: number;
  /**
   * Накопленный funding за жизнь позиции (+ получен, − уплачен), UI-знак HL.
   * У Spot всегда 0 / отсутствует.
   */
  funding?: number;
  /** ISO timestamp входа (из fills); для атрибуции funding. */
  entryAt?: string;
  /** ISO timestamp выхода (из fills); для закрытых. */
  exitAt?: string;
  /** Реализованный PnL с биржи (Hyperliquid closedPnl), если известен. */
  realizedPnl?: number;
  /** PnL закрывающего исполнения — как в истории сделок Hyperliquid. */
  closeFillPnl?: number;
  /** Unrealized PnL с биржи на момент синхронизации (открытые позиции). */
  exchangeUnrealizedPnl?: number;
  /** Цена ликвидации (Hyperliquid, открытые perp). */
  liquidationPrice?: number;
  /** Накопленный funding с момента открытия позиции (Hyperliquid API raw). */
  fundingSinceOpen?: number;
  /** Dex Hyperliquid: main или xyz. */
  hlDex?: string;
  /** Адрес кошелька Hyperliquid (при синхронизации). */
  walletAddress?: string;
  /** Отдельные входы при ручном усреднении позиции. */
  entryLegs?: EntryLeg[];
  note?: string;
  /** Planned stop price (optional; used for R-multiple when riskAmount missing). */
  stopLoss?: number;
  /** Planned take-profit price. */
  takeProfit?: number;
  /** Explicit $ risk for the trade (preferred for R-multiple). */
  riskAmount?: number;
  tags?: string[];
  mistakes?: string[];
  emotion?: TradeEmotion;
  /** Snapshot of checklist answers at entry (ids match settings template). */
  checklist?: TradeChecklistItem[];
  /** Image attachments (png/jpg/webp); files live under trade-attachments/. */
  attachments?: TradeAttachmentRef[];
  /**
   * Stable id from exchange import (e.g. `binance:closed:123+456`).
   * Used for dedupe; manual trades leave this undefined and are never overwritten by import.
   */
  externalId?: string;
};

export type EntryLeg = {
  date: string;
  price: number;
  size: number;
  fee?: number;
};

export type TradeInput = Omit<Trade, 'id'>;

export const MARKET_LABELS: Record<Market, string> = {
  crypto: 'Crypto',
  stocks: 'Акции',
  commodities: 'Сырьё / Металлы',
};

export const INSTRUMENT_LABELS: Record<InstrumentType, string> = {
  perp: 'Perp',
  spot: 'Spot',
};

export function inferInstrumentType(t: Partial<Trade>): InstrumentType {
  if (t.instrumentType) return t.instrumentType;
  if (t.market === 'crypto' && t.quoteUnit === 'usdc') return 'spot';
  return 'perp';
}

export function isSpotTrade(trade: Trade): boolean {
  return trade.market === 'crypto' && trade.instrumentType === 'spot';
}

export function isPerpTrade(trade: Trade): boolean {
  // Everything that is not Spot counts as Perp (incl. HIP-3 / xyz stocks & commodities).
  return !isSpotTrade(trade);
}

export const POPULAR_ASSETS_CRYPTO = [
  'BTC',
  'ETH',
  'SOL',
  'XRP',
  'BNB',
  'ADA',
  'DOGE',
  'AVAX',
  'LINK',
  'DOT',
  'MATIC',
  'TON',
];

export const POPULAR_ASSETS_STOCKS = [
  'AAPL',
  'MSFT',
  'NVDA',
  'TSLA',
  'AMZN',
  'GOOGL',
  'META',
  'AMD',
  'NFLX',
  'JPM',
  'V',
  'WMT',
  'BRK.B',
  'JNJ',
  'PG',
  'MA',
  'HD',
  'DIS',
  'BAC',
  'INTC',
  'CRCL',
];

export const POPULAR_ASSETS_COMMODITIES = [
  'XAU (Золото)',
  'XAG (Серебро)',
  'XCU (Медь)',
  'XPT (Платина)',
  'XPD (Палладий)',
  'Нефть WTI',
  'Нефть Brent',
  'Природный газ',
  'Алюминий',
  'Никель',
  'Цинк',
  'Уран',
];

export function assetsForMarket(market: Market): string[] {
  switch (market) {
    case 'crypto':
      return POPULAR_ASSETS_CRYPTO;
    case 'stocks':
      return POPULAR_ASSETS_STOCKS;
    case 'commodities':
      return POPULAR_ASSETS_COMMODITIES;
  }
}

export type VenueInfo = { name: string; chain: string };

export const CEX_EXCHANGES: VenueInfo[] = [
  { name: 'Binance', chain: 'CEX' },
  { name: 'Bybit', chain: 'CEX' },
  { name: 'OKX', chain: 'CEX' },
  { name: 'Bitget', chain: 'CEX' },
];

export const DEX_EXCHANGES: VenueInfo[] = [
  { name: 'Hyperliquid', chain: 'Hyperliquid' },
  { name: 'Aster', chain: 'Aster' },
  { name: 'Lighter', chain: 'Lighter' },
  { name: 'edgeX', chain: 'edgeX' },
  { name: 'ApeX Protocol', chain: 'ApeX' },
  { name: 'UniSwap', chain: 'Ethereum' },
];

export const STOCK_EXCHANGES: VenueInfo[] = [
  { name: 'NYSE', chain: 'New York' },
  { name: 'NASDAQ', chain: 'New York' },
  { name: 'LSE', chain: 'London' },
  { name: 'Euronext', chain: 'Europe' },
  { name: 'MOEX', chain: 'Москва' },
  { name: 'TSE', chain: 'Tokyo' },
  { name: 'HKEX', chain: 'Hong Kong' },
  { name: 'SSE', chain: 'Shanghai' },
  { name: 'Börse Frankfurt', chain: 'Germany' },
  { name: 'BME', chain: 'Spain' },
];

export const COMMODITY_EXCHANGES: VenueInfo[] = [
  { name: 'COMEX', chain: 'New York' },
  { name: 'NYMEX', chain: 'New York' },
  { name: 'LBMA', chain: 'London' },
  { name: 'LME', chain: 'London' },
  { name: 'SHFE', chain: 'Shanghai' },
  { name: 'TOCOM', chain: 'Tokyo' },
  { name: 'ICE', chain: 'Multi' },
  { name: 'MCX', chain: 'India' },
];

export function venuesForMarket(market: Market): VenueInfo[] {
  switch (market) {
    case 'crypto':
      return [...CEX_EXCHANGES, ...DEX_EXCHANGES];
    case 'stocks':
      return STOCK_EXCHANGES;
    case 'commodities':
      return COMMODITY_EXCHANGES;
  }
}

export function venueLabel(market: Market): string {
  switch (market) {
    case 'crypto':
      return 'Биржа (CEX / DEX)';
    case 'stocks':
      return 'Биржа';
    case 'commodities':
      return 'Биржа';
  }
}

export function quoteUnitLabel(unit: QuoteUnit): string {
  switch (unit) {
    case 'usd':
      return '$';
    case 'usdt':
      return 'USDT';
    case 'usdc':
      return 'USDC';
  }
}

export function calcPositionValue(margin?: number, leverage?: number): number | undefined {
  if (margin == null || margin <= 0 || leverage == null || leverage <= 0) return undefined;
  return margin * leverage;
}

/** Округление size для отображения (убирает артефакты float). */
export function roundSize(size: number): number {
  if (size <= 0) return 0;
  if (size >= 1000) return Math.round(size * 100) / 100;
  if (size >= 1) return Math.round(size * 1e4) / 1e4;
  if (size >= 0.0001) return Math.round(size * 1e5) / 1e5;
  return Math.round(size * 1e8) / 1e8;
}

export function formatSizeInput(size: number): string {
  if (size <= 0) return '';
  const s = String(roundSize(size));
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
}

/**
 * Size from notional when the user has not typed size manually.
 * positionValue / entryPrice (e.g. 5000 / 82000 ≈ 0.061).
 */
export function suggestedSizeFromPositionValue(
  positionValue: number | undefined | null,
  entryPrice: number,
): number | null {
  if (positionValue == null || !(positionValue > 0) || !(entryPrice > 0)) return null;
  return roundSize(positionValue / entryPrice);
}

/** Единый notional и size для PnL. Явный size пользователя имеет приоритет. */
export function resolveTradeNotional(trade: Trade): { positionValue: number; size: number } | null {
  if (trade.entryPrice <= 0) return null;

  const fromMargin = calcPositionValue(trade.margin, trade.leverage);

  if (trade.size > 0) {
    const positionValue =
      fromMargin != null && fromMargin > 0
        ? fromMargin
        : trade.quoteVolume != null && trade.quoteVolume > 0
          ? trade.quoteVolume
          : trade.size * trade.entryPrice;
    return { positionValue, size: trade.size };
  }

  if (fromMargin != null && fromMargin > 0) {
    return { positionValue: fromMargin, size: roundSize(fromMargin / trade.entryPrice) };
  }
  if (trade.quoteVolume != null && trade.quoteVolume > 0) {
    return {
      positionValue: trade.quoteVolume,
      size: roundSize(trade.quoteVolume / trade.entryPrice),
    };
  }
  return null;
}

export function isTradeClosed(trade: Trade): boolean {
  return trade.exitPrice != null;
}

export function isTradeOpen(trade: Trade): boolean {
  return trade.exitPrice == null;
}

/** Открытые позиции с live-котировкой (крипто, HIP-3 акции/ETF, сырьё на HL). */
export function tradeSupportsLivePrice(trade: Trade): boolean {
  if (!isTradeOpen(trade)) return false;
  return (
    trade.market === 'crypto' || trade.market === 'commodities' || trade.market === 'stocks'
  );
}

/** База для PnL%: маржа (ROE как на Hyperliquid), иначе notional. */
export function resolvePnlBase(trade: Trade, pnl: number, marginOverride?: number): number {
  const margin = marginOverride ?? trade.margin;
  if (margin != null && margin > 0) return margin;
  const notional = resolveTradeNotional(trade);
  return notional?.positionValue ?? Math.abs(pnl);
}

function calcPnlPct(pnl: number, base: number): number {
  return base !== 0 ? (pnl / base) * 100 : 0;
}

export type TradePnlOptions = {
  /** Live marginUsed с биржи (ROE). */
  marginUsed?: number;
  /** uPnL с кошелька биржи (Hyperliquid / Aster). */
  unrealizedPnl?: number;
  /** Mark price, если нет в общем price feed. */
  markPrice?: number;
};

export function calcPnl(
  trade: Trade,
  currentPrice?: number,
  marginOverride?: number,
): { pnl: number; pnlPct: number; closed: boolean; live: boolean } {
  const closed = trade.exitPrice != null;
  const exitPrice = trade.exitPrice ?? currentPrice;
  if (exitPrice == null) return { pnl: 0, pnlPct: 0, closed: false, live: false };

  const fee = trade.fee ?? 0;
  if (closed && trade.realizedPnl != null && trade.closeFillPnl == null) {
    const pnl = trade.realizedPnl;
    const pnlBase = resolvePnlBase(trade, pnl, marginOverride);
    return { pnl, pnlPct: calcPnlPct(pnl, pnlBase), closed: true, live: false };
  }

  const notional = resolveTradeNotional(trade);
  if (notional == null) return { pnl: 0, pnlPct: 0, closed: false, live: false };

  const { size } = notional;
  const side = trade.side ?? 'long';
  const priceDiff = side === 'long' ? exitPrice - trade.entryPrice : trade.entryPrice - exitPrice;
  // Открытая позиция: unrealized без комиссии входа (как на Hyperliquid).
  const pnl = closed ? size * priceDiff - fee : size * priceDiff;
  const pnlBase = resolvePnlBase(trade, pnl, marginOverride);
  return { pnl, pnlPct: calcPnlPct(pnl, pnlBase), closed, live: !closed && currentPrice != null };
}

import { lookupLivePrice } from '@/exchangePrices';

function isHyperliquidVenue(trade: Trade): boolean {
  return (trade.venue || trade.dex || '').toLowerCase().includes('hyperliquid');
}

function isAsterVenue(trade: Trade): boolean {
  return (trade.venue || trade.dex || '').toLowerCase().includes('aster');
}

function isSyncedDexVenue(trade: Trade): boolean {
  return isHyperliquidVenue(trade) || isAsterVenue(trade);
}

export function getTradePnl(trade: Trade, prices?: Map<string, number>, options?: TradePnlOptions) {
  const marginOverride = options?.marginUsed;
  const venue = trade.venue || trade.dex || '';
  const feedPrice = tradeSupportsLivePrice(trade)
    ? prices
      ? lookupLivePrice(prices, venue, trade.asset)
      : undefined
    : undefined;
  const currentPrice = feedPrice ?? options?.markPrice;

  if (isTradeClosed(trade) && isSyncedDexVenue(trade) && trade.closeFillPnl != null) {
    const pnl = trade.closeFillPnl;
    const pnlBase = resolvePnlBase(trade, pnl, marginOverride);
    return { pnl, pnlPct: calcPnlPct(pnl, pnlBase), closed: true, live: false };
  }

  if (
    !isTradeClosed(trade) &&
    isSyncedDexVenue(trade) &&
    options?.unrealizedPnl != null
  ) {
    const pnl = options.unrealizedPnl;
    const pnlBase = resolvePnlBase(trade, pnl, marginOverride);
    return { pnl, pnlPct: calcPnlPct(pnl, pnlBase), closed: false, live: true };
  }

  if (
    !isTradeClosed(trade) &&
    isSyncedDexVenue(trade) &&
    currentPrice == null &&
    trade.exchangeUnrealizedPnl != null
  ) {
    const pnl = trade.exchangeUnrealizedPnl;
    const pnlBase = resolvePnlBase(trade, pnl, marginOverride);
    return { pnl, pnlPct: calcPnlPct(pnl, pnlBase), closed: false, live: true };
  }

  return calcPnl(trade, currentPrice, marginOverride);
}

export function formatMoney(n: number): string {
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  return (
    sign + '$' + abs.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  );
}

export function formatPrice(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—';
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  const maxFrac = abs >= 1000 ? 2 : abs >= 1 ? 4 : 5;
  return sign + '$' + abs.toLocaleString('ru-RU', { maximumFractionDigits: maxFrac });
}

export function formatPct(n: number): string {
  const sign = n < 0 ? '-' : '+';
  return (
    sign +
    Math.abs(n).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) +
    '%'
  );
}

export function formatDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function migrateTrade(t: Partial<Trade> & { id: string }): Trade {
  const market: Market = t.market ?? 'crypto';
  const venue = t.venue ?? t.dex ?? '';
  const raw = t as Record<string, unknown>;
  const oldUnit = raw.volumeUnit as string | undefined;
  let quoteVolume = t.quoteVolume;
  let quoteUnit = t.quoteUnit ?? 'usd';
  const legacyVolume = raw.volume as number | undefined;
  if (quoteVolume == null && legacyVolume != null && oldUnit && oldUnit !== 'coins') {
    quoteVolume = legacyVolume;
    quoteUnit = oldUnit as QuoteUnit;
  }
  const size =
    t.size ?? (legacyVolume != null && oldUnit && oldUnit !== 'coins' ? 0 : (legacyVolume ?? 0));
  return {
    id: t.id,
    market,
    instrumentType: market === 'crypto' ? inferInstrumentType(t) : 'perp',
    asset: t.asset ?? '',
    venue,
    dex: t.dex ?? '',
    side: t.side ?? 'long',
    entryDate: t.entryDate ?? new Date().toISOString().slice(0, 10),
    entryPrice: t.entryPrice ?? 0,
    size,
    quoteVolume,
    quoteUnit,
    margin: t.margin,
    leverage: t.leverage,
    exitDate: t.exitDate,
    exitPrice: t.exitPrice,
    fee: t.fee,
    fees:
      typeof t.fees === 'number' && Number.isFinite(t.fees)
        ? Math.abs(t.fees)
        : typeof t.fee === 'number' && Number.isFinite(t.fee)
          ? Math.abs(t.fee)
          : undefined,
    feesOpen:
      typeof t.feesOpen === 'number' && Number.isFinite(t.feesOpen)
        ? Math.abs(t.feesOpen)
        : undefined,
    feesClose:
      typeof t.feesClose === 'number' && Number.isFinite(t.feesClose)
        ? Math.abs(t.feesClose)
        : undefined,
    funding: typeof t.funding === 'number' && Number.isFinite(t.funding) ? t.funding : undefined,
    entryAt: typeof t.entryAt === 'string' && t.entryAt.trim() ? t.entryAt.trim() : undefined,
    exitAt: typeof t.exitAt === 'string' && t.exitAt.trim() ? t.exitAt.trim() : undefined,
    realizedPnl: t.realizedPnl,
    closeFillPnl: t.closeFillPnl,
    exchangeUnrealizedPnl: t.exchangeUnrealizedPnl,
    liquidationPrice: t.liquidationPrice,
    fundingSinceOpen: t.fundingSinceOpen,
    hlDex: t.hlDex,
    walletAddress: t.walletAddress,
    externalId:
      typeof t.externalId === 'string' && t.externalId.trim()
        ? t.externalId.trim()
        : undefined,
    entryLegs: t.entryLegs,
    note: t.note,
    stopLoss: typeof t.stopLoss === 'number' && Number.isFinite(t.stopLoss) ? t.stopLoss : undefined,
    takeProfit:
      typeof t.takeProfit === 'number' && Number.isFinite(t.takeProfit) ? t.takeProfit : undefined,
    riskAmount:
      typeof t.riskAmount === 'number' && Number.isFinite(t.riskAmount) && t.riskAmount > 0
        ? t.riskAmount
        : undefined,
    tags: Array.isArray(t.tags)
      ? t.tags.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim())
      : undefined,
    mistakes: Array.isArray(t.mistakes)
      ? t.mistakes
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .map((x) => x.trim())
      : undefined,
    emotion: TRADE_EMOTIONS.includes(t.emotion as TradeEmotion)
      ? (t.emotion as TradeEmotion)
      : undefined,
    checklist: Array.isArray(t.checklist)
      ? t.checklist
          .filter(
            (item): item is TradeChecklistItem =>
              !!item &&
              typeof item === 'object' &&
              typeof (item as TradeChecklistItem).id === 'string' &&
              typeof (item as TradeChecklistItem).done === 'boolean',
          )
          .map((item) => ({ id: item.id, done: item.done }))
      : undefined,
    attachments: Array.isArray(t.attachments)
      ? t.attachments
          .filter(
            (item): item is TradeAttachmentRef =>
              !!item &&
              typeof item === 'object' &&
              typeof (item as TradeAttachmentRef).id === 'string' &&
              typeof (item as TradeAttachmentRef).name === 'string' &&
              typeof (item as TradeAttachmentRef).size === 'number' &&
              typeof (item as TradeAttachmentRef).createdAt === 'string',
          )
          .map((item) => ({
            id: item.id,
            name: item.name,
            size: item.size,
            w: typeof item.w === 'number' ? item.w : undefined,
            h: typeof item.h === 'number' ? item.h : undefined,
            createdAt: item.createdAt,
            mime: typeof item.mime === 'string' ? item.mime : undefined,
          }))
      : undefined,
  };
}

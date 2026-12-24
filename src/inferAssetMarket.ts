import { MARKET_LABELS, type Market, type Trade } from '@/types';
import { TOP_EQUITY_SYMBOLS, TOP_ETF_SYMBOLS } from '../server/topStockSymbols.ts';
import { cleanHlAsset } from '@/cleanHlAsset';

export { cleanHlAsset } from '@/cleanHlAsset';

const HL_COMMODITY_SYMBOLS = new Set([
  'GOLD',
  'SILVER',
  'COPPER',
  'PLATINUM',
  'WTIOIL',
  'BRENTOIL',
  'NATGAS',
  'URANIUM',
  'ALUMINIUM',
  'CL',
  'XAU',
  'XAG',
]);

/** ETF с привязкой к сырью — в журнале как «Сырьё», не «Акции». */
const HL_COMMODITY_ETFS = new Set([
  'GLD',
  'SLV',
  'REMX',
  'DBC',
  'PDBC',
  'GDX',
  'XME',
  'COPX',
  'USO',
  'DBA',
  'URA',
]);

const HL_EQUITY_SYMBOLS = new Set<string>(TOP_EQUITY_SYMBOLS as unknown as string[]);

const HL_EQUITY_ETFS = new Set(
  (TOP_ETF_SYMBOLS as unknown as string[]).filter((symbol) => !HL_COMMODITY_ETFS.has(symbol)),
);

export function isHlXyzAsset(hints: {
  rawCoin?: string;
  hlDex?: string;
  venue?: string;
  dex?: string;
}): boolean {
  const raw = hints.rawCoin ?? '';
  const venue = (hints.venue ?? '').toLowerCase();
  return (
    hints.hlDex === 'xyz' ||
    hints.dex === 'xyz' ||
    raw.includes('(xyz)') ||
    /^xyz:/i.test(raw) ||
    venue.includes('xyz')
  );
}

function inferXyzMarket(base: string): Market {
  if (HL_COMMODITY_SYMBOLS.has(base)) return 'commodities';
  if (HL_COMMODITY_ETFS.has(base)) return 'commodities';
  if (HL_EQUITY_SYMBOLS.has(base)) return 'stocks';
  if (HL_EQUITY_ETFS.has(base)) return 'stocks';
  // На Hyperliquid xyz короткие тикеры — обычно акции США, не сырьё.
  if (/^[A-Z][A-Z0-9.-]{0,9}$/.test(base)) return 'stocks';
  return 'commodities';
}

export function inferMarketFromAsset(
  asset: string,
  hints?: {
    rawCoin?: string;
    hlDex?: string;
    venue?: string;
    dex?: string;
  },
): Market {
  const raw = hints?.rawCoin ?? asset;
  if (!isHlXyzAsset({ ...hints, rawCoin: raw })) return 'crypto';
  return inferXyzMarket(cleanHlAsset(raw));
}

/** Актуальный рынок сделки (исправляет устаревшую метку «сырьё» для акций). */
export function resolveTradeMarket(
  trade: Pick<Trade, 'market' | 'asset' | 'venue' | 'dex' | 'hlDex'>,
): Market {
  if (trade.market === 'crypto') return 'crypto';
  return inferMarketFromAsset(trade.asset, {
    rawCoin: trade.asset,
    hlDex: trade.hlDex,
    venue: trade.venue || trade.dex,
  });
}

export function marketLabelClass(market: Market): string {
  if (market === 'crypto') return 'text-success';
  if (market === 'commodities') return 'text-warning';
  if (market === 'stocks') return 'text-danger';
  return 'text-ink-400';
}

export function marketLabel(market: Market): string {
  return MARKET_LABELS[market];
}

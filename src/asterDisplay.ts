import type { Market } from '@/types';

/** Aster TradFi / index perp tickers (symbol without USDT). */
const ASTER_INDEX_ASSETS = new Set([
  'WIN100',
  'NAS100',
  'US100',
  'US500',
  'SPX500',
  'US30',
  'DJ30',
  'HK50',
  'JPN225',
  'GER40',
  'UK100',
  'XAU',
  'XAG',
]);

const ASTER_DISPLAY_NAMES: Record<string, string> = {
  WIN100: 'Nasdaq 100',
  NAS100: 'Nasdaq 100',
  US100: 'Nasdaq 100',
  US500: 'S&P 500',
  SPX500: 'S&P 500',
  US30: 'Dow Jones',
  DJ30: 'Dow Jones',
  XAU: 'Gold',
  XAG: 'Silver',
};

export function inferAsterMarket(asset: string, symbol?: string): Market {
  const base = asset.toUpperCase();
  if (ASTER_INDEX_ASSETS.has(base)) return 'stocks';
  const sym = (symbol ?? '').toUpperCase();
  if (/^(WIN|NAS|US|SPX|DJ|HK|JPN|GER|UK)\d+/i.test(sym)) return 'stocks';
  if (/^(XAU|XAG)/i.test(base)) return 'commodities';
  return 'crypto';
}

export function formatAsterAssetTitle(asset: string): string {
  return asset.toUpperCase();
}

export function formatAsterAssetSubtitle(asset: string): string | undefined {
  const name = ASTER_DISPLAY_NAMES[asset.toUpperCase()];
  if (!name) return 'Aster perp';
  return `${name} · Aster perp`;
}

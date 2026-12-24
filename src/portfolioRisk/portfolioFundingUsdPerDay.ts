import type { TradeSide } from '@/types';

export type PerpFundingRateRef = {
  /** Hourly rate on Hyperliquid; 8h-period rate on Aster. */
  period: 'hourly' | '8h';
  rate: number;
};

export type PerpFundingRatesMap = Map<string, PerpFundingRateRef>;

function mapKey(venue: 'hyperliquid' | 'aster', asset: string, dex?: string): string {
  const a = asset.trim().toUpperCase();
  if (venue === 'hyperliquid') return `hl:${dex ?? 'main'}:${a}`;
  return `aster:${a}`;
}

export function setPerpFundingRate(
  map: PerpFundingRatesMap,
  venue: 'hyperliquid' | 'aster',
  asset: string,
  rate: number,
  period: PerpFundingRateRef['period'],
  dex?: string,
): void {
  if (!Number.isFinite(rate)) return;
  map.set(mapKey(venue, asset, dex), { period, rate });
}

export function lookupPerpFundingRate(
  map: PerpFundingRatesMap,
  venue: 'hyperliquid' | 'aster',
  asset: string,
  dex?: string,
): PerpFundingRateRef | undefined {
  const direct = map.get(mapKey(venue, asset, dex));
  if (direct) return direct;
  if (venue === 'hyperliquid') {
    return map.get(mapKey('hyperliquid', asset, 'main')) ?? map.get(mapKey('hyperliquid', asset, 'xyz'));
  }
  return map.get(mapKey('aster', asset));
}

/**
 * Expected funding cashflow in USD per calendar day for one open perp leg.
 * Sign: positive = you receive, negative = you pay.
 */
export function fundingUsdPerDayForPosition(input: {
  side: TradeSide;
  notionalUsd: number;
  funding: PerpFundingRateRef | undefined;
}): number | null {
  const notional = input.notionalUsd;
  if (!(notional > 0) || !input.funding || !Number.isFinite(input.funding.rate)) return null;
  const sideSign = input.side === 'long' ? 1 : -1;
  const perPeriod = -sideSign * notional * input.funding.rate;
  const periodsPerDay = input.funding.period === 'hourly' ? 24 : 3;
  const daily = perPeriod * periodsPerDay;
  return Number.isFinite(daily) ? daily : null;
}

export function sumFundingUsdPerDay(values: Array<number | null | undefined>): number {
  let sum = 0;
  let any = false;
  for (const v of values) {
    if (v == null || !Number.isFinite(v)) continue;
    sum += v;
    any = true;
  }
  return any ? sum : 0;
}
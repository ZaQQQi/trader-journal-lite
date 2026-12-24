import type { Trade, TradeSide } from '@/types';

export type BreakEvenResult =
  | { price: number; source: 'aster' }
  | {
      price: number;
      source: 'calculated';
      fundingKnown: boolean;
      openingFee: 'actual' | 'estimated';
      closingFee: 'actual' | 'estimated';
      rate?: number;
    };

type Input = {
  side: TradeSide;
  entryPrice: number;
  size: number;
  funding?: number;
  openingFee?: number;
  closingFee?: number;
  feeRate?: number;
  asterBreakEvenPrice?: number;
};

export function calculatePositionBreakEven(input: Input): BreakEvenResult | undefined {
  const { entryPrice, size, side } = input;
  if (!Number.isFinite(entryPrice) || entryPrice <= 0 || !Number.isFinite(size) || size <= 0) return undefined;
  if (input.asterBreakEvenPrice != null && Number.isFinite(input.asterBreakEvenPrice) && input.asterBreakEvenPrice > 0) {
    return { price: input.asterBreakEvenPrice, source: 'aster' };
  }

  const validFee = (fee: number | undefined): fee is number =>
    fee != null && Number.isFinite(fee) && fee >= 0;
  const rate = input.feeRate;
  const validRate = rate != null && Number.isFinite(rate) && rate >= 0 && rate < 1 ? rate : undefined;
  if ((!validFee(input.openingFee) || !validFee(input.closingFee)) && validRate == null) return undefined;
  const openingFee = validFee(input.openingFee) ? input.openingFee : entryPrice * size * (validRate ?? 0);
  const closingFee = validFee(input.closingFee) ? input.closingFee : undefined;
  const fundingKnown = input.funding != null && Number.isFinite(input.funding);
  const funding = fundingKnown ? input.funding ?? 0 : 0;
  const direction = side === 'long' ? 1 : -1;
  const price = (direction * entryPrice * size + openingFee + (closingFee ?? 0) - funding) /
    (size * (direction - (closingFee == null ? validRate ?? 0 : 0)));
  if (!Number.isFinite(price) || price <= 0) return undefined;
  return {
    price,
    source: 'calculated',
    fundingKnown,
    openingFee: validFee(input.openingFee) ? 'actual' : 'estimated',
    closingFee: closingFee == null ? 'estimated' : 'actual',
    rate: validRate,
  };
}

export function openingFeeForPosition(trades: readonly Trade[], size: number): number | undefined {
  if (trades.length === 0 || !Number.isFinite(size) || size <= 0) return undefined;
  let totalSize = 0;
  let totalFee = 0;
  for (const trade of trades) {
    const fee = trade.feesOpen ?? trade.fees ?? trade.fee;
    if (!Number.isFinite(trade.size) || trade.size <= 0 || fee == null || !Number.isFinite(fee) || fee < 0) return undefined;
    totalSize += trade.size;
    totalFee += fee;
  }
  return Math.abs(totalSize - size) <= Math.max(1e-8, size * 1e-6) ? totalFee : undefined;
}

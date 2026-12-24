import { describe, expect, it } from 'vitest';
import { calculatePositionBreakEven, openingFeeForPosition } from '@/positionBreakEven';
import type { Trade } from '@/types';

describe('position break-even', () => {
  it.each([
    ['long', 5, 99],
    ['long', -5, 104],
    ['short', 5, 101],
    ['short', -5, 96],
  ] as const)('calculates %s with funding %s and actual fees', (side, funding, price) => {
    const result = calculatePositionBreakEven({
      side, entryPrice: 100, size: 2, funding, openingFee: 1, closingFee: 2,
    });
    expect(result?.price).toBeCloseTo(price);
    expect(result).toMatchObject({ fundingKnown: true, openingFee: 'actual', closingFee: 'actual' });
  });

  it.each(['long', 'short'] as const)('estimates closing fee at the resulting %s price', (side) => {
    const result = calculatePositionBreakEven({
      side, entryPrice: 100, size: 2, funding: -1, openingFee: 0.1, feeRate: 0.001,
    });
    const price = result!.price;
    const pnl = (side === 'long' ? 1 : -1) * (price - 100) * 2 - 1 - 0.1 - price * 2 * 0.001;
    expect(pnl).toBeCloseTo(0, 10);
    expect(result).toMatchObject({ closingFee: 'estimated' });
  });

  it('uses the Aster API price without adding funding or fees again', () => {
    const result = calculatePositionBreakEven({
      side: 'long', entryPrice: 100, size: 2, funding: -10, openingFee: 4,
      feeRate: 0.001, asterBreakEvenPrice: 103,
    });
    expect(result?.source).toBe('aster');
    expect(result?.price).toBe(103);
  });

  it('falls back to a calculation for an invalid API price and marks missing funding', () => {
    const result = calculatePositionBreakEven({
      side: 'long', entryPrice: 100, size: 2, asterBreakEvenPrice: 0, feeRate: 0.001,
    });
    expect(result?.price).toBeCloseTo(100 * 1.001 / 0.999);
    expect(result).toMatchObject({ fundingKnown: false, openingFee: 'estimated' });
  });

  it('rejects invalid entry, size, fee rate and nonpositive results', () => {
    const base = { side: 'long' as const, entryPrice: 100, size: 2, feeRate: 0.001 };
    expect(calculatePositionBreakEven({ ...base, size: 0, asterBreakEvenPrice: 99 })).toBeUndefined();
    expect(calculatePositionBreakEven({ ...base, size: Infinity })).toBeUndefined();
    expect(calculatePositionBreakEven({ ...base, entryPrice: NaN })).toBeUndefined();
    expect(calculatePositionBreakEven({ ...base, feeRate: 1 })).toBeUndefined();
    expect(calculatePositionBreakEven({ ...base, feeRate: undefined })).toBeUndefined();
    expect(calculatePositionBreakEven({ ...base, funding: 1000 })).toBeUndefined();
  });

  it('uses matched opening fees only when the journal covers the entire position', () => {
    const trades = [{ size: 1, feesOpen: 0.2 }, { size: 2, fees: 0.3 }] as Trade[];
    expect(openingFeeForPosition(trades, 3)).toBeCloseTo(0.5);
    expect(openingFeeForPosition(trades, 4)).toBeUndefined();
    expect(openingFeeForPosition([{ size: 3 } as Trade], 3)).toBeUndefined();
  });
});

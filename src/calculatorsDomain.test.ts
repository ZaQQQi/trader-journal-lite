import { describe, expect, it } from 'vitest';
import {
  calcPositionSize,
  calcRisk,
  calcRiskReward,
  calcTakeProfitLevels,
  estimateLiquidationPrice,
  inferSide,
  parseCalcNumber,
} from '@/calculatorsDomain';

describe('calculatorsDomain', () => {
  it('sizes position from risk %', () => {
    const r = calcPositionSize({
      equity: 10_000,
      riskPercent: 1,
      entry: 100,
      stopLoss: 95,
      leverage: 5,
    });
    expect(r).not.toBeNull();
    expect(r!.riskAmount).toBeCloseTo(100);
    expect(r!.quantity).toBeCloseTo(20);
    expect(r!.notional).toBeCloseTo(2000);
    expect(r!.margin).toBeCloseTo(400);
  });

  it('computes risk of an existing size', () => {
    const r = calcRisk({
      equity: 10_000,
      entry: 50,
      stopLoss: 45,
      quantity: 40,
    });
    expect(r).not.toBeNull();
    expect(r!.riskAmount).toBeCloseTo(200);
    expect(r!.riskPercent).toBeCloseTo(2);
  });

  it('computes RR for long', () => {
    const r = calcRiskReward({
      entry: 100,
      stopLoss: 90,
      takeProfit: 130,
      quantity: 2,
    });
    expect(inferSide(100, 90)).toBe('long');
    expect(r).not.toBeNull();
    expect(r!.rr).toBeCloseTo(3);
    expect(r!.riskAmount).toBeCloseTo(20);
    expect(r!.rewardAmount).toBeCloseTo(60);
  });

  it('rejects invalid TP for side', () => {
    expect(
      calcRiskReward({
        entry: 100,
        stopLoss: 90,
        takeProfit: 80,
      }),
    ).toBeNull();
  });

  it('computes TP1 TP2 TP3 for long', () => {
    const r = calcTakeProfitLevels({
      entry: 2500,
      stopLoss: 2450,
      quantity: 2,
    });
    expect(r).not.toBeNull();
    expect(r!.side).toBe('long');
    expect(r!.levels).toHaveLength(3);
    expect(r!.levels[0]!.price).toBeCloseTo(2550);
    expect(r!.levels[1]!.price).toBeCloseTo(2600);
    expect(r!.levels[2]!.price).toBeCloseTo(2650);
    expect(r!.levels[2]!.rewardAmount).toBeCloseTo(300);
  });

  it('computes TP levels for short', () => {
    const r = calcTakeProfitLevels({
      entry: 100,
      stopLoss: 105,
    });
    expect(r).not.toBeNull();
    expect(r!.levels[0]!.price).toBeCloseTo(95);
    expect(r!.levels[1]!.price).toBeCloseTo(90);
    expect(r!.levels[2]!.price).toBeCloseTo(85);
  });

  it('parses decimal with comma', () => {
    expect(parseCalcNumber('1,5')).toBeCloseTo(1.5);
  });

  it('estimates liquidation from margin (isolated)', () => {
    // size $500 @ 2500 → qty 0.2; lev 5 → margin $100
    const liq = estimateLiquidationPrice({
      side: 'long',
      entry: 2500,
      quantity: 0.2,
      collateralUsd: 100,
    });
    expect(liq).toBeCloseTo(2000);
  });

  it('estimates liquidation from equity (cross-like)', () => {
    // same qty, equity $400 > margin $100 → liq farther from entry
    const liq = estimateLiquidationPrice({
      side: 'long',
      entry: 2500,
      quantity: 0.2,
      collateralUsd: 400,
    });
    expect(liq).toBeCloseTo(500);
  });

  it('estimates short liquidation from margin', () => {
    const liq = estimateLiquidationPrice({
      side: 'short',
      entry: 2500,
      quantity: 0.2,
      collateralUsd: 100,
    });
    expect(liq).toBeCloseTo(3000);
  });
});

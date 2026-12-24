import { describe, expect, it } from 'vitest';
import { rMultiple, rMultipleForTrade, resolveTradeRisk, tradeRiskUsd } from '@/analytics/risk';
import { makeTrade } from '@/analytics/testFixtures';

describe('resolveTradeRisk / R-multiple', () => {
  it('prefers riskAmount over stop and margin', () => {
    const trade = makeTrade({
      id: 'a',
      riskAmount: 40,
      stopLoss: 90,
      entryPrice: 100,
      size: 1,
      margin: 25,
    });
    expect(resolveTradeRisk(trade)).toEqual({ amount: 40, kind: 'riskAmount' });
    expect(rMultipleForTrade(trade, 80).r).toBeCloseTo(2);
  });

  it('uses stopLoss × size when no riskAmount', () => {
    const trade = makeTrade({
      id: 'a',
      stopLoss: 90,
      entryPrice: 100,
      size: 2,
      margin: 50,
    });
    expect(resolveTradeRisk(trade)).toEqual({ amount: 20, kind: 'stopLoss' });
  });

  it('falls back to margin', () => {
    const trade = makeTrade({ id: 'a', margin: 25 });
    expect(resolveTradeRisk(trade)).toEqual({ amount: 25, kind: 'margin' });
    expect(tradeRiskUsd(trade)).toBe(25);
  });

  it('null without any risk source', () => {
    expect(resolveTradeRisk(makeTrade({ id: 'a' }))).toBeNull();
    expect(rMultiple(10, null)).toBeNull();
  });
});

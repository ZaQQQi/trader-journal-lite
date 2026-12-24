import { describe, expect, it } from 'vitest';
import {
  evaluatePriceAlertCrosses,
  nextPriceAlertStateAfterTick,
  parseTargetPricesInput,
  type PriceAlertRule,
} from '@/priceAlertTypes';

function baseRule(overrides: Partial<PriceAlertRule> = {}): PriceAlertRule {
  return {
    id: '1',
    enabled: true,
    botId: 'b1',
    assetClass: 'crypto',
    quoteId: 'bitcoin',
    displaySymbol: 'BTC',
    condition: 'above',
    targetPrices: [100],
    triggeredPrices: [],
    cooldownMinutes: 60,
    oneShot: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    lastPrice: 90,
    ...overrides,
  };
}

describe('parseTargetPricesInput', () => {
  it('parses comma-separated levels', () => {
    expect(parseTargetPricesInput('88000, 77000, 50000')).toEqual([88000, 77000, 50000]);
  });
});

describe('evaluatePriceAlertCrosses', () => {
  it('triggers on cross above', () => {
    expect(evaluatePriceAlertCrosses(baseRule(), 105)).toEqual([100]);
  });

  it('reach triggers on cross down', () => {
    expect(
      evaluatePriceAlertCrosses(
        baseRule({ condition: 'reach', targetPrices: [88000], lastPrice: 90000 }),
        87000,
      ),
    ).toEqual([88000]);
  });

  it('skips already triggered levels', () => {
    expect(
      evaluatePriceAlertCrosses(
        baseRule({
          condition: 'below',
          targetPrices: [100, 80],
          triggeredPrices: [100],
          lastPrice: 95,
        }),
        75,
      ),
    ).toEqual([80]);
  });
});

describe('nextPriceAlertStateAfterTick', () => {
  it('disables one-shot when all levels done', () => {
    const next = nextPriceAlertStateAfterTick(
      baseRule({ oneShot: true, targetPrices: [100, 90] }),
      105,
      [100],
    );
    expect(next.enabled).toBe(true);
    const done = nextPriceAlertStateAfterTick(next, 89, [90]);
    expect(done.enabled).toBe(false);
  });
});

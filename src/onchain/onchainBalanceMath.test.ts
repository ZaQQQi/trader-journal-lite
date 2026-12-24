import { describe, expect, it } from 'vitest';
import {
  amountDiscrepancyRatio,
  isAmountDiscrepancySignificant,
  parseBalanceRaw,
} from '@/onchain/onchainBalanceMath';
import { OnchainTtlCache } from '@/onchain/onchainCache';

describe('parseBalanceRaw', () => {
  it('parses native 18-decimal wei', () => {
    expect(parseBalanceRaw(1_000_000_000_000_000_000n, 18)).toBeCloseTo(1);
  });

  it('parses USDT 6 decimals from string', () => {
    expect(parseBalanceRaw('1500000', 6)).toBeCloseTo(1.5);
  });
});

describe('amount discrepancy', () => {
  it('flags more than 1% drift', () => {
    expect(isAmountDiscrepancySignificant(100, 102)).toBe(true);
    expect(isAmountDiscrepancySignificant(100, 100.5)).toBe(false);
    expect(amountDiscrepancyRatio(100, 101)).toBeCloseTo(0.01);
  });

  it('null when on-chain missing', () => {
    expect(amountDiscrepancyRatio(10, null)).toBeNull();
    expect(isAmountDiscrepancySignificant(10, null)).toBe(false);
  });
});

describe('OnchainTtlCache', () => {
  it('expires after TTL', () => {
    const cache = new OnchainTtlCache<number>(1000);
    cache.set('a', 42, 0);
    expect(cache.get('a', 500)).toBe(42);
    expect(cache.get('a', 1001)).toBeUndefined();
  });
});

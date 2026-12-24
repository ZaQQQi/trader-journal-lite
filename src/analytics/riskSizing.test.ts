import { describe, expect, it } from 'vitest';
import {
  calculateRiskPosition,
  parseFlexibleNumber,
  riskFromStop,
} from '@/analytics/riskSizing';
import { suggestedSizeFromPositionValue } from '@/types';

describe('parseFlexibleNumber', () => {
  it('parses spaces as thousand separators and comma as decimal', () => {
    expect(parseFlexibleNumber('5 000')).toBe(5000);
    expect(parseFlexibleNumber('82 000')).toBe(82000);
    expect(parseFlexibleNumber('0,05')).toBeCloseTo(0.05);
    expect(parseFlexibleNumber('1 234,5')).toBeCloseTo(1234.5);
    expect(parseFlexibleNumber('2%'.replace('%', ''))).toBe(2);
  });

  it('parses plain dots and nbsp', () => {
    expect(parseFlexibleNumber('1.5')).toBe(1.5);
    expect(parseFlexibleNumber('10\u00a0000')).toBe(10000);
  });
});

describe('calculateRiskPosition', () => {
  it('sizes long BTC: deposit 5000, risk 2%, entry 82000, stop 80000', () => {
    const r = calculateRiskPosition({
      deposit: 5000,
      mode: 'percent',
      riskPercent: 2,
      entryPrice: 82000,
      stopLoss: 80000,
      takeProfit: 86000,
      side: 'long',
    });
    expect(r.ok).toBe(true);
    expect(r.riskAmount).toBeCloseTo(100);
    expect(r.positionSize).toBeCloseTo(0.05);
    expect(r.notional).toBeCloseTo(4100);
    expect(r.leverage).toBeCloseTo(0.82);
    expect(r.rewardRiskRatio).toBeCloseTo(2);
  });

  it('sizes long from % risk (generic)', () => {
    const r = calculateRiskPosition({
      deposit: 10_000,
      mode: 'percent',
      riskPercent: 1,
      entryPrice: 100,
      stopLoss: 95,
      takeProfit: 110,
      side: 'long',
    });
    expect(r.ok).toBe(true);
    expect(r.riskAmount).toBe(100);
    expect(r.stopDistance).toBe(5);
    expect(r.positionSize).toBeCloseTo(20);
    expect(r.notional).toBeCloseTo(2000);
    expect(r.leverage).toBeCloseTo(0.2);
    expect(r.rewardAmount).toBeCloseTo(200);
    expect(r.rewardRiskRatio).toBeCloseTo(2);
  });

  it('sizes short from fixed $ risk', () => {
    const r = calculateRiskPosition({
      deposit: 5_000,
      mode: 'fixed',
      riskFixed: 50,
      entryPrice: 100,
      stopLoss: 105,
      takeProfit: 90,
      side: 'short',
    });
    expect(r.ok).toBe(true);
    expect(r.positionSize).toBeCloseTo(10);
    expect(r.rewardRiskRatio).toBeCloseTo(2);
  });

  it('rejects long stop above entry with clear error code', () => {
    const r = calculateRiskPosition({
      deposit: 5000,
      mode: 'percent',
      riskPercent: 2,
      entryPrice: 82000,
      stopLoss: 85000,
      side: 'long',
    });
    expect(r.ok).toBe(false);
    expect(r.error).toBe('long_stop_below_entry');
  });

  it('rejects short stop below entry with clear error code', () => {
    const r = calculateRiskPosition({
      deposit: 5000,
      mode: 'percent',
      riskPercent: 2,
      entryPrice: 82000,
      stopLoss: 80000,
      side: 'short',
    });
    expect(r.ok).toBe(false);
    expect(r.error).toBe('short_stop_above_entry');
  });

  it('accepts spaced deposit/stop via parseFlexibleNumber pipeline', () => {
    const deposit = parseFlexibleNumber('5 000');
    const stop = parseFlexibleNumber('80 000');
    const entry = parseFlexibleNumber('82 000');
    const pct = parseFlexibleNumber('2');
    const r = calculateRiskPosition({
      deposit,
      mode: 'percent',
      riskPercent: pct,
      entryPrice: entry,
      stopLoss: stop,
      side: 'long',
    });
    expect(r.ok).toBe(true);
    expect(r.riskAmount).toBeCloseTo(100);
    expect(r.positionSize).toBeCloseTo(0.05);
  });

  it('flags missing entry separately from missing stop', () => {
    expect(
      calculateRiskPosition({
        deposit: 1000,
        mode: 'fixed',
        riskFixed: 10,
        entryPrice: 0,
        stopLoss: 90,
        side: 'long',
      }).error,
    ).toBe('entry_required');
  });
});

describe('suggestedSizeFromPositionValue', () => {
  it('derives size from position value / entry (not a stale 0.01)', () => {
    const size = suggestedSizeFromPositionValue(5000, 82000);
    expect(size).toBeCloseTo(0.06098, 4);
    expect(size).not.toBeCloseTo(0.01);
  });

  it('returns null without entry or notional', () => {
    expect(suggestedSizeFromPositionValue(5000, 0)).toBeNull();
    expect(suggestedSizeFromPositionValue(undefined, 82000)).toBeNull();
  });
});

describe('riskFromStop', () => {
  it('returns size × distance', () => {
    expect(riskFromStop(100, 90, 2)).toBeCloseTo(20);
  });
  it('null on bad inputs', () => {
    expect(riskFromStop(0, 90, 1)).toBeNull();
  });
});

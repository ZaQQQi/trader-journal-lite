import { describe, expect, it } from 'vitest';
import { summarizeFeesFunding } from '@/analytics/feesFundingSummary';
import { makeTrade } from '@/analytics/testFixtures';

describe('summarizeFeesFunding', () => {
  it('hasData false when no fee/funding fields', () => {
    const s = summarizeFeesFunding([
      makeTrade({ id: '1', exitDate: '2026-01-01', exitPrice: 1, entryPrice: 1 }),
    ]);
    expect(s.hasData).toBe(false);
  });

  it('sums fees when field present', () => {
    const s = summarizeFeesFunding([
      makeTrade({
        id: '1',
        exitDate: '2026-01-01',
        exitPrice: 2,
        entryPrice: 1,
        fee: 3,
      }),
    ]);
    expect(s.hasData).toBe(true);
    expect(s.totalFees).toBe(3);
  });

  it('includes entry fees for open trades without counting them as realized PnL', () => {
    const s = summarizeFeesFunding([
      makeTrade({
        id: 'open',
        entryPrice: 10,
        fee: 2,
        fees: 2,
        feesOpen: 2,
      }),
    ]);

    expect(s.hasData).toBe(true);
    expect(s.totalFees).toBe(2);
    expect(s.realizedPnl).toBe(0);
  });

  it('includes funding that could not be attributed to a trade', () => {
    const s = summarizeFeesFunding([], { unattributedFunding: -1.25 });

    expect(s.hasData).toBe(true);
    expect(s.totalFunding).toBe(-1.25);
  });
});
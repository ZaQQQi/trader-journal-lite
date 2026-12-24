import { describe, expect, it } from 'vitest';
import { summarizeHoldingDuration, tradeHoldingMs } from '@/analytics/holdingDuration';
import { makeTrade } from '@/analytics/testFixtures';

describe('holding duration', () => {
  it('uses exitAt/entryAt when valid', () => {
    const trade = makeTrade({
      id: '1',
      entryAt: '2026-01-01T10:00:00Z',
      exitAt: '2026-01-01T14:00:00Z',
      exitDate: '2026-01-01',
      exitPrice: 2,
      entryPrice: 1,
    });
    expect(tradeHoldingMs(trade)).toBe(4 * 60 * 60 * 1000);
  });

  it('averages win vs loss holding', () => {
    const trades = [
      makeTrade({
        id: 'w',
        entryDate: '2026-01-01',
        exitDate: '2026-01-03',
        entryPrice: 1,
        exitPrice: 2,
        fee: 0,
      }),
      makeTrade({
        id: 'l',
        entryDate: '2026-01-01',
        exitDate: '2026-01-02',
        entryPrice: 2,
        exitPrice: 1,
        fee: 0,
      }),
    ];
    const s = summarizeHoldingDuration(trades);
    expect(s.winSampleCount).toBe(1);
    expect(s.lossSampleCount).toBe(1);
    expect(s.avgWinMs).toBeGreaterThan(s.avgLossMs!);
  });
});
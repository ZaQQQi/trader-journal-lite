import { describe, expect, it } from 'vitest';
import { closedTradesForDateKey, closedTradesForDateKeyFromTrades } from '@/analytics/calendarDayTrades';
import { collectClosedPoints } from '@/analytics/performance';
import { toDateKeyLocal } from '@/analytics/tradeTime';
import { makeTrade } from '@/analytics/testFixtures';

describe('calendar day trades', () => {
  it('filters closed points by local date key', () => {
    const iso = '2026-03-15T14:00:00';
    const trades = [
      makeTrade({ id: 'a', exitDate: iso, exitPrice: 1, entryPrice: 1 }),
      makeTrade({ id: 'b', exitDate: '2026-03-16', exitPrice: 1, entryPrice: 1 }),
    ];
    const points = collectClosedPoints(trades);
    const key = toDateKeyLocal(Date.parse(iso));
    expect(closedTradesForDateKey(points, key).map((p) => p.trade.id)).toEqual(['a']);
    expect(closedTradesForDateKeyFromTrades(trades, key).map((t) => t.id)).toEqual(['a']);
  });
});
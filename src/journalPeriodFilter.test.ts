import { describe, expect, it } from 'vitest';
import { makeTrade } from '@/analytics/testFixtures';
import { HYPERLIQUID_VENUE } from '@/hyperliquidFills';
import {
  filterTradesByPeriod,
  resolveJournalPeriodRange,
  tradeFeesInPeriod,
  tradeFundingInPeriod,
  tradeMatchesPeriod,
  tradeNetPnlInPeriod,
} from '@/journalPeriodFilter';

describe('journalPeriodFilter', () => {
  const now = Date.parse('2026-11-10T16:00:00.000Z');

  it('resolves 30d and all-time ranges', () => {
    const month = resolveJournalPeriodRange({ preset: '30d' }, now);
    expect(month.fromMs).toBe(now - 30 * 24 * 60 * 60 * 1000);
    expect(month.toMs).toBe(now);
    const all = resolveJournalPeriodRange({ preset: 'all' }, now);
    expect(all.fromMs).toBeNull();
    expect(all.toMs).toBeNull();
  });

  it('matches closed by exit and open by entry', () => {
    const range = resolveJournalPeriodRange({ preset: '30d' }, now);
    const closedIn = makeTrade({
      id: 'c-in',
      venue: HYPERLIQUID_VENUE,
      exitDate: '2026-11-01',
      exitAt: '2026-11-01T12:00:00.000Z',
      exitPrice: 1,
      closeFillPnl: 10,
    });
    const closedOut = makeTrade({
      id: 'c-out',
      venue: HYPERLIQUID_VENUE,
      exitDate: '2026-09-01',
      exitAt: '2026-09-01T12:00:00.000Z',
      exitPrice: 1,
      closeFillPnl: 10,
    });
    const openIn = makeTrade({
      id: 'o-in',
      venue: HYPERLIQUID_VENUE,
      entryDate: '2026-11-05',
      entryAt: '2026-11-05T00:00:00.000Z',
      exchangeUnrealizedPnl: 3,
    });
    const openOut = makeTrade({
      id: 'o-out',
      venue: HYPERLIQUID_VENUE,
      entryDate: '2026-01-01',
      entryAt: '2026-01-01T00:00:00.000Z',
      exchangeUnrealizedPnl: 3,
    });
    expect(tradeMatchesPeriod(closedIn, range, now)).toBe(true);
    expect(tradeMatchesPeriod(closedOut, range, now)).toBe(false);
    expect(tradeMatchesPeriod(openIn, range, now)).toBe(true);
    expect(tradeMatchesPeriod(openOut, range, now)).toBe(false);
    expect(filterTradesByPeriod([closedIn, closedOut, openIn, openOut], range, now).map((t) => t.id)).toEqual([
      'c-in',
      'o-in',
    ]);
  });

  it('counts fees/funding only inside the period', () => {
    const range = {
      fromMs: Date.parse('2026-10-01T00:00:00.000Z'),
      toMs: Date.parse('2026-10-31T23:59:59.999Z'),
    };
    const trade = makeTrade({
      id: 'span',
      venue: HYPERLIQUID_VENUE,
      entryDate: '2026-09-15',
      entryAt: '2026-09-15T00:00:00.000Z',
      exitDate: '2026-10-10',
      exitAt: '2026-10-10T00:00:00.000Z',
      exitPrice: 1,
      closeFillPnl: 100,
      fees: 10,
      feesOpen: 4,
      feesClose: 6,
      funding: -20,
    });
    // entry before period → open fee out; exit in period → close fee in
    expect(tradeFeesInPeriod(trade, range, now)).toBe(6);
    // funding prorated by lifetime overlap
    const life = Date.parse('2026-10-10T00:00:00.000Z') - Date.parse('2026-09-15T00:00:00.000Z');
    const overlap = Date.parse('2026-10-10T00:00:00.000Z') - Date.parse('2026-10-01T00:00:00.000Z');
    expect(tradeFundingInPeriod(trade, range, now)).toBeCloseTo(-20 * (overlap / life), 6);
    expect(tradeNetPnlInPeriod(trade, range)).toBeCloseTo(
      100 - 6 + -20 * (overlap / life),
      6,
    );
  });
});

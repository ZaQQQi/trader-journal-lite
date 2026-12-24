import { describe, expect, it } from 'vitest';
import { makeTrade } from '@/analytics/testFixtures';
import { HYPERLIQUID_VENUE } from '@/hyperliquidFills';
import type { HlUserFundingEvent } from '@/hyperliquidApi';
import {
  attributeFundingEventsToTrades,
  applyFundingEventsToTrades,
  backfillTradeFeesAndFunding,
  tradeFees,
  tradeFunding,
  tradeGrossPnl,
  tradeNetPnl,
} from '@/tradeFeeFunding';

describe('tradeFeeFunding', () => {
  it('computes net = gross − fees + funding', () => {
    const trade = makeTrade({
      id: 'net1',
      venue: HYPERLIQUID_VENUE,
      exitPrice: 120,
      exitDate: '2026-02-01',
      closeFillPnl: 100,
      fees: 5,
      fee: 5,
      funding: -8,
    });
    expect(tradeGrossPnl(trade)).toBe(100);
    expect(tradeFees(trade)).toBe(5);
    expect(tradeFunding(trade)).toBe(-8);
    expect(tradeNetPnl(trade)).toBe(87);
  });

  it('spot funding is always 0', () => {
    const spot = makeTrade({
      id: 'spot1',
      instrumentType: 'spot',
      market: 'crypto',
      funding: 12,
      fees: 3,
      exitPrice: 110,
      exitDate: '2026-02-01',
      closeFillPnl: 20,
      venue: HYPERLIQUID_VENUE,
    });
    expect(tradeFunding(spot)).toBe(0);
    expect(tradeNetPnl(spot)).toBe(17);
  });

  it('applies funding events without double-counting on re-run', () => {
    const trade = makeTrade({
      id: 't1',
      asset: 'ETH',
      side: 'long',
      venue: HYPERLIQUID_VENUE,
      entryDate: '2026-03-01',
      entryAt: '2026-03-01T00:00:00',
      exitDate: '2026-03-10',
      exitAt: '2026-03-10T12:00:00',
      exitPrice: 1,
      fees: 1,
    });
    const events: HlUserFundingEvent[] = [
      {
        time: Date.parse('2026-03-05T00:00:00Z'),
        delta: { type: 'funding', coin: 'ETH', usdc: '-2.5', szi: '1' },
      },
      {
        time: Date.parse('2026-03-06T00:00:00Z'),
        delta: { type: 'funding', coin: 'ETH', usdc: '1.0', szi: '1' },
      },
      {
        time: Date.parse('2026-04-01T00:00:00Z'),
        delta: { type: 'funding', coin: 'ETH', usdc: '-9', szi: '1' },
      },
    ];
    const once = applyFundingEventsToTrades([trade], events);
    expect(once[0].funding).toBeCloseTo(-1.5);
    const twice = applyFundingEventsToTrades(once, events);
    expect(twice[0].funding).toBeCloseTo(-1.5);
  });

  it('keeps unmatched funding in an explicit asset bucket', () => {
    const event: HlUserFundingEvent = {
      time: Date.parse('2026-03-05T00:00:00Z'),
      delta: { type: 'funding', coin: 'xyz:CL', usdc: '-2.5', szi: '1' },
    };

    const result = attributeFundingEventsToTrades([], [event]);

    expect(result.trades).toEqual([]);
    expect(result.unattributedFunding).toBeCloseTo(-2.5);
    expect(result.unattributedByAsset.get('WTIOIL')).toBeCloseTo(-2.5);
  });

  it('maps xyz:CL funding onto WTIOIL journal trades (and re-runs without double-count)', () => {
    const trade = makeTrade({
      id: 'oil1',
      asset: 'WTIOIL',
      market: 'commodities',
      instrumentType: 'perp',
      side: 'short',
      venue: HYPERLIQUID_VENUE,
      entryDate: '2026-03-29',
      entryAt: '2026-03-29T00:00:00.000Z',
      exitDate: '2026-04-01',
      exitAt: '2026-04-01T12:00:00.000Z',
      exitPrice: 96,
      fees: 0.02,
    });
    const stock = makeTrade({
      id: 'mu1',
      asset: 'MU',
      market: 'stocks',
      instrumentType: 'perp',
      side: 'long',
      venue: HYPERLIQUID_VENUE,
      entryDate: '2026-06-01',
      entryAt: '2026-06-01T00:00:00.000Z',
      exitDate: '2026-06-10',
      exitAt: '2026-06-10T00:00:00.000Z',
      exitPrice: 1,
      fees: 0.01,
    });
    const events: HlUserFundingEvent[] = [
      {
        time: Date.parse('2026-03-30T00:00:00Z'),
        delta: { type: 'funding', coin: 'xyz:CL', usdc: '-0.2331', szi: '-1.73' },
      },
      {
        time: Date.parse('2026-06-05T00:00:00Z'),
        delta: { type: 'funding', coin: 'xyz:MU', usdc: '0.0041', szi: '1' },
      },
      {
        time: Date.parse('2026-03-30T00:00:00Z'),
        delta: { type: 'funding', coin: 'xyz:GOLD', usdc: '-0.15', szi: '1' },
      },
    ];
    const once = applyFundingEventsToTrades([trade, stock], events);
    expect(once[0].funding).toBeCloseTo(-0.2331);
    expect(once[1].funding).toBeCloseTo(0.0041);
    const twice = applyFundingEventsToTrades(once, events);
    expect(twice[0].funding).toBeCloseTo(-0.2331);
    expect(twice[1].funding).toBeCloseTo(0.0041);
  });

  it('backfill sets fees from map and funding from events idempotently', () => {
    const trade = makeTrade({
      id: 'back',
      asset: 'BTC',
      side: 'short',
      venue: HYPERLIQUID_VENUE,
      entryDate: '2026-05-01',
      entryAt: '2026-05-01T00:00:00',
      fee: 2,
    });
    const events: HlUserFundingEvent[] = [
      {
        time: Date.parse('2026-05-02T00:00:00Z'),
        delta: { type: 'funding', coin: 'BTC', usdc: '0.4', szi: '-0.01' },
      },
    ];
    const feesByTradeId = new Map([['back', 4.5]]);
    const a = backfillTradeFeesAndFunding([trade], { events, feesByTradeId });
    expect(a[0].fees).toBe(4.5);
    expect(a[0].fee).toBe(4.5);
    expect(a[0].funding).toBeCloseTo(0.4);
    const b = backfillTradeFeesAndFunding(a, { events, feesByTradeId });
    expect(b[0].fees).toBe(4.5);
    expect(b[0].funding).toBeCloseTo(0.4);
  });
});

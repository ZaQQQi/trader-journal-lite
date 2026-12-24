import { describe, expect, it } from 'vitest';
import type { HlWalletPosition } from '@/hyperliquidApi';
import type { HlOpenOrder } from '@/hyperliquidApi';
import { buildHlAccountSummary } from '@/hyperliquidApi';
import {
  resolveAccountEquityBreakdown,
  resolveAccountLeverage,
  resolveContractBias,
  resolveLiqDots,
  resolveLiquidationDistancePct,
  resolveMaxDrawdownPct,
  resolvePeriodPerf,
  resolvePositionTpSl,
  resolveWithdrawablePct,
} from '@/whaleTraderMetrics';

function pos(partial: Partial<HlWalletPosition> & Pick<HlWalletPosition, 'side' | 'positionValue'>): HlWalletPosition {
  return {
    asset: 'ZEC',
    size: 100,
    signedSize: partial.side === 'short' ? -100 : 100,
    entryPrice: 100,
    unrealizedPnl: 0,
    fundingSinceOpen: 0,
    dex: 'main',
    ...partial,
  };
}

describe('resolveContractBias', () => {
  it('marks all-short as very bearish', () => {
    const bias = resolveContractBias([pos({ side: 'short', positionValue: 400_000 })]);
    expect(bias.level).toBe('veryBearish');
    expect(bias.shortRatio).toBe(1);
  });

  it('marks balanced as neutral', () => {
    const bias = resolveContractBias([
      pos({ side: 'long', positionValue: 50_000 }),
      pos({ side: 'short', asset: 'BTC', positionValue: 50_000 }),
    ]);
    expect(bias.level).toBe('neutral');
  });
});

describe('resolveAccountLeverage', () => {
  it('divides notional by equity', () => {
    expect(resolveAccountLeverage(458_000, 215_000)).toBeCloseTo(2.13, 2);
  });
});

describe('resolveLiqDots', () => {
  it('fills more dots when farther from liquidation', () => {
    expect(resolveLiqDots(50).filled).toBeGreaterThan(resolveLiqDots(5).filled);
    expect(resolveLiqDots(null).filled).toBe(0);
  });
});

describe('resolvePeriodPerf', () => {
  it('computes pnl pct from implied start', () => {
    const perf = resolvePeriodPerf({
      accountValueHistory: [{ t: 1, v: 100 }, { t: 2, v: 210 }],
      pnlHistory: [{ t: 1, v: 0 }, { t: 2, v: 110 }],
      volume: 1_000_000,
    });
    expect(perf.pnl).toBe(110);
    expect(perf.volume).toBe(1_000_000);
    expect(perf.pnlPct).toBeCloseTo(110, 0);
  });
});

describe('resolveMaxDrawdownPct', () => {
  it('measures peak-to-trough drop', () => {
    expect(
      resolveMaxDrawdownPct([
        { t: 1, v: 100 },
        { t: 2, v: 80 },
        { t: 3, v: 90 },
      ]),
    ).toBeCloseTo(20, 5);
  });
});

describe('resolveWithdrawablePct', () => {
  it('divides withdrawable by perp account value', () => {
    expect(resolveWithdrawablePct(160_326.63, 2_031_926.64)).toBeCloseTo(7.89, 1);
  });
});

describe('HIP-3 / xyz account equity breakdown', () => {
  it('includes xyz dex margin in parts sum matching portfolio total', () => {
    const summary = buildHlAccountSummary(
      { marginSummary: { accountValue: '1000000', totalMarginUsed: '200000' }, withdrawable: '800000' },
      { marginSummary: { accountValue: '48500.25' } },
      [
        pos({
          side: 'long',
          positionValue: 120_000,
          asset: 'XYZ100',
          dex: 'xyz',
          unrealizedPnl: 1200,
        }),
      ],
      [{ coin: 'USDC', total: 2000, hold: 0, usdValue: 2000 }],
      1_050_500.25,
    );
    const breakdown = resolveAccountEquityBreakdown(summary);
    expect(summary.dexAccountValue).toBeCloseTo(48_500.25, 2);
    expect(breakdown.partsSum).toBeCloseTo(1_050_500.25, 2);
    expect(breakdown.totalEquity).toBeCloseTo(breakdown.partsSum, 2);
  });
});

describe('liquidation helpers', () => {
  it('computes long distance and five-dot proximity', () => {
    expect(resolveLiquidationDistancePct('long', 100, 50)).toBeCloseTo(50, 5);
    expect(resolveLiqDots(50)).toEqual({ filled: 5, tone: 'safe' });
    expect(resolveLiqDots(5)).toEqual({ filled: 1, tone: 'danger' });
  });
});

describe('resolvePositionTpSl', () => {
  it('reads TP and SL from reduce-only trigger orders', () => {
    const orders: HlOpenOrder[] = [
      {
        oid: 1,
        coin: 'ETH',
        side: 'buy',
        price: 3050,
        size: 1,
        origSize: 1,
        orderType: 'Take Profit Market',
        reduceOnly: true,
        triggerPrice: 3050,
        timestamp: 1,
        dex: 'main',
      },
      {
        oid: 2,
        coin: 'ETH',
        side: 'buy',
        price: 3480,
        size: 1,
        origSize: 1,
        orderType: 'Stop Market',
        reduceOnly: true,
        triggerPrice: 3480,
        timestamp: 1,
        dex: 'main',
      },
    ];
    expect(
      resolvePositionTpSl(orders, {
        asset: 'ETH',
        side: 'short',
        dex: 'main',
        markPrice: 3229.4,
      }),
    ).toEqual({ takeProfit: 3050, stopLoss: 3480 });
  });
});

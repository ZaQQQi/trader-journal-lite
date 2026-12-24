import { describe, expect, it } from 'vitest';
import { buildPortfolioRiskAggregate } from './portfolioRiskAggregate';
import type { HlWalletPosition } from '@/hyperliquidApi';
import type { JournalAccountBalanceRow } from '@/journalAccountBalanceModel';
import { evaluatePortfolioRisk } from './portfolioRiskEvaluate';
import {
  DEFAULT_PORTFOLIO_RISK_CONFIG,
  mergePortfolioRiskPreserveServerCooldown,
  parsePortfolioRiskConfig,
  portfolioRiskCooldownUntilEqual,
} from './portfolioRiskTypes';
import {
  portfolioRiskApplyCooldown,
  portfolioRiskIsOnCooldown,
} from './portfolioRiskCooldown';
import {
  fundingUsdPerDayForPosition,
  sumFundingUsdPerDay,
} from './portfolioFundingUsdPerDay';

const balanceRow = (equity: number): JournalAccountBalanceRow => ({
  address: '0x0000000000000000000000000000000000000001',
  name: 'Test',
  venue: 'hyperliquid',
  spotUsd: 0,
  summary: {
    accountValue: equity,
    totalEquity: equity,
    dexAccountValue: 0,
    marginUsed: 100,
    withdrawable: equity - 100,
    spotUsd: 0,
    perpUpnl: 10,
  },
});

function hlPos(partial: Partial<HlWalletPosition>): HlWalletPosition {
  return {
    asset: 'BTC',
    side: 'long',
    size: 1,
    signedSize: 1,
    entryPrice: 100,
    positionValue: 200,
    markPrice: 100,
    unrealizedPnl: 0,
    fundingSinceOpen: 0,
    dex: 'main',
    liquidationPrice: 90,
    leverage: 5,
    ...partial,
  };
}

describe('buildPortfolioRiskAggregate', () => {
  it('sums notional, leverage, concentration and min liq distance across wallets', () => {
    const agg = buildPortfolioRiskAggregate({
      hlPositions: [
        hlPos({ asset: 'BTC', positionValue: 300, walletAddress: '0x01' }),
        hlPos({ asset: 'BTC', positionValue: 100, walletAddress: '0x02', liquidationPrice: 95 }),
      ],
      asterPositions: [],
      hlBalances: [balanceRow(1000), balanceRow(500)],
      asterBalances: [],
      trades: [],
      timeZone: 'Europe/Moscow',
    });
    expect(agg.totalNotionalUsd).toBeCloseTo(400);
    expect(agg.effectiveLeverage).toBeCloseTo(400 / 1500);
    expect(agg.coinConcentration[0]?.asset).toBe('BTC');
    expect(agg.coinConcentration[0]?.pct).toBeCloseTo(100);
    expect(agg.minLiquidationDistancePct).toBeCloseTo(5);
    expect(agg.walletCount).toBe(2);
  });
});

describe('evaluatePortfolioRisk', () => {
  it('flags leverage violation and concentration warning', () => {
    const agg = buildPortfolioRiskAggregate({
      hlPositions: [hlPos({ positionValue: 6000 })],
      asterPositions: [],
      hlBalances: [balanceRow(1000)],
      asterBalances: [],
      trades: [],
      timeZone: 'Europe/Moscow',
    });
    const evaluation = evaluatePortfolioRisk(agg, {
      ...DEFAULT_PORTFOLIO_RISK_CONFIG,
      maxTotalLeverage: 5,
      maxCoinConcentrationPct: 50,
    });
    expect(evaluation.status).toBe('violation');
    expect(evaluation.violations.some((v) => v.kind === 'leverage' && v.level === 'violation')).toBe(true);
    expect(evaluation.violations.some((v) => v.kind === 'concentration')).toBe(true);
  });
});

describe('portfolio risk config merge', () => {
  it('preserves server cooldownUntil when client payload is empty or stale', () => {
    const server = parsePortfolioRiskConfig(
      JSON.stringify({
        enabled: true,
        botId: 'bot-1',
        cooldownUntil: { leverage: '2030-01-01T00:00:00.000Z' },
      }),
    );
    const client = parsePortfolioRiskConfig(
      JSON.stringify({
        enabled: true,
        botId: 'bot-1',
        maxTotalLeverage: 3,
        cooldownUntil: {},
      }),
    );
    const merged = mergePortfolioRiskPreserveServerCooldown(server, client);
    expect(merged.maxTotalLeverage).toBe(3);
    expect(merged.cooldownUntil).toEqual(server.cooldownUntil);
    expect(portfolioRiskCooldownUntilEqual(merged.cooldownUntil, server.cooldownUntil)).toBe(true);
  });
});

describe('portfolio risk alert cooldown', () => {
  it('blocks repeat alerts until cooldown expires', () => {
    const now = new Date('2026-01-01T12:00:00Z');
    const violation = {
      kind: 'concentration' as const,
      level: 'violation' as const,
      asset: 'BTC',
      messageKey: 'x',
      detail: {},
    };
    const cfg = portfolioRiskApplyCooldown(
      { ...DEFAULT_PORTFOLIO_RISK_CONFIG, cooldownMinutes: 30 },
      violation,
      now,
    );
    expect(portfolioRiskIsOnCooldown(cfg, violation, now)).toBe(true);
    expect(
      portfolioRiskIsOnCooldown(cfg, violation, new Date(now.getTime() + 31 * 60_000)),
    ).toBe(false);
  });
});

describe('fundingUsdPerDayForPosition', () => {
  it('applies long/short sign for hourly HL rate', () => {
    const longPay = fundingUsdPerDayForPosition({
      side: 'long',
      notionalUsd: 10_000,
      funding: { period: 'hourly', rate: 0.0001 },
    });
    const shortReceive = fundingUsdPerDayForPosition({
      side: 'short',
      notionalUsd: 10_000,
      funding: { period: 'hourly', rate: 0.0001 },
    });
    expect(longPay).toBeCloseTo(-24);
    expect(shortReceive).toBeCloseTo(24);
  });

  it('sums known per-position funding per day', () => {
    expect(sumFundingUsdPerDay([1.5, -0.5, null])).toBeCloseTo(1);
    expect(sumFundingUsdPerDay([null, null])).toBe(0);
  });
});
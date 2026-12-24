import type {
  PortfolioRiskAggregate,
  PortfolioRiskConfig,
  PortfolioRiskEvaluation,
  PortfolioRiskStatusLevel,
  PortfolioRiskViolation,
} from './portfolioRiskTypes.ts';

const WARNING_RATIO = 0.85;

function resolveDailyDrawdownLimitUsd(config: PortfolioRiskConfig, equityUsd: number): number | null {
  const value = config.dailyDrawdownValue;
  if (value == null) return null;
  if (config.dailyDrawdownMode === 'percent') {
    if (!(equityUsd > 0)) return null;
    return (equityUsd * value) / 100;
  }
  return value;
}

function worstLevel(violations: PortfolioRiskViolation[]): PortfolioRiskStatusLevel {
  if (violations.some((v) => v.level === 'violation')) return 'violation';
  if (violations.some((v) => v.level === 'warning')) return 'warning';
  return 'ok';
}

export function evaluatePortfolioRisk(
  aggregate: PortfolioRiskAggregate,
  config: PortfolioRiskConfig,
): PortfolioRiskEvaluation {
  const violations: PortfolioRiskViolation[] = [];

  if (config.maxTotalLeverage != null && aggregate.effectiveLeverage != null) {
    const lev = aggregate.effectiveLeverage;
    if (lev > config.maxTotalLeverage) {
      violations.push({
        kind: 'leverage',
        level: 'violation',
        messageKey: 'portfolioRisk.violation.leverage',
        detail: { leverage: round2(lev), max: config.maxTotalLeverage },
      });
    } else if (lev >= config.maxTotalLeverage * WARNING_RATIO) {
      violations.push({
        kind: 'leverage',
        level: 'warning',
        messageKey: 'portfolioRisk.warning.leverage',
        detail: { leverage: round2(lev), max: config.maxTotalLeverage },
      });
    }
  }

  if (config.maxCoinConcentrationPct != null) {
    for (const row of aggregate.coinConcentration) {
      if (row.pct > config.maxCoinConcentrationPct) {
        violations.push({
          kind: 'concentration',
          level: 'violation',
          asset: row.asset,
          messageKey: 'portfolioRisk.violation.concentration',
          detail: { asset: row.asset, pct: round2(row.pct), max: config.maxCoinConcentrationPct },
        });
      } else if (row.pct >= config.maxCoinConcentrationPct * WARNING_RATIO) {
        violations.push({
          kind: 'concentration',
          level: 'warning',
          asset: row.asset,
          messageKey: 'portfolioRisk.warning.concentration',
          detail: { asset: row.asset, pct: round2(row.pct), max: config.maxCoinConcentrationPct },
        });
      }
    }
  }

  if (
    config.minLiquidationDistancePct != null &&
    aggregate.minLiquidationDistancePct != null
  ) {
    const dist = aggregate.minLiquidationDistancePct;
    if (dist < config.minLiquidationDistancePct) {
      violations.push({
        kind: 'liquidationDistance',
        level: 'violation',
        messageKey: 'portfolioRisk.violation.liquidationDistance',
        detail: { distance: round2(dist), min: config.minLiquidationDistancePct },
      });
    } else if (dist < config.minLiquidationDistancePct * 1.2) {
      violations.push({
        kind: 'liquidationDistance',
        level: 'warning',
        messageKey: 'portfolioRisk.warning.liquidationDistance',
        detail: { distance: round2(dist), min: config.minLiquidationDistancePct },
      });
    }
  }

  const drawdownLimitUsd = resolveDailyDrawdownLimitUsd(config, aggregate.totalEquityUsd);
  if (drawdownLimitUsd != null && aggregate.dailyPnlUsd < 0) {
    const loss = Math.abs(aggregate.dailyPnlUsd);
    if (loss >= drawdownLimitUsd) {
      violations.push({
        kind: 'dailyDrawdown',
        level: 'violation',
        messageKey: 'portfolioRisk.violation.dailyDrawdown',
        detail: { pnl: round2(aggregate.dailyPnlUsd), limit: round2(drawdownLimitUsd) },
      });
    } else if (loss >= drawdownLimitUsd * WARNING_RATIO) {
      violations.push({
        kind: 'dailyDrawdown',
        level: 'warning',
        messageKey: 'portfolioRisk.warning.dailyDrawdown',
        detail: { pnl: round2(aggregate.dailyPnlUsd), limit: round2(drawdownLimitUsd) },
      });
    }
  }

  return {
    status: worstLevel(violations),
    violations,
    aggregate,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function portfolioRiskViolationsForTelegram(
  evaluation: PortfolioRiskEvaluation,
): PortfolioRiskViolation[] {
  return evaluation.violations.filter((v: PortfolioRiskViolation) => v.level === 'violation');
}
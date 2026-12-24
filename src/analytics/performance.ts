import { getTradePnl, isTradeClosed, isTradeOpen, type Trade } from '@/types';
import { rMultipleForTrade } from '@/analytics/risk';
import { closedTradeTimeMs } from '@/analytics/tradeTime';
import type { ClosedTradePoint, PerformanceSummary } from '@/analytics/types';

/** Build closed-trade points with journal PnL (same rules as the journal). */
export function collectClosedPoints(
  trades: Trade[],
  prices?: Map<string, number>,
): ClosedTradePoint[] {
  const out: ClosedTradePoint[] = [];
  for (const trade of trades) {
    if (!isTradeClosed(trade)) continue;
    const { pnl, pnlPct } = getTradePnl(trade, prices);
    const timeMs = closedTradeTimeMs(trade);
    if (!Number.isFinite(timeMs)) continue;
    const { r, kind } = rMultipleForTrade(trade, pnl);
    out.push({
      trade,
      pnl,
      pnlPct,
      timeMs,
      rMultiple: r,
      riskKind: kind,
    });
  }
  out.sort((a, b) => a.timeMs - b.timeMs || a.trade.id.localeCompare(b.trade.id));
  return out;
}

export function summarizePerformance(
  trades: Trade[],
  prices?: Map<string, number>,
): PerformanceSummary {
  const openCount = trades.filter(isTradeOpen).length;
  const closed = collectClosedPoints(trades, prices);
  const closedCount = closed.length;

  if (closedCount === 0) {
    return {
      closedCount: 0,
      openCount,
      totalPnl: 0,
      wins: 0,
      losses: 0,
      breakeven: 0,
      winRate: null,
      avgWin: null,
      avgLoss: null,
      profitFactor: null,
      expectancy: null,
      avgR: null,
      rSampleCount: 0,
      marginFallbackCount: 0,
      rNoRiskCount: 0,
      rRiskAmountCount: 0,
      rStopLossCount: 0,
    };
  }

  let totalPnl = 0;
  let wins = 0;
  let losses = 0;
  let breakeven = 0;
  let winSum = 0;
  let lossSum = 0;
  let rSum = 0;
  let rSampleCount = 0;
  let marginFallbackCount = 0;
  let rRiskAmountCount = 0;
  let rStopLossCount = 0;

  for (const point of closed) {
    totalPnl += point.pnl;
    if (point.pnl > 0) {
      wins += 1;
      winSum += point.pnl;
    } else if (point.pnl < 0) {
      losses += 1;
      lossSum += point.pnl;
    } else {
      breakeven += 1;
    }
    if (point.rMultiple != null) {
      rSum += point.rMultiple;
      rSampleCount += 1;
      if (point.riskKind === 'margin') marginFallbackCount += 1;
      else if (point.riskKind === 'riskAmount') rRiskAmountCount += 1;
      else if (point.riskKind === 'stopLoss') rStopLossCount += 1;
    }
  }

  const grossWins = winSum;
  const grossLossAbs = Math.abs(lossSum);
  let profitFactor: number | null = null;
  if (grossLossAbs > 0) profitFactor = grossWins / grossLossAbs;
  else if (grossWins > 0) profitFactor = null; // undefined / infinite — surface as null

  return {
    closedCount,
    openCount,
    totalPnl,
    wins,
    losses,
    breakeven,
    winRate: (wins / closedCount) * 100,
    avgWin: wins > 0 ? winSum / wins : null,
    avgLoss: losses > 0 ? lossSum / losses : null,
    profitFactor,
    expectancy: totalPnl / closedCount,
    avgR: rSampleCount > 0 ? rSum / rSampleCount : null,
    rSampleCount,
    marginFallbackCount,
    rNoRiskCount: closedCount - rSampleCount,
    rRiskAmountCount,
    rStopLossCount,
  };
}

import type { Trade } from '@/types';
import { riskFromStop } from '@/analytics/riskSizing';

export type TradeRiskKind = 'riskAmount' | 'stopLoss' | 'margin';

export type TradeRisk = {
  amount: number;
  kind: TradeRiskKind;
};

/**
 * Honest risk for R-multiple:
 * 1) explicit riskAmount
 * 2) |entry − stop| × size from stopLoss
 * 3) margin as legacy fallback («доходность на маржу»)
 */
export function resolveTradeRisk(trade: Trade): TradeRisk | null {
  if (trade.riskAmount != null && Number.isFinite(trade.riskAmount) && trade.riskAmount > 0) {
    return { amount: trade.riskAmount, kind: 'riskAmount' };
  }
  if (trade.stopLoss != null && Number.isFinite(trade.stopLoss)) {
    const fromStop = riskFromStop(trade.entryPrice, trade.stopLoss, trade.size);
    if (fromStop != null && fromStop > 0) {
      return { amount: fromStop, kind: 'stopLoss' };
    }
  }
  if (trade.margin != null && Number.isFinite(trade.margin) && trade.margin > 0) {
    return { amount: trade.margin, kind: 'margin' };
  }
  return null;
}

/** @deprecated prefer resolveTradeRisk — kept for callers that only need $ amount. */
export function tradeRiskUsd(trade: Trade): number | null {
  return resolveTradeRisk(trade)?.amount ?? null;
}

/** PnL / risk; null when risk is unknown or zero. */
export function rMultiple(pnl: number, riskUsd: number | null): number | null {
  if (riskUsd == null || !(riskUsd > 0) || !Number.isFinite(pnl)) return null;
  return pnl / riskUsd;
}

export function rMultipleForTrade(trade: Trade, pnl: number): {
  r: number | null;
  kind: TradeRiskKind | null;
} {
  const risk = resolveTradeRisk(trade);
  if (!risk) return { r: null, kind: null };
  return { r: rMultiple(pnl, risk.amount), kind: risk.kind };
}

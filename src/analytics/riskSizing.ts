import type { TradeSide } from '@/types';

export type RiskSizingMode = 'percent' | 'fixed';

/** Machine codes returned in `RiskSizingResult.error` (UI maps to i18n). */
export type RiskSizingErrorCode =
  | 'entry_stop_required'
  | 'entry_required'
  | 'long_stop_below_entry'
  | 'short_stop_above_entry'
  | 'deposit_risk_pct'
  | 'risk_fixed'
  | 'stop_distance';

/**
 * Parse user-typed amounts: spaces as thousand separators, comma or dot as decimal.
 * "5 000", "82 000", "0,05", "1.5", "1 234,5" → numbers.
 */
export function parseFlexibleNumber(raw: string): number {
  let s = raw.trim().replace(/\u00a0/g, ' ').replace(/\s+/g, '');
  if (!s) return NaN;
  const hasComma = s.includes(',');
  const hasDot = s.includes('.');
  if (hasComma && hasDot) {
    // Last separator is decimal (1.234,56 or 1,234.56).
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (hasComma) {
    s = s.replace(',', '.');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

export type RiskSizingInput = {
  deposit: number;
  mode: RiskSizingMode;
  /** Risk as % of deposit when mode=percent. */
  riskPercent?: number;
  /** Fixed $ risk when mode=fixed. */
  riskFixed?: number;
  entryPrice: number;
  stopLoss: number;
  takeProfit?: number;
  side: TradeSide;
};

export type RiskSizingResult = {
  ok: boolean;
  error?: RiskSizingErrorCode;
  riskAmount: number;
  stopDistance: number;
  /** Position size in asset units. */
  positionSize: number;
  /** Notional = size × entry. */
  notional: number;
  /** Notional / deposit when deposit > 0. */
  leverage: number | null;
  rewardAmount: number | null;
  /** Reward / risk (R:R). */
  rewardRiskRatio: number | null;
};

/**
 * Position size from deposit risk and stop distance.
 * size = riskAmount / |entry − stop|; notional = size × entry.
 */
export function calculateRiskPosition(input: RiskSizingInput): RiskSizingResult {
  const empty = (error: RiskSizingErrorCode): RiskSizingResult => ({
    ok: false,
    error,
    riskAmount: 0,
    stopDistance: 0,
    positionSize: 0,
    notional: 0,
    leverage: null,
    rewardAmount: null,
    rewardRiskRatio: null,
  });

  const { deposit, mode, entryPrice, stopLoss, takeProfit, side } = input;
  if (!(entryPrice > 0)) {
    return empty('entry_required');
  }
  if (!(stopLoss > 0)) {
    return empty('entry_stop_required');
  }
  if (side === 'long' && !(stopLoss < entryPrice)) {
    return empty('long_stop_below_entry');
  }
  if (side === 'short' && !(stopLoss > entryPrice)) {
    return empty('short_stop_above_entry');
  }

  let riskAmount = 0;
  if (mode === 'percent') {
    const pct = input.riskPercent ?? 0;
    if (!(deposit > 0) || !(pct > 0)) return empty('deposit_risk_pct');
    riskAmount = (deposit * pct) / 100;
  } else {
    riskAmount = input.riskFixed ?? 0;
    if (!(riskAmount > 0)) return empty('risk_fixed');
  }

  const stopDistance = Math.abs(entryPrice - stopLoss);
  if (!(stopDistance > 0)) return empty('stop_distance');

  const positionSize = riskAmount / stopDistance;
  const notional = positionSize * entryPrice;
  const leverage = deposit > 0 ? notional / deposit : null;

  let rewardAmount: number | null = null;
  let rewardRiskRatio: number | null = null;
  if (takeProfit != null && takeProfit > 0) {
    const tpOk =
      side === 'long' ? takeProfit > entryPrice : takeProfit < entryPrice;
    if (tpOk) {
      const rewardDistance = Math.abs(takeProfit - entryPrice);
      rewardAmount = positionSize * rewardDistance;
      rewardRiskRatio = riskAmount > 0 ? rewardAmount / riskAmount : null;
    }
  }

  return {
    ok: true,
    riskAmount,
    stopDistance,
    positionSize,
    notional,
    leverage,
    rewardAmount,
    rewardRiskRatio,
  };
}

/** $ risk implied by size × |entry − stop| (when stop is set). */
export function riskFromStop(
  entryPrice: number,
  stopLoss: number,
  size: number,
): number | null {
  if (!(entryPrice > 0) || !(stopLoss > 0) || !(size > 0)) return null;
  const dist = Math.abs(entryPrice - stopLoss);
  if (!(dist > 0)) return null;
  return size * dist;
}

export type TradeSide = 'long' | 'short';

export type PositionSizeInput = {
  equity: number;
  riskPercent: number;
  entry: number;
  stopLoss: number;
  leverage?: number;
};

export type PositionSizeResult = {
  riskAmount: number;
  stopDistance: number;
  stopDistancePct: number;
  quantity: number;
  notional: number;
  margin: number;
  leverage: number;
};

export type RiskInput = {
  equity: number;
  entry: number;
  stopLoss: number;
  quantity: number;
};

export type RiskResult = {
  riskAmount: number;
  riskPercent: number;
  stopDistance: number;
  stopDistancePct: number;
  notional: number;
};

export type RrInput = {
  entry: number;
  stopLoss: number;
  takeProfit: number;
  quantity?: number;
};

export type RrResult = {
  riskPerUnit: number;
  rewardPerUnit: number;
  rr: number;
  riskAmount: number | null;
  rewardAmount: number | null;
};

export type TpLevel = {
  key: 'tp1' | 'tp2' | 'tp3';
  rMultiple: number;
  price: number;
  rewardPerUnit: number;
  rewardAmount: number | null;
};

export type TakeProfitLevelsResult = {
  side: TradeSide;
  riskPerUnit: number;
  levels: TpLevel[];
};

const DEFAULT_TP_MULTIPLES = [1, 2, 3] as const;

function finitePositive(n: number): boolean {
  return Number.isFinite(n) && n > 0;
}

export function inferSide(entry: number, stopLoss: number): TradeSide | null {
  if (!finitePositive(entry) || !Number.isFinite(stopLoss) || stopLoss <= 0) return null;
  if (stopLoss < entry) return 'long';
  if (stopLoss > entry) return 'short';
  return null;
}

/** TP1/TP2/TP3 = entry ± R×1/2/3, где R = |entry − stop|. */
export function calcTakeProfitLevels(input: {
  entry: number;
  stopLoss: number;
  quantity?: number;
  multiples?: readonly number[];
}): TakeProfitLevelsResult | null {
  if (!finitePositive(input.entry) || !finitePositive(input.stopLoss)) return null;
  const side = inferSide(input.entry, input.stopLoss);
  if (!side) return null;

  const riskPerUnit = Math.abs(input.entry - input.stopLoss);
  if (riskPerUnit <= 0) return null;

  const quantity =
    input.quantity != null && finitePositive(input.quantity) ? input.quantity : null;
  const multiples = input.multiples?.length ? input.multiples : DEFAULT_TP_MULTIPLES;
  const keys: Array<TpLevel['key']> = ['tp1', 'tp2', 'tp3'];

  const levels: TpLevel[] = [];
  for (let i = 0; i < Math.min(3, multiples.length); i++) {
    const rMultiple = multiples[i]!;
    if (!Number.isFinite(rMultiple) || rMultiple <= 0) continue;
    const rewardPerUnit = riskPerUnit * rMultiple;
    const price =
      side === 'long' ? input.entry + rewardPerUnit : input.entry - rewardPerUnit;
    if (price <= 0) continue;
    levels.push({
      key: keys[i]!,
      rMultiple,
      price,
      rewardPerUnit,
      rewardAmount: quantity != null ? rewardPerUnit * quantity : null,
    });
  }

  if (levels.length === 0) return null;
  return { side, riskPerUnit, levels };
}

export function calcPositionSize(input: PositionSizeInput): PositionSizeResult | null {
  const leverage = input.leverage && input.leverage > 0 ? input.leverage : 1;
  if (
    !finitePositive(input.equity) ||
    !finitePositive(input.riskPercent) ||
    !finitePositive(input.entry) ||
    !finitePositive(input.stopLoss)
  ) {
    return null;
  }
  const stopDistance = Math.abs(input.entry - input.stopLoss);
  if (stopDistance <= 0) return null;

  const riskAmount = (input.equity * input.riskPercent) / 100;
  if (riskAmount <= 0) return null;

  const quantity = riskAmount / stopDistance;
  const notional = quantity * input.entry;
  const margin = notional / leverage;
  const stopDistancePct = (stopDistance / input.entry) * 100;

  return {
    riskAmount,
    stopDistance,
    stopDistancePct,
    quantity,
    notional,
    margin,
    leverage,
  };
}

export function calcRisk(input: RiskInput): RiskResult | null {
  if (
    !finitePositive(input.equity) ||
    !finitePositive(input.entry) ||
    !finitePositive(input.stopLoss) ||
    !finitePositive(input.quantity)
  ) {
    return null;
  }
  const stopDistance = Math.abs(input.entry - input.stopLoss);
  if (stopDistance <= 0) return null;

  const riskAmount = stopDistance * input.quantity;
  const riskPercent = (riskAmount / input.equity) * 100;
  const notional = input.quantity * input.entry;
  const stopDistancePct = (stopDistance / input.entry) * 100;

  return {
    riskAmount,
    riskPercent,
    stopDistance,
    stopDistancePct,
    notional,
  };
}

export function calcRiskReward(input: RrInput): RrResult | null {
  if (!finitePositive(input.entry) || !finitePositive(input.stopLoss) || !finitePositive(input.takeProfit)) {
    return null;
  }
  const side = inferSide(input.entry, input.stopLoss);
  if (!side) return null;

  // TP должен быть в сторону прибыли
  if (side === 'long' && input.takeProfit <= input.entry) return null;
  if (side === 'short' && input.takeProfit >= input.entry) return null;

  const riskPerUnit = Math.abs(input.entry - input.stopLoss);
  const rewardPerUnit = Math.abs(input.takeProfit - input.entry);
  if (riskPerUnit <= 0 || rewardPerUnit <= 0) return null;

  const quantity =
    input.quantity != null && finitePositive(input.quantity) ? input.quantity : null;

  return {
    riskPerUnit,
    rewardPerUnit,
    rr: rewardPerUnit / riskPerUnit,
    riskAmount: quantity != null ? riskPerUnit * quantity : null,
    rewardAmount: quantity != null ? rewardPerUnit * quantity : null,
  };
}

export function parseCalcNumber(raw: string): number | null {
  const normalized = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (!normalized) return null;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

/** Объём в монетах из размера ордера в $ */
export function quantityFromNotional(notionalUsd: number, entry: number): number | null {
  if (!finitePositive(notionalUsd) || !finitePositive(entry)) return null;
  return notionalUsd / entry;
}

export function marginFromNotional(notionalUsd: number, leverage: number): number | null {
  const lev = leverage > 0 ? leverage : 1;
  if (!finitePositive(notionalUsd)) return null;
  return notionalUsd / lev;
}

/** Максимальный номинал ≈ депозит × плечо */
export function maxNotionalFromEquity(equity: number, leverage: number): number | null {
  const lev = leverage > 0 ? leverage : 1;
  if (!finitePositive(equity)) return null;
  return equity * lev;
}

export function stopPriceFromLossUsd(input: {
  side: TradeSide;
  entry: number;
  quantity: number;
  lossUsd: number;
}): number | null {
  if (!finitePositive(input.entry) || !finitePositive(input.quantity) || !finitePositive(input.lossUsd)) {
    return null;
  }
  const distance = input.lossUsd / input.quantity;
  const stop = input.side === 'long' ? input.entry - distance : input.entry + distance;
  return stop > 0 ? stop : null;
}

export function lossUsdFromStopPrice(input: {
  side: TradeSide;
  entry: number;
  quantity: number;
  stopLoss: number;
}): number | null {
  if (!finitePositive(input.entry) || !finitePositive(input.quantity) || !finitePositive(input.stopLoss)) {
    return null;
  }
  if (input.side === 'long' && input.stopLoss >= input.entry) return null;
  if (input.side === 'short' && input.stopLoss <= input.entry) return null;
  return Math.abs(input.entry - input.stopLoss) * input.quantity;
}

export function tpPriceFromGainUsd(input: {
  side: TradeSide;
  entry: number;
  quantity: number;
  gainUsd: number;
}): number | null {
  if (!finitePositive(input.entry) || !finitePositive(input.quantity) || !finitePositive(input.gainUsd)) {
    return null;
  }
  const distance = input.gainUsd / input.quantity;
  const tp = input.side === 'long' ? input.entry + distance : input.entry - distance;
  return tp > 0 ? tp : null;
}

export function gainUsdFromTpPrice(input: {
  side: TradeSide;
  entry: number;
  quantity: number;
  takeProfit: number;
}): number | null {
  if (!finitePositive(input.entry) || !finitePositive(input.quantity) || !finitePositive(input.takeProfit)) {
    return null;
  }
  if (input.side === 'long' && input.takeProfit <= input.entry) return null;
  if (input.side === 'short' && input.takeProfit >= input.entry) return null;
  return Math.abs(input.takeProfit - input.entry) * input.quantity;
}

export type LiquidationMode = 'margin' | 'equity';

/**
 * Оценка цены ликвидации (без maintenance margin биржи).
 * Убыток до liq ≈ collateralUsd; distance = collateral / qty.
 * — margin: isolated (только маржа позиции)
 * — equity: cross-подобно (весь депозит как буфер)
 */
export function estimateLiquidationPrice(input: {
  side: TradeSide;
  entry: number;
  quantity: number;
  collateralUsd: number;
}): number | null {
  if (
    !finitePositive(input.entry) ||
    !finitePositive(input.quantity) ||
    !finitePositive(input.collateralUsd)
  ) {
    return null;
  }
  const distance = input.collateralUsd / input.quantity;
  const price =
    input.side === 'long' ? input.entry - distance : input.entry + distance;
  return price > 0 ? price : null;
}

/** Совместимость: liq от плеча ≈ isolated при марже = notional/lev */
export function estimateLiquidationFromLeverage(input: {
  side: TradeSide;
  entry: number;
  leverage: number;
}): number | null {
  if (!finitePositive(input.entry)) return null;
  const lev = input.leverage > 0 ? input.leverage : 1;
  if (lev <= 1) return null;
  const move = 1 / lev;
  const price = input.side === 'long' ? input.entry * (1 - move) : input.entry * (1 + move);
  return price > 0 ? price : null;
}

export function formatCalcNumber(n: number, digits = 4): string {
  if (!Number.isFinite(n)) return '';
  if (Math.abs(n) >= 1000) return n.toFixed(2);
  if (Math.abs(n) >= 1) return n.toFixed(Math.min(digits, 4));
  return n.toFixed(Math.min(digits, 6));
}

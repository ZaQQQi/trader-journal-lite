import { formatUnits } from 'viem';

/** Decode ERC-20 / native raw balance to a JS number (lossy for huge supplies — OK for UI). */
export function parseBalanceRaw(raw: bigint | string, decimals: number): number {
  try {
    const value = typeof raw === 'bigint' ? raw : BigInt(raw);
    return Number(formatUnits(value, decimals));
  } catch {
    return NaN;
  }
}

/**
 * Relative discrepancy |onchain − manual| / max(|manual|, |onchain|, ε).
 * Returns null when either side is missing / non-finite.
 */
export function amountDiscrepancyRatio(
  manualAmount: number,
  onchainAmount: number | null | undefined,
): number | null {
  if (onchainAmount == null || !Number.isFinite(onchainAmount) || !Number.isFinite(manualAmount)) {
    return null;
  }
  const denom = Math.max(Math.abs(manualAmount), Math.abs(onchainAmount), 1e-12);
  return Math.abs(onchainAmount - manualAmount) / denom;
}

/** True when discrepancy is strictly greater than threshold (default 1%). */
export function isAmountDiscrepancySignificant(
  manualAmount: number,
  onchainAmount: number | null | undefined,
  threshold = 0.01,
): boolean {
  const ratio = amountDiscrepancyRatio(manualAmount, onchainAmount);
  return ratio != null && ratio > threshold;
}

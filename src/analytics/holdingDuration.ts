import { getTradePnl, isTradeClosed, type Trade } from '@/types';
import { parseTradeTimeMs } from '@/analytics/tradeTime';
import type { HoldingDurationStats } from '@/analytics/types';

function parseIsoMs(value: string | undefined): number {
  if (!value?.trim()) return Number.NaN;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : Number.NaN;
}

/** Holding duration in ms; null when entry/exit times are missing or invalid. */
export function tradeHoldingMs(trade: Trade): number | null {
  if (!isTradeClosed(trade)) return null;
  const entryMs = Number.isFinite(parseIsoMs(trade.entryAt))
    ? parseIsoMs(trade.entryAt)
    : parseTradeTimeMs(trade.entryDate);
  const exitMs = Number.isFinite(parseIsoMs(trade.exitAt))
    ? parseIsoMs(trade.exitAt)
    : parseTradeTimeMs(trade.exitDate);
  if (!Number.isFinite(entryMs) || !Number.isFinite(exitMs)) return null;
  const delta = exitMs - entryMs;
  return delta >= 0 ? delta : null;
}

export function summarizeHoldingDuration(trades: Trade[]): HoldingDurationStats {
  let winSum = 0;
  let winN = 0;
  let lossSum = 0;
  let lossN = 0;
  let allSum = 0;
  let allN = 0;

  for (const trade of trades) {
    if (!isTradeClosed(trade)) continue;
    const ms = tradeHoldingMs(trade);
    if (ms == null) continue;
    const pnl = getTradePnl(trade).pnl;
    allSum += ms;
    allN += 1;
    if (pnl > 0) {
      winSum += ms;
      winN += 1;
    } else if (pnl < 0) {
      lossSum += ms;
      lossN += 1;
    }
  }

  return {
    avgWinMs: winN > 0 ? winSum / winN : null,
    avgLossMs: lossN > 0 ? lossSum / lossN : null,
    avgAllMs: allN > 0 ? allSum / allN : null,
    winSampleCount: winN,
    lossSampleCount: lossN,
  };
}
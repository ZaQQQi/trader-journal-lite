import type { ClosedTradePoint, DrawdownStats, EquityPoint } from '@/analytics/types';

/**
 * Cumulative equity from closed points (already sorted by time).
 * Drawdown is equity − running peak (≤ 0).
 */
export function buildEquityCurve(points: ClosedTradePoint[]): EquityPoint[] {
  const curve: EquityPoint[] = [];
  let equity = 0;
  let peak = 0;

  for (const point of points) {
    equity += point.pnl;
    if (equity > peak) peak = equity;
    const drawdown = equity - peak;
    const drawdownPct = peak > 0 ? (drawdown / peak) * 100 : 0;
    curve.push({
      timeMs: point.timeMs,
      equity,
      drawdown,
      drawdownPct,
    });
  }

  return curve;
}

export function computeMaxDrawdown(curve: EquityPoint[]): DrawdownStats {
  if (curve.length === 0) {
    return {
      maxDrawdown: 0,
      maxDrawdownPct: 0,
      durationMs: null,
      peakEquity: 0,
      troughEquity: 0,
    };
  }

  let maxDrawdown = 0;
  let maxDrawdownPct = 0;
  let peakEquity = 0;
  let troughEquity = 0;
  let peakAtMax = 0;
  let troughAtMax = 0;

  let underwaterStart: number | null = null;
  let longestMs: number | null = null;
  let lastTime = curve[0]!.timeMs;

  for (const point of curve) {
    lastTime = point.timeMs;
    const ddMag = -point.drawdown;
    if (ddMag > maxDrawdown) {
      maxDrawdown = ddMag;
      maxDrawdownPct = -point.drawdownPct;
      peakAtMax = point.equity - point.drawdown;
      troughAtMax = point.equity;
    }

    if (point.drawdown < 0) {
      if (underwaterStart == null) underwaterStart = point.timeMs;
    } else if (underwaterStart != null) {
      const dur = point.timeMs - underwaterStart;
      if (longestMs == null || dur > longestMs) longestMs = dur;
      underwaterStart = null;
    }
  }

  if (underwaterStart != null) {
    const dur = lastTime - underwaterStart;
    if (longestMs == null || dur > longestMs) longestMs = dur;
  }

  peakEquity = peakAtMax;
  troughEquity = troughAtMax;

  return {
    maxDrawdown,
    maxDrawdownPct,
    durationMs: longestMs,
    peakEquity,
    troughEquity,
  };
}

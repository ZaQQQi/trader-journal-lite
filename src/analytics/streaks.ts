import type { ClosedTradePoint, StreakStats } from '@/analytics/types';

/** Win/loss streaks on closed points sorted by exit time (breakeven breaks streak). */
export function computeStreaks(points: ClosedTradePoint[]): StreakStats {
  if (points.length === 0) {
    return { maxWinStreak: 0, maxLossStreak: 0, currentStreak: 0, currentKind: null };
  }

  let maxWin = 0;
  let maxLoss = 0;
  let runWin = 0;
  let runLoss = 0;

  for (const p of points) {
    if (p.pnl > 0) {
      runWin += 1;
      runLoss = 0;
      maxWin = Math.max(maxWin, runWin);
    } else if (p.pnl < 0) {
      runLoss += 1;
      runWin = 0;
      maxLoss = Math.max(maxLoss, runLoss);
    } else {
      runWin = 0;
      runLoss = 0;
    }
  }

  const last = points[points.length - 1]!;
  let currentKind: 'win' | 'loss' | null = null;
  let currentStreak = 0;
  if (last.pnl > 0) {
    currentKind = 'win';
    for (let i = points.length - 1; i >= 0; i -= 1) {
      if (points[i]!.pnl > 0) currentStreak += 1;
      else break;
    }
  } else if (last.pnl < 0) {
    currentKind = 'loss';
    for (let i = points.length - 1; i >= 0; i -= 1) {
      if (points[i]!.pnl < 0) currentStreak += 1;
      else break;
    }
  }

  return { maxWinStreak: maxWin, maxLossStreak: maxLoss, currentStreak, currentKind };
}
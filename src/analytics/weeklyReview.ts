import { GOALS_LIMITS_TZ } from '@/goalsLimitsTypes';
import { closedTradeTimeMs } from '@/analytics/tradeTime';
import {
  calendarWeekRangeByOffset,
  type WeeklyReviewWeekId,
  zonedWeekdayIndex,
} from '@/analytics/weeklyReviewTime';
import { summarizePerformance } from '@/analytics/performance';
import { getTradePnl, isTradeClosed, type Trade } from '@/types';

const DOW_KEYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export type WeeklyReviewCoinRow = {
  asset: string;
  trades: number;
  pnl: number;
};

export type WeeklyReviewDayRow = {
  key: (typeof DOW_KEYS)[number];
  trades: number;
  pnl: number;
};

export type WeeklyReviewDelta = {
  closedCount: number | null;
  winRate: number | null;
  totalPnl: number | null;
  profitFactor: number | null;
};

export type WeeklyReviewSummary = {
  week: WeeklyReviewWeekId;
  timeZone: string;
  startMs: number;
  endMsExclusive: number;
  closedCount: number;
  winRate: number | null;
  totalPnl: number;
  profitFactor: number | null;
  bestTrade: { asset: string; pnl: number } | null;
  worstTrade: { asset: string; pnl: number } | null;
  byCoin: WeeklyReviewCoinRow[];
  byDay: WeeklyReviewDayRow[];
  deltaVsPrevious: WeeklyReviewDelta;
};

function closedTradesInRange(
  trades: readonly Trade[],
  startMs: number,
  endMsExclusive: number,
): Trade[] {
  const out: Trade[] = [];
  for (const trade of trades) {
    if (!isTradeClosed(trade)) continue;
    const closedMs = closedTradeTimeMs(trade);
    if (!Number.isFinite(closedMs)) continue;
    if (closedMs < startMs || closedMs >= endMsExclusive) continue;
    out.push(trade);
  }
  return out;
}

function summarizeBestWorst(trades: Trade[], prices?: Map<string, number>) {
  let best: { asset: string; pnl: number } | null = null;
  let worst: { asset: string; pnl: number } | null = null;
  for (const trade of trades) {
    const { pnl } = getTradePnl(trade, prices);
    const asset = trade.asset.replace(/^xyz:/i, '').toUpperCase();
    if (!best || pnl > best.pnl) best = { asset, pnl };
    if (!worst || pnl < worst.pnl) worst = { asset, pnl };
  }
  return { best, worst };
}

function buildCoinBreakdown(trades: Trade[], prices?: Map<string, number>): WeeklyReviewCoinRow[] {
  const byAsset = new Map<string, { trades: number; pnl: number }>();
  for (const trade of trades) {
    const asset = trade.asset.replace(/^xyz:/i, '').toUpperCase();
    const row = byAsset.get(asset) ?? { trades: 0, pnl: 0 };
    row.trades += 1;
    row.pnl += getTradePnl(trade, prices).pnl;
    byAsset.set(asset, row);
  }
  return [...byAsset.entries()]
    .map(([asset, row]) => ({ asset, trades: row.trades, pnl: row.pnl }))
    .sort((a, b) => Math.abs(b.pnl) - Math.abs(a.pnl) || a.asset.localeCompare(b.asset));
}

function buildDayBreakdown(
  trades: Trade[],
  timeZone: string,
  prices?: Map<string, number>,
): WeeklyReviewDayRow[] {
  const rows = new Map<(typeof DOW_KEYS)[number], { trades: number; pnl: number }>();
  for (const key of DOW_KEYS) rows.set(key, { trades: 0, pnl: 0 });
  for (const trade of trades) {
    const closedMs = closedTradeTimeMs(trade);
    const index = zonedWeekdayIndex(closedMs, timeZone);
    const key = DOW_KEYS[index] ?? 'Mon';
    const bucket = rows.get(key)!;
    bucket.trades += 1;
    bucket.pnl += getTradePnl(trade, prices).pnl;
  }
  return DOW_KEYS.map((key) => {
    const row = rows.get(key)!;
    return { key, trades: row.trades, pnl: row.pnl };
  });
}

function numericDelta(current: number | null, previous: number | null): number | null {
  if (current == null || previous == null) return null;
  return current - previous;
}

export function aggregateWeeklyReview(
  trades: readonly Trade[],
  week: WeeklyReviewWeekId,
  nowMs: number,
  prices?: Map<string, number>,
  timeZone: string = GOALS_LIMITS_TZ,
): WeeklyReviewSummary {
  const weeksAgo = week === 'current' ? 0 : 1;
  const { startMs, endMsExclusive } = calendarWeekRangeByOffset(nowMs, weeksAgo, timeZone);
  const sample = closedTradesInRange(trades, startMs, endMsExclusive);
  const performance = summarizePerformance(sample, prices);
  const { best, worst } = summarizeBestWorst(sample, prices);

  const prevRange = calendarWeekRangeByOffset(nowMs, weeksAgo + 1, timeZone);
  const prevSample = closedTradesInRange(trades, prevRange.startMs, prevRange.endMsExclusive);
  const prevPerformance = summarizePerformance(prevSample, prices);

  return {
    week,
    timeZone,
    startMs,
    endMsExclusive,
    closedCount: performance.closedCount,
    winRate: performance.winRate,
    totalPnl: performance.totalPnl,
    profitFactor: performance.profitFactor,
    bestTrade: best,
    worstTrade: worst,
    byCoin: buildCoinBreakdown(sample, prices),
    byDay: buildDayBreakdown(sample, timeZone, prices),
    deltaVsPrevious: {
      closedCount: performance.closedCount - prevPerformance.closedCount,
      winRate: numericDelta(performance.winRate, prevPerformance.winRate),
      totalPnl: performance.totalPnl - prevPerformance.totalPnl,
      profitFactor: numericDelta(performance.profitFactor, prevPerformance.profitFactor),
    },
  };
}

export function formatWeeklyReviewWeekLabel(
  summary: WeeklyReviewSummary,
  locale: string,
): string {
  const fmt = new Intl.DateTimeFormat(locale, {
    timeZone: summary.timeZone,
    day: '2-digit',
    month: 'short',
  });
  const end = summary.endMsExclusive - 1;
  return `${fmt.format(summary.startMs)} – ${fmt.format(end)}`;
}
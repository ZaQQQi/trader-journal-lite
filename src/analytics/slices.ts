import type { Trade } from '@/types';
import { tradeVenueKey } from '@/analytics/filterTrades';
import type { ClosedTradePoint, SliceRow } from '@/analytics/types';
import { toDateKeyLocal } from '@/analytics/tradeTime';

export const CHECKLIST_COMPLETE_KEY = 'checklist_complete';
export const CHECKLIST_INCOMPLETE_KEY = 'checklist_incomplete';
export const CHECKLIST_MISSING_KEY = 'checklist_missing';

function finishRows(map: Map<string, { pnl: number; wins: number; losses: number; count: number }>): SliceRow[] {
  const rows: SliceRow[] = [];
  for (const [key, agg] of map) {
    rows.push({
      key,
      count: agg.count,
      pnl: agg.pnl,
      wins: agg.wins,
      losses: agg.losses,
      winRate: agg.count > 0 ? (agg.wins / agg.count) * 100 : null,
      avgPnl: agg.count > 0 ? agg.pnl / agg.count : null,
    });
  }
  rows.sort((a, b) => b.pnl - a.pnl || a.key.localeCompare(b.key));
  return rows;
}

function bump(
  map: Map<string, { pnl: number; wins: number; losses: number; count: number }>,
  key: string,
  pnl: number,
) {
  const prev = map.get(key) ?? { pnl: 0, wins: 0, losses: 0, count: 0 };
  prev.pnl += pnl;
  prev.count += 1;
  if (pnl > 0) prev.wins += 1;
  else if (pnl < 0) prev.losses += 1;
  map.set(key, prev);
}

/**
 * Dimension key for a closed trade.
 * Prefer first tag when present; else venue · instrumentType · asset.
 */
export function setupSliceKey(trade: Trade): string {
  const tag = trade.tags?.[0]?.trim();
  if (tag) return tag;
  const venue = tradeVenueKey(trade);
  return `${venue} · ${trade.instrumentType} · ${trade.asset}`;
}

export function isChecklistComplete(trade: Trade): boolean | null {
  const items = trade.checklist;
  if (!items || items.length === 0) return null;
  return items.every((item) => item.done);
}

export function sliceBySetup(points: ClosedTradePoint[]): SliceRow[] {
  const map = new Map<string, { pnl: number; wins: number; losses: number; count: number }>();
  for (const p of points) bump(map, setupSliceKey(p.trade), p.pnl);
  return finishRows(map);
}

export function sliceByVenue(points: ClosedTradePoint[]): SliceRow[] {
  const map = new Map<string, { pnl: number; wins: number; losses: number; count: number }>();
  for (const p of points) bump(map, tradeVenueKey(p.trade), p.pnl);
  return finishRows(map);
}

export function sliceBySide(points: ClosedTradePoint[]): SliceRow[] {
  const map = new Map<string, { pnl: number; wins: number; losses: number; count: number }>();
  for (const p of points) bump(map, p.trade.side || 'long', p.pnl);
  return finishRows(map);
}

export function sliceByAsset(points: ClosedTradePoint[]): SliceRow[] {
  const map = new Map<string, { pnl: number; wins: number; losses: number; count: number }>();
  for (const p of points) bump(map, p.trade.asset || '—', p.pnl);
  return finishRows(map);
}

/** YYYY-MM local month buckets. */
export function sliceByMonth(points: ClosedTradePoint[]): SliceRow[] {
  const map = new Map<string, { pnl: number; wins: number; losses: number; count: number }>();
  for (const p of points) {
    const day = toDateKeyLocal(p.timeMs);
    const monthKey = day.slice(0, 7);
    bump(map, monthKey, p.pnl);
  }
  const rows = finishRows(map);
  rows.sort((a, b) => a.key.localeCompare(b.key));
  return rows;
}

/** One row per tag (trade can appear in multiple tag buckets). */
export function sliceByTags(points: ClosedTradePoint[]): SliceRow[] {
  const map = new Map<string, { pnl: number; wins: number; losses: number; count: number }>();
  for (const p of points) {
    const tags = p.trade.tags?.filter((t) => t.trim()) ?? [];
    if (tags.length === 0) bump(map, '—', p.pnl);
    else for (const tag of tags) bump(map, tag, p.pnl);
  }
  return finishRows(map);
}

export function sliceByMistakes(points: ClosedTradePoint[]): SliceRow[] {
  const map = new Map<string, { pnl: number; wins: number; losses: number; count: number }>();
  for (const p of points) {
    const mistakes = p.trade.mistakes?.filter((t) => t.trim()) ?? [];
    if (mistakes.length === 0) bump(map, '—', p.pnl);
    else for (const m of mistakes) bump(map, m, p.pnl);
  }
  return finishRows(map);
}

export function sliceByEmotion(points: ClosedTradePoint[]): SliceRow[] {
  const map = new Map<string, { pnl: number; wins: number; losses: number; count: number }>();
  for (const p of points) {
    bump(map, p.trade.emotion ?? '—', p.pnl);
  }
  return finishRows(map);
}

export function sliceByChecklist(points: ClosedTradePoint[]): SliceRow[] {
  const map = new Map<string, { pnl: number; wins: number; losses: number; count: number }>();
  for (const p of points) {
    const complete = isChecklistComplete(p.trade);
    const key =
      complete === true
        ? CHECKLIST_COMPLETE_KEY
        : complete === false
          ? CHECKLIST_INCOMPLETE_KEY
          : CHECKLIST_MISSING_KEY;
    bump(map, key, p.pnl);
  }
  return finishRows(map);
}

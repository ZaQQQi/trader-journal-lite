import type { CalendarDayCell, ClosedTradePoint, DowHourGridCell, HeatCell } from '@/analytics/types';
import { toDateKeyLocal } from '@/analytics/tradeTime';

/** Day-of-week × hour heatmap (local timezone). Dates without time land on hour 0. */
export function buildDowHourHeatmap(points: ClosedTradePoint[]): HeatCell[] {
  const map = new Map<string, HeatCell>();

  for (const point of points) {
    const d = new Date(point.timeMs);
    const dow = d.getDay();
    const hour = d.getHours();
    const key = `${dow}:${hour}`;
    const prev = map.get(key);
    if (prev) {
      prev.pnl += point.pnl;
      prev.count += 1;
    } else {
      map.set(key, { dow, hour, pnl: point.pnl, count: 1 });
    }
  }

  return [...map.values()].sort((a, b) => a.dow - b.dow || a.hour - b.hour);
}

/** Calendar heatmap keyed by local YYYY-MM-DD. */
export function buildCalendarHeatmap(points: ClosedTradePoint[]): CalendarDayCell[] {
  const map = new Map<string, CalendarDayCell>();

  for (const point of points) {
    const dateKey = toDateKeyLocal(point.timeMs);
    const prev = map.get(dateKey);
    if (prev) {
      prev.pnl += point.pnl;
      prev.count += 1;
    } else {
      map.set(dateKey, { dateKey, pnl: point.pnl, count: 1 });
    }
  }

  return [...map.values()].sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}

/** Dense 7×24 grid for UI (missing cells → pnl 0, count 0). */
export function denseDowHourGrid(cells: HeatCell[]): DowHourGridCell[][] {
  const grid = Array.from({ length: 7 }, () =>
    Array.from({ length: 24 }, (): DowHourGridCell => ({ pnl: 0, count: 0 })),
  );
  for (const cell of cells) {
    if (cell.dow >= 0 && cell.dow < 7 && cell.hour >= 0 && cell.hour < 24) {
      grid[cell.dow]![cell.hour] = { pnl: cell.pnl, count: cell.count };
    }
  }
  return grid;
}

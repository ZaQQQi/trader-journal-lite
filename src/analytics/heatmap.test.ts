import { describe, expect, it } from 'vitest';
import {
  buildCalendarHeatmap,
  buildDowHourHeatmap,
  denseDowHourGrid,
} from '@/analytics/heatmap';
import type { ClosedTradePoint } from '@/analytics/types';
import { makeTrade } from '@/analytics/testFixtures';

function pt(iso: string, pnl: number): ClosedTradePoint {
  return {
    trade: makeTrade({ id: iso, exitDate: iso, exitPrice: 1, entryPrice: 1 }),
    pnl,
    pnlPct: 0,
    timeMs: Date.parse(iso),
    rMultiple: null,
    riskKind: null,
  };
}

describe('heatmap', () => {
  it('empty → empty', () => {
    expect(buildDowHourHeatmap([])).toEqual([]);
    expect(buildCalendarHeatmap([])).toEqual([]);
  });

  it('aggregates by local calendar day', () => {
    const cells = buildCalendarHeatmap([
      pt('2026-03-10T10:00:00', 5),
      pt('2026-03-10T18:00:00', -2),
      pt('2026-03-11T12:00:00', 1),
    ]);
    expect(cells).toHaveLength(2);
    const d10 = cells.find((c) => c.dateKey.endsWith('03-10') || c.dateKey.includes('03-10'));
    expect(d10?.pnl).toBe(3);
    expect(d10?.count).toBe(2);
  });

  it('builds dow×hour cells and dense grid', () => {
    const cells = buildDowHourHeatmap([pt('2026-03-10T15:30:00', 7)]);
    expect(cells).toHaveLength(1);
    expect(cells[0]?.hour).toBe(15);
    expect(cells[0]?.pnl).toBe(7);
    const grid = denseDowHourGrid(cells);
    expect(grid).toHaveLength(7);
    expect(grid[0]).toHaveLength(24);
    expect(grid[cells[0]!.dow]![15]).toEqual({ pnl: 7, count: 1 });
  });

  it('date-only strings land on local midnight hour', () => {
    const cells = buildDowHourHeatmap([pt('2026-06-01', 4)]);
    expect(cells[0]?.hour).toBe(new Date(Date.parse('2026-06-01')).getHours());
  });
});

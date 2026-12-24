import { describe, expect, it } from 'vitest';
import {
  GOLD_DASH_CHART_GRID_MIN_H,
  GOLD_DASH_LAYOUT_VERSION,
  applyChartGridToLayout,
  applyMosaicToLayout,
  blocksGeomEqual,
  defaultChartPanes,
  defaultGoldDashboardLayout,
  defaultWatchlistFromTrades,
  layoutToMosaic,
  mosaicHasCollisions,
  normalizeGoldDashChartPanes,
  normalizeGoldDashboardLayout,
  normalizeGoldDashboardWatchlist,
  packLayoutPrefs,
} from '@/goldDashboard/goldDashboardLayout';

describe('goldDashboardLayout', () => {
  it('default mosaic enables the six-row home set', () => {
    const layout = defaultGoldDashboardLayout();
    const byId = Object.fromEntries(layout.blocks.map((b) => [b.id, b]));
    expect(layout.version).toBe(GOLD_DASH_LAYOUT_VERSION);
    expect(byId.accountBalance?.enabled).toBe(true);
    expect(byId.openPositions?.enabled).toBe(true);
    expect(byId.orders?.enabled).toBe(true);
    expect(byId.chart?.enabled).toBe(true);
    expect(byId.movers?.enabled).toBe(true);
    expect(byId.openInterest?.enabled).toBe(true);
    expect(byId.pnlCalendar?.enabled).toBe(true);
    expect(byId.upcomingEvents?.enabled).toBe(true);
    expect(byId.marketSessions?.enabled).toBe(true);
    expect(byId.pnlByVenue?.enabled).toBe(true);
    expect(byId.recent?.enabled).toBe(false);
    expect(byId.spotPortfolio?.enabled).toBe(false);
    expect(byId.pnlByDays?.w).toBeGreaterThanOrEqual(6);
    expect(byId.pnlByDays?.x).toBe(0);
  });

  it('default mosaic has no collisions', () => {
    const mosaic = layoutToMosaic(defaultGoldDashboardLayout().blocks);
    expect(mosaic.length).toBeGreaterThan(8);
    expect(mosaicHasCollisions(mosaic)).toBe(false);
  });

  it('packs enabled blocks without collisions or holes at y=0', () => {
    const packed = packLayoutPrefs(defaultGoldDashboardLayout());
    const mosaic = layoutToMosaic(packed.blocks);
    expect(Math.min(...mosaic.map((m) => m.y))).toBe(0);
    expect(mosaicHasCollisions(mosaic)).toBe(false);
  });

  it('layoutToMosaic keeps saved coords when collision-free (no re-pack)', () => {
    const packed = packLayoutPrefs(defaultGoldDashboardLayout());
    const chartBefore = packed.blocks.find((b) => b.id === 'chart')!;
    const nudged = {
      ...packed,
      blocks: packed.blocks.map((b) =>
        b.id === 'chart' ? { ...b, h: Math.max(b.h, 12) } : b,
      ),
    };
    expect(mosaicHasCollisions(layoutToMosaic(nudged.blocks))).toBe(false);
    const mosaic = layoutToMosaic(nudged.blocks);
    const chart = mosaic.find((m) => m.i === 'chart');
    expect(chart?.h).toBe(Math.max(chartBefore.h, 12));
    expect(chart?.x).toBe(chartBefore.x);
    expect(chart?.y).toBe(chartBefore.y);
  });

  it('layoutToMosaic packs when saved coords collide', () => {
    const base = defaultGoldDashboardLayout();
    const colliding = layoutToMosaic(
      base.blocks.map((b) =>
        b.id === 'pnlByDays' || b.id === 'pnlByAssets'
          ? { ...b, enabled: true, x: 0, y: 0, w: b.id === 'pnlByDays' ? 8 : 4, h: 6 }
          : b,
      ),
    );
    expect(mosaicHasCollisions(colliding)).toBe(false);
    const days = colliding.find((m) => m.i === 'pnlByDays')!;
    const assets = colliding.find((m) => m.i === 'pnlByAssets')!;
    expect(days.x === assets.x && days.y === assets.y).toBe(false);
  });

  it('migrates v1 broken overlapping layout to collision-free v2 geom', () => {
    const layout = normalizeGoldDashboardLayout({
      version: 1,
      blocks: [
        { id: 'pnlByDays', enabled: true, x: 0, y: 0, w: 8, h: 3 },
        { id: 'movers', enabled: true, x: 0, y: 1, w: 6, h: 3 },
        { id: 'orders', enabled: true, x: 0, y: 1, w: 6, h: 3 },
        { id: 'watchlist', enabled: true, x: 2, y: 1, w: 4, h: 3 },
      ],
    });
    expect(layout.version).toBe(GOLD_DASH_LAYOUT_VERSION);
    const mosaic = layoutToMosaic(layout.blocks);
    expect(mosaicHasCollisions(mosaic)).toBe(false);
    expect(layout.blocks.find((b) => b.id === 'movers')?.enabled).toBe(true);
    expect(layout.blocks.find((b) => b.id === 'orders')?.h).toBeGreaterThanOrEqual(4);
  });

  it('normalizes unknown layout and migrates size-only prefs', () => {
    const layout = normalizeGoldDashboardLayout({
      blocks: [{ id: 'pnlByDays', enabled: false, size: 'narrow' }, { id: 'nope' }],
    });
    const pnl = layout.blocks.find((b) => b.id === 'pnlByDays');
    expect(pnl?.enabled).toBe(false);
    expect(pnl?.w).toBeLessThanOrEqual(4);
    expect(layout.blocks.some((b) => b.id === 'watchlist')).toBe(true);
    expect(layout.blocks.some((b) => b.id === 'fearGreed')).toBe(true);
    expect(mosaicHasCollisions(layoutToMosaic(layout.blocks))).toBe(false);
  });

  it('round-trips mosaic edits', () => {
    const base = defaultGoldDashboardLayout();
    const mosaic = layoutToMosaic(base.blocks);
    expect(mosaic.every((m) => m.w >= 2)).toBe(true);
    const next = applyMosaicToLayout(base, [
      ...mosaic.filter((m) => m.i !== 'pnlByDays'),
      { i: 'pnlByDays', x: 0, y: 0, w: 12, h: 6 },
    ]);
    expect(next.blocks.find((b) => b.id === 'pnlByDays')?.w).toBe(12);
    expect(next.blocks.find((b) => b.id === 'pnlByDays')?.size).toBe('wide');
  });

  it('builds watchlist open-first then closed by frequency', () => {
    const list = defaultWatchlistFromTrades([
      { asset: 'eth', open: false },
      { asset: 'btc', open: true },
      { asset: 'eth', open: false },
      { asset: 'sol', open: false },
      { asset: 'eth', open: false },
    ]);
    expect(list[0]).toBe('BTC');
    expect(list.slice(1)).toEqual(['ETH', 'SOL']);
  });

  it('treats null watchlist as auto', () => {
    expect(normalizeGoldDashboardWatchlist(null)).toBeNull();
    expect(normalizeGoldDashboardWatchlist(['btc', 'BTC', ' eth '])).toEqual(['BTC', 'ETH']);
  });

  it('preserves trades UI prefs across version migrate', () => {
    const layout = normalizeGoldDashboardLayout({
      version: 3,
      tradesMode: 'open',
      tradesLive: false,
      blockPeriods: { pnlByDays: '1y' },
      calendarMonth: '2026-03',
      blocks: defaultGoldDashboardLayout().blocks.map((b) => ({ ...b, h: Math.max(2, b.h - 1) })),
    });
    expect(layout.version).toBe(GOLD_DASH_LAYOUT_VERSION);
    expect(layout.tradesMode).toBe('open');
    expect(layout.tradesLive).toBe(false);
    expect(layout.blockPeriods?.pnlByDays).toBe('1y');
    expect(layout.calendarMonth).toBe('2026-03');
    expect(mosaicHasCollisions(layoutToMosaic(layout.blocks))).toBe(false);
  });

  it('2D-packs optional market blocks without large holes', () => {
    const base = defaultGoldDashboardLayout();
    const withOptional = {
      ...base,
      blocks: base.blocks.map((b) =>
        b.id === 'fearGreed' || b.id === 'btcDominance' || b.id === 'marketFunding'
          ? { ...b, enabled: true }
          : b,
      ),
    };
    const packed = packLayoutPrefs(withOptional);
    const mosaic = layoutToMosaic(packed.blocks);
    expect(mosaicHasCollisions(mosaic)).toBe(false);
    const byId = Object.fromEntries(mosaic.map((m) => [m.i, m]));
    const fng = byId.fearGreed!;
    const btc = byId.btcDominance!;
    const fund = byId.marketFunding!;
    // Same row when widths fit: no empty 3-col gap beside FNG before BTC
    expect(fng.y).toBe(btc.y);
    expect(fng.x + fng.w).toBe(btc.x);
    expect(fund.y === fng.y || fund.y === fng.y + fng.h).toBe(true);
  });

  it('normalizes chart panes/grid and grows chart height for 2×2', () => {
    expect(defaultChartPanes(['eth']).map((p) => p.asset)).toEqual(['ETH', 'BTC', 'SOL', 'HYPE']);
    const panes = normalizeGoldDashChartPanes(
      [{ asset: 'sol', interval: '15' }, { asset: 'x' }],
      ['LINK'],
    );
    expect(panes).toHaveLength(4);
    expect(panes[0]).toEqual({ asset: 'SOL', interval: '15' });
    expect(panes[1]?.asset).toBeTruthy();

    const base = defaultGoldDashboardLayout();
    const shortChart = {
      ...base,
      blocks: base.blocks.map((b) => (b.id === 'chart' ? { ...b, h: 7 } : b)),
    };
    const next = applyChartGridToLayout(shortChart, 4);
    expect(next.chartGrid).toBe(4);
    expect(next.blocks.find((b) => b.id === 'chart')?.h).toBeGreaterThanOrEqual(
      GOLD_DASH_CHART_GRID_MIN_H[4],
    );
    expect(mosaicHasCollisions(layoutToMosaic(next.blocks))).toBe(false);
  });

  it('stamps schema version without repacking a valid v6 mosaic (keeps chart panes)', () => {
    const v6 = {
      version: 6,
      chartGrid: 2,
      chartPanes: [
        { asset: 'btc', interval: '15' },
        { asset: 'eth', interval: '240' },
      ],
      blocks: defaultGoldDashboardLayout().blocks.map((b) =>
        b.id === 'chart' ? { ...b, h: 7 } : b,
      ),
    };
    expect(mosaicHasCollisions(layoutToMosaic(v6.blocks))).toBe(false);
    const layout = normalizeGoldDashboardLayout(v6);
    expect(layout.version).toBe(GOLD_DASH_LAYOUT_VERSION);
    expect(layout.chartGrid).toBe(2);
    expect(layout.chartPanes?.[0]).toEqual({ asset: 'BTC', interval: '15' });
    expect(layout.chartPanes?.[1]).toEqual({ asset: 'ETH', interval: '240' });
    expect(layout.blocks.find((b) => b.id === 'chart')).toMatchObject({ h: 7 });
    expect(blocksGeomEqual(layout.blocks, v6.blocks)).toBe(true);
    expect(mosaicHasCollisions(layoutToMosaic(layout.blocks))).toBe(false);
  });

  it('keeps custom mosaic coords across schema version bump (app update simulation)', () => {
    const base = packLayoutPrefs(defaultGoldDashboardLayout());
    const custom = {
      version: 1,
      blocks: base.blocks.map((b) => {
        if (b.id === 'pnlByDays') return { ...b, x: 0, y: 0, w: 5, h: b.h };
        if (b.id === 'pnlByAssets') return { ...b, x: 5, y: 0, w: 7, h: b.h };
        return b;
      }),
    };
    expect(mosaicHasCollisions(layoutToMosaic(custom.blocks))).toBe(false);
    const once = normalizeGoldDashboardLayout(custom);
    const again = normalizeGoldDashboardLayout({ ...once, version: once.version });
    expect(once.version).toBe(GOLD_DASH_LAYOUT_VERSION);
    expect(blocksGeomEqual(once.blocks, custom.blocks)).toBe(true);
    expect(blocksGeomEqual(again.blocks, once.blocks)).toBe(true);
  });

  it('loads collision-free custom mosaic as-is (no repack on normalize/reload)', () => {
    const base = packLayoutPrefs(defaultGoldDashboardLayout());
    // Nudge top row only — still collision-free vs the packed rest.
    const custom = {
      ...base,
      version: GOLD_DASH_LAYOUT_VERSION,
      tradesMode: 'closed' as const,
      calendarMonth: '2026-11',
      blocks: base.blocks.map((b) => {
        if (b.id === 'pnlByDays') return { ...b, x: 0, y: 0, w: 6, h: b.h };
        if (b.id === 'pnlByAssets') return { ...b, x: 6, y: 0, w: 6, h: b.h };
        return b;
      }),
    };
    expect(mosaicHasCollisions(layoutToMosaic(custom.blocks))).toBe(false);
    const loaded = normalizeGoldDashboardLayout(custom);
    expect(loaded.blocks.find((b) => b.id === 'pnlByDays')).toMatchObject({
      x: 0,
      y: 0,
      w: 6,
    });
    expect(loaded.blocks.find((b) => b.id === 'pnlByAssets')).toMatchObject({
      x: 6,
      y: 0,
      w: 6,
    });
    expect(loaded.tradesMode).toBe('closed');
    expect(loaded.calendarMonth).toBe('2026-11');
    expect(blocksGeomEqual(loaded.blocks, custom.blocks)).toBe(true);
  });

  it('blocksGeomEqual ignores non-geometry fields', () => {
    const a = defaultGoldDashboardLayout().blocks;
    const b = a.map((block) => ({ ...block }));
    expect(blocksGeomEqual(a, b)).toBe(true);
    b[0] = { ...b[0]!, x: b[0]!.x + 1 };
    expect(blocksGeomEqual(a, b)).toBe(false);
  });

  it('UI prefs patch keeps mosaic geometry (tradesMode / period / calendar)', () => {
    const base = defaultGoldDashboardLayout();
    const mosaic = applyMosaicToLayout(base, [
      ...layoutToMosaic(base.blocks).filter((m) => m.i !== 'orders'),
      { i: 'orders', x: 0, y: 20, w: 5, h: 10 },
    ]);
    // Simulate functional prefs merge used by GoldDashboardView setters.
    const afterTrades = { ...mosaic, tradesMode: 'open' as const };
    const afterPeriod = {
      ...afterTrades,
      blockPeriods: { ...(afterTrades.blockPeriods ?? {}), pnlByDays: '1y' as const },
    };
    const afterCal = { ...afterPeriod, calendarMonth: '2026-05' };
    expect(afterCal.blocks.find((b) => b.id === 'orders')).toMatchObject({
      x: 0,
      y: 20,
      w: 5,
      h: 10,
    });
    expect(blocksGeomEqual(afterCal.blocks, mosaic.blocks)).toBe(true);
  });
});

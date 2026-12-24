import { describe, expect, it } from 'vitest';
import { APP_LAYOUT_IDS } from '@/preferencesStorageTypes';
import {
  DASHBOARD_MOSAIC_PREFS_KEY,
  isDashboardMosaicAvailableForLayout,
  layoutsWithDashboardMosaic,
} from '@/layouts/dashboardMosaicAccess';
import {
  GOLD_DASH_LAYOUT_VERSION,
  defaultGoldDashboardLayout,
  normalizeGoldDashboardLayout,
  layoutToMosaic,
  mosaicHasCollisions,
} from '@/goldDashboard/goldDashboardLayout';

describe('dashboard mosaic access', () => {
  it('is available for every app layout', () => {
    for (const layout of APP_LAYOUT_IDS) {
      expect(isDashboardMosaicAvailableForLayout(layout)).toBe(true);
    }
    expect(layoutsWithDashboardMosaic()).toEqual(APP_LAYOUT_IDS);
  });

  it('keeps a single shared prefs key (Gold-era migration without remapping)', () => {
    expect(DASHBOARD_MOSAIC_PREFS_KEY).toBe('goldDashboardLayout');
  });

  it('preserves saved Gold mosaic coords when normalizing current-version prefs', () => {
    const base = defaultGoldDashboardLayout();
    const chart = base.blocks.find((b) => b.id === 'chart')!;
    const saved = {
      version: GOLD_DASH_LAYOUT_VERSION,
      blocks: base.blocks.map((b) => ({ ...b })),
    };
    expect(mosaicHasCollisions(layoutToMosaic(saved.blocks))).toBe(false);
    const normalized = normalizeGoldDashboardLayout(saved);
    const nextChart = normalized.blocks.find((b) => b.id === 'chart')!;
    expect(nextChart.x).toBe(chart.x);
    expect(nextChart.y).toBe(chart.y);
    expect(nextChart.w).toBe(chart.w);
    expect(nextChart.h).toBe(chart.h);
    expect(normalized.version).toBe(GOLD_DASH_LAYOUT_VERSION);
  });

  it('lock→unlock simulation: normalize after reload keeps custom coords', () => {
    const base = defaultGoldDashboardLayout();
    const saved = {
      version: GOLD_DASH_LAYOUT_VERSION,
      blocks: base.blocks.map((b) => {
        if (b.id === 'pnlByDays') return { ...b, x: 0, y: 0, w: 5, h: b.h };
        if (b.id === 'pnlByAssets') return { ...b, x: 5, y: 0, w: 7, h: b.h };
        return b;
      }),
    };
    expect(mosaicHasCollisions(layoutToMosaic(saved.blocks))).toBe(false);
    const afterLock = normalizeGoldDashboardLayout(saved);
    const afterUnlock = normalizeGoldDashboardLayout(afterLock);
    expect(afterUnlock.blocks.find((b) => b.id === 'pnlByDays')).toMatchObject({
      x: 0,
      y: 0,
      w: 5,
    });
    expect(afterUnlock.blocks.find((b) => b.id === 'pnlByAssets')).toMatchObject({
      x: 5,
      y: 0,
      w: 7,
    });
  });
});


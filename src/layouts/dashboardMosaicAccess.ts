import type { AppLayoutId } from '@/preferencesStorageTypes';
import { APP_LAYOUT_IDS } from '@/preferencesStorageTypes';

/**
 * Mosaic dashboard (GoldDashboardView) is available under every app layout.
 * Block geometry lives in the shared prefs key `goldDashboardLayout` (not per layout).
 */
export function isDashboardMosaicAvailableForLayout(_layout: AppLayoutId): boolean {
  return true;
}

/** Every registered layout can open the mosaic dashboard. */
export function layoutsWithDashboardMosaic(): readonly AppLayoutId[] {
  return APP_LAYOUT_IDS;
}

/** Shared prefs field — migrating Gold-era saves keeps the same key. */
export const DASHBOARD_MOSAIC_PREFS_KEY = 'goldDashboardLayout' as const;

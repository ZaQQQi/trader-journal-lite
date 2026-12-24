/**
 * Integration: rearrange Gold mosaic → full quit flush → new launch hydrate
 * must keep the same coordinates (preferences.json is source of truth).
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  flushPreferencesAsync,
  hydratePreferencesFromDisk,
  loadPreferences,
  resetPreferencesPersistStateForTests,
  savePreferences,
  PREFERENCES_KEY,
} from '@/preferencesStorage';
import {
  GOLD_DASH_LAYOUT_VERSION,
  blocksGeomEqual,
  defaultGoldDashboardLayout,
} from '@/goldDashboard/goldDashboardLayout';

const apiGet = vi.fn();
const apiMutate = vi.fn();

vi.mock('@/apiClient', () => ({
  apiGet: (...args: unknown[]) => apiGet(...args),
  apiMutate: (...args: unknown[]) => apiMutate(...args),
  apiMutateKeepalive: vi.fn(),
}));

vi.mock('@/profileProtectedMode', () => ({
  isProfileProtectedMode: () => false,
}));

describe('Gold mosaic quit → restart (preferences.json)', () => {
  let disk: string | null;

  beforeEach(() => {
    disk = null;
    localStorage.clear();
    resetPreferencesPersistStateForTests();
    apiGet.mockImplementation(async () => {
      if (disk == null) return { status: 404, ok: false };
      return { status: 200, ok: true, text: async () => disk! };
    });
    apiMutate.mockImplementation(async (_url: string, body: string) => {
      disk = body;
      return { ok: true, status: 200 };
    });
  });

  afterEach(() => {
    localStorage.clear();
    resetPreferencesPersistStateForTests();
  });

  it('keeps custom mosaic coords across full exit and relaunch', async () => {
    await hydratePreferencesFromDisk();

    const base = defaultGoldDashboardLayout();
    const custom = {
      version: GOLD_DASH_LAYOUT_VERSION,
      blocks: base.blocks.map((b) => {
        if (b.id === 'pnlByDays') return { ...b, x: 0, y: 0, w: 5, h: b.h };
        if (b.id === 'pnlByAssets') return { ...b, x: 5, y: 0, w: 7, h: b.h };
        return b;
      }),
    };
    const prefs = { ...DEFAULT_PREFERENCES, goldDashboardLayout: custom };

    // User drag/resize → debounced save path + quit flush
    savePreferences(prefs);
    await flushPreferencesAsync(prefs);

    const beforeQuit = JSON.parse(disk!);
    expect(beforeQuit.goldDashboardLayout.blocks.find((b: { id: string }) => b.id === 'pnlByDays')).toMatchObject({
      x: 0,
      y: 0,
      w: 5,
    });
    const postsBeforeRelaunch = apiMutate.mock.calls.length;

    // Simulate full process exit: wipe renderer LS (new Chromium session can be empty/stale)
    localStorage.clear();
    resetPreferencesPersistStateForTests();
    // Stale LS from another origin/session must not override disk
    localStorage.setItem(
      PREFERENCES_KEY,
      JSON.stringify({
        ...DEFAULT_PREFERENCES,
        goldDashboardLayout: defaultGoldDashboardLayout(),
      }),
    );

    const afterRelaunch = await hydratePreferencesFromDisk();
    expect(
      afterRelaunch.goldDashboardLayout.blocks.find((b) => b.id === 'pnlByDays'),
    ).toMatchObject({ x: 0, y: 0, w: 5 });
    expect(
      afterRelaunch.goldDashboardLayout.blocks.find((b) => b.id === 'pnlByAssets'),
    ).toMatchObject({ x: 5, y: 0, w: 7 });
    expect(
      blocksGeomEqual(afterRelaunch.goldDashboardLayout.blocks, custom.blocks),
    ).toBe(true);
    expect(loadPreferences().goldDashboardLayout.blocks.find((b) => b.id === 'pnlByDays')?.w).toBe(
      5,
    );
    // Hydrate must not POST over the file
    expect(apiMutate.mock.calls.length).toBe(postsBeforeRelaunch);
  });
});

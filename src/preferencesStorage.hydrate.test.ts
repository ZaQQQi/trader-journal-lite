/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_API_PATH,
  PREFERENCES_KEY,
  PREFERENCES_LS_MIGRATE_FLAG,
  flushPreferencesAsync,
  hydratePreferencesFromDisk,
  loadPreferences,
  resetPreferencesPersistStateForTests,
  savePreferences,
  type AppPreferences,
} from '@/preferencesStorage';
import {
  GOLD_DASH_LAYOUT_VERSION,
  defaultGoldDashboardLayout,
} from '@/goldDashboard/goldDashboardLayout';

const apiGet = vi.fn();
const apiMutate = vi.fn();
const apiMutateKeepalive = vi.fn();

vi.mock('@/apiClient', () => ({
  apiGet: (...args: unknown[]) => apiGet(...args),
  apiMutate: (...args: unknown[]) => apiMutate(...args),
  apiMutateKeepalive: (...args: unknown[]) => apiMutateKeepalive(...args),
}));

vi.mock('@/profileProtectedMode', () => ({
  isProfileProtectedMode: () => false,
}));

function customLayout(w = 5) {
  const base = defaultGoldDashboardLayout();
  return {
    ...base,
    version: GOLD_DASH_LAYOUT_VERSION,
    blocks: base.blocks.map((b) => {
      if (b.id === 'pnlByDays') return { ...b, x: 0, y: 0, w, h: b.h };
      if (b.id === 'pnlByAssets') return { ...b, x: w, y: 0, w: 12 - w, h: b.h };
      return b;
    }),
  };
}

describe('preferences hydrate / flush (quit→restart)', () => {
  beforeEach(() => {
    localStorage.clear();
    resetPreferencesPersistStateForTests();
    apiGet.mockReset();
    apiMutate.mockReset();
    apiMutateKeepalive.mockReset();
    apiMutate.mockResolvedValue({ ok: true, status: 200 });
  });

  afterEach(() => {
    localStorage.clear();
    resetPreferencesPersistStateForTests();
  });

  it('seeds preferences.json from LS only when file is missing (one-shot flag)', async () => {
    const prefs = {
      ...DEFAULT_PREFERENCES,
      goldDashboardLayout: customLayout(5),
    };
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify(prefs));
    apiGet.mockResolvedValue({ status: 404, ok: false, text: async () => '' });

    const hydrated = await hydratePreferencesFromDisk();
    expect(hydrated.goldDashboardLayout.blocks.find((b) => b.id === 'pnlByDays')).toMatchObject({
      w: 5,
    });
    expect(apiMutate).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(PREFERENCES_LS_MIGRATE_FLAG)).toBe('1');

    apiMutate.mockClear();
    apiGet.mockResolvedValue({ status: 404, ok: false, text: async () => '' });
    await hydratePreferencesFromDisk();
    // Store still absent → re-seed from LS (flag alone must not block creating preferences.json)
    expect(apiMutate).toHaveBeenCalledTimes(1);
  });

  it('treats 200 {} (missing object store) as absent and migrates from LS', async () => {
    const prefs = {
      ...DEFAULT_PREFERENCES,
      theme: 'bybit' as const,
      goldDashboardLayout: customLayout(5),
    };
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify(prefs));
    apiGet.mockResolvedValue({ status: 200, ok: true, text: async () => '{}' });

    const hydrated = await hydratePreferencesFromDisk();
    expect(hydrated.theme).toBe('bybit');
    expect(hydrated.goldDashboardLayout.blocks.find((b) => b.id === 'pnlByDays')).toMatchObject({
      w: 5,
    });
    expect(apiMutate).toHaveBeenCalledTimes(1);
  });

  it('existing preferences.json wins over different custom LS (no rescue overwrite)', async () => {
    const disk = {
      ...DEFAULT_PREFERENCES,
      goldDashboardLayout: customLayout(5),
    };
    const localStale = {
      ...DEFAULT_PREFERENCES,
      goldDashboardLayout: customLayout(3),
    };
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify(localStale));
    apiGet.mockResolvedValue({
      status: 200,
      ok: true,
      text: async () => JSON.stringify(disk),
    });

    const hydrated = await hydratePreferencesFromDisk();
    expect(hydrated.goldDashboardLayout.blocks.find((b) => b.id === 'pnlByDays')).toMatchObject({
      w: 5,
    });
    expect(apiMutate).not.toHaveBeenCalled();
    expect(loadPreferences().goldDashboardLayout.blocks.find((b) => b.id === 'pnlByDays')).toMatchObject({
      w: 5,
    });
  });

  it('factory disk is kept even if LS has custom (no LS→disk overwrite)', async () => {
    const local = {
      ...DEFAULT_PREFERENCES,
      goldDashboardLayout: customLayout(5),
    };
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify(local));
    const diskDefault = {
      ...DEFAULT_PREFERENCES,
      goldDashboardLayout: defaultGoldDashboardLayout(),
    };
    apiGet.mockResolvedValue({
      status: 200,
      ok: true,
      text: async () => JSON.stringify(diskDefault),
    });

    const hydrated = await hydratePreferencesFromDisk();
    const days = hydrated.goldDashboardLayout.blocks.find((b) => b.id === 'pnlByDays')!;
    expect(days.w).toBe(defaultGoldDashboardLayout().blocks.find((b) => b.id === 'pnlByDays')!.w);
    expect(apiMutate).not.toHaveBeenCalled();
  });

  it('flushPreferencesAsync awaits disk POST (quit path)', async () => {
    await hydratePreferencesFromDisk(); // mark hydrated via 404 path
    apiGet.mockResolvedValue({ status: 404, ok: false });
    resetPreferencesPersistStateForTests();
    // force hydrated via successful file read
    apiGet.mockResolvedValue({
      status: 200,
      ok: true,
      text: async () =>
        JSON.stringify({
          ...DEFAULT_PREFERENCES,
          goldDashboardLayout: customLayout(5),
        }),
    });
    await hydratePreferencesFromDisk();

    const next = {
      ...DEFAULT_PREFERENCES,
      goldDashboardLayout: customLayout(4),
    };
    await flushPreferencesAsync(next);
    expect(apiMutate).toHaveBeenCalledWith(
      PREFERENCES_API_PATH,
      expect.stringContaining('"w":4'),
      'POST',
      expect.any(Object),
    );
    expect(loadPreferences().goldDashboardLayout.blocks.find((b) => b.id === 'pnlByDays')).toMatchObject({
      w: 4,
    });
  });

  it('savePreferences no-ops until hydrated (no default write before hydrate)', async () => {
    resetPreferencesPersistStateForTests();
    savePreferences({
      ...DEFAULT_PREFERENCES,
      goldDashboardLayout: customLayout(5),
    });
    expect(apiMutate).not.toHaveBeenCalled();
  });

  it('quit flush does not rewind disk to older stamped React mosaic', async () => {
    let disk: string | null = JSON.stringify({
      ...DEFAULT_PREFERENCES,
      goldDashboardLayout: customLayout(5),
      prefsWrittenAt: 2_000,
    });
    apiGet.mockImplementation(async () => ({
      status: 200,
      ok: true,
      text: async () => disk!,
    }));
    apiMutate.mockImplementation(async (_url: string, body: string) => {
      disk = body;
      return { ok: true, status: 200 };
    });

    await hydratePreferencesFromDisk();
    // Unstamped stale React vs stamped disk — quit must keep disk
    const staleReact: AppPreferences = {
      ...DEFAULT_PREFERENCES,
      goldDashboardLayout: customLayout(3),
    };
    await flushPreferencesAsync(staleReact);
    const parsed = JSON.parse(disk!);
    expect(parsed.goldDashboardLayout.blocks.find((b: { id: string }) => b.id === 'pnlByDays').w).toBe(
      5,
    );
  });

  it('e2e: change layout → flush (quit) → clear LS → hydrate → same coords', async () => {
    let disk: string | null = null;
    apiGet.mockImplementation(async () => {
      if (disk == null) return { status: 404, ok: false };
      return { status: 200, ok: true, text: async () => disk! };
    });
    apiMutate.mockImplementation(async (_url: string, body: string) => {
      disk = body;
      return { ok: true, status: 200 };
    });

    // First launch: seed from empty LS defaults then user edits
    localStorage.setItem(
      PREFERENCES_KEY,
      JSON.stringify({ ...DEFAULT_PREFERENCES, goldDashboardLayout: defaultGoldDashboardLayout() }),
    );
    await hydratePreferencesFromDisk();
    const edited = {
      ...DEFAULT_PREFERENCES,
      goldDashboardLayout: customLayout(5),
    };
    savePreferences(edited);
    await flushPreferencesAsync(edited);
    expect(disk).toContain('"w":5');
    const postsBeforeRestart = apiMutate.mock.calls.length;

    // Full quit → new process: LS empty/stale, disk has edit
    localStorage.clear();
    resetPreferencesPersistStateForTests();
    localStorage.setItem(
      PREFERENCES_KEY,
      JSON.stringify({
        ...DEFAULT_PREFERENCES,
        goldDashboardLayout: customLayout(3), // stale LS must not win
      }),
    );
    const afterRestart = await hydratePreferencesFromDisk();
    expect(afterRestart.goldDashboardLayout.blocks.find((b) => b.id === 'pnlByDays')).toMatchObject({
      x: 0,
      y: 0,
      w: 5,
    });
    expect(apiMutate.mock.calls.length).toBe(postsBeforeRestart); // hydrate must not POST over file
  });
});

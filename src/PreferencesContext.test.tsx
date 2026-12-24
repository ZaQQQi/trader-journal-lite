/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { useEffect } from 'react';
import { PreferencesProvider, usePreferences } from '@/PreferencesContext';
import {
  DEFAULT_PREFERENCES,
  type AppPreferences,
} from '@/preferencesStorage';
import { defaultGoldDashboardLayout } from '@/goldDashboard/goldDashboardLayout';

const saveMock = vi.fn<(prefs: AppPreferences) => void>();
const flushMock = vi.fn<(prefs: AppPreferences) => Promise<void>>(async () => undefined);
const hydrateMock = vi.fn<() => Promise<AppPreferences>>(async () => loadMock());
const loadMock = vi.fn((): AppPreferences => ({
  ...DEFAULT_PREFERENCES,
  goldDashboardLayout: defaultGoldDashboardLayout(),
}));
let hydratedFlag = true;

vi.mock('@/preferencesStorage', async () => {
  const actual = await vi.importActual<typeof import('@/preferencesStorage')>(
    '@/preferencesStorage',
  );
  return {
    ...actual,
    loadPreferences: () => loadMock(),
    savePreferences: (prefs: AppPreferences) => saveMock(prefs),
    flushPreferences: (prefs: AppPreferences) => {
      void flushMock(prefs);
    },
    flushPreferencesAsync: (prefs: AppPreferences) => flushMock(prefs),
    hydratePreferencesFromDisk: () => hydrateMock(),
    isPreferencesHydrated: () => hydratedFlag,
  };
});

vi.mock('@/applyPreferences', () => ({
  applyPreferences: vi.fn(),
}));

vi.mock('@/useUiClickSounds', () => ({
  useUiClickSounds: vi.fn(),
}));

vi.mock('@/useCalendarAlerts', () => ({
  useCalendarAlerts: vi.fn(),
}));

describe('PreferencesContext updatePreferences', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    flushSync(() => {
      root?.unmount();
    });
    root = null;
    host?.remove();
    host = null;
    saveMock.mockClear();
    flushMock.mockClear();
    hydrateMock.mockClear();
    loadMock.mockClear();
    hydratedFlag = true;
  });

  it('merges patches from the latest state (no stale-closure overwrite)', async () => {
    let api: ReturnType<typeof usePreferences> | null = null;

    function Probe() {
      const prefs = usePreferences();
      useEffect(() => {
        api = prefs;
      }, [prefs]);
      return null;
    }

    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    flushSync(() => {
      root!.render(
        <PreferencesProvider>
          <Probe />
        </PreferencesProvider>,
      );
    });

    // Wait hydrate effect
    await Promise.resolve();
    await Promise.resolve();

    expect(api).toBeTruthy();
    const customBlocks = defaultGoldDashboardLayout().blocks.map((b) =>
      b.id === 'pnlByDays' ? { ...b, x: 2, y: 4, w: 6, h: 8 } : b,
    );

    flushSync(() => {
      api!.updatePreferences({
        goldDashboardLayout: {
          ...defaultGoldDashboardLayout(),
          blocks: customBlocks,
        },
      });
    });

    flushSync(() => {
      api!.updatePreferences((prev) => ({
        goldDashboardLayout: {
          ...prev.goldDashboardLayout,
          tradesMode: 'open',
        },
      }));
    });

    const last = saveMock.mock.calls.at(-1)?.[0] as AppPreferences;
    expect(last.goldDashboardLayout.tradesMode).toBe('open');
    expect(last.goldDashboardLayout.blocks.find((b) => b.id === 'pnlByDays')).toMatchObject({
      x: 2,
      y: 4,
      w: 6,
      h: 8,
    });
  });

  it('skips disk write when patch is empty or unchanged', async () => {
    let api: ReturnType<typeof usePreferences> | null = null;

    function Probe() {
      const prefs = usePreferences();
      useEffect(() => {
        api = prefs;
      }, [prefs]);
      return null;
    }

    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    flushSync(() => {
      root!.render(
        <PreferencesProvider>
          <Probe />
        </PreferencesProvider>,
      );
    });
    await Promise.resolve();
    await Promise.resolve();

    saveMock.mockClear();
    flushSync(() => {
      api!.updatePreferences({});
    });
    expect(saveMock).not.toHaveBeenCalled();

    flushSync(() => {
      api!.updatePreferences((prev) => ({ theme: prev.theme }));
    });
    expect(saveMock).not.toHaveBeenCalled();
  });
});

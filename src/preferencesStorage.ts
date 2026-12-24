import { createJsonStore } from '@/createJsonStore';
import { parsePreferences, preparePreferencesBeforeSave } from '@/domain/preferencesDomain';
import {
  blocksGeomEqual,
  defaultGoldDashboardLayout,
} from '@/goldDashboard/goldDashboardLayout';
import {
  type AppPreferences,
  DEFAULT_PREFERENCES,
  DEFAULT_JOURNAL_CHARTS,
} from '@/preferencesStorageTypes';
import { apiGet, apiMutate } from '@/apiClient';

export * from '@/preferencesStorageTypes';

export const PREFERENCES_KEY = 'trade-journal:preferences:v1';
/** Durable disk copy under TJ_APP_DIR/app-data — survives Electron LS wipe on deploy kill. */
export const PREFERENCES_API_PATH = '/api/preferences';
/** One-shot LS→disk migrate marker (never overwrite an existing preferences.json). */
export const PREFERENCES_LS_MIGRATE_FLAG = 'trade-journal:preferences-ls-migrated:v1';

const PRESIST_DEBOUNCE_MS = 300;

const store = createJsonStore<AppPreferences>({
  storageKey: PREFERENCES_KEY,
  apiPath: PREFERENCES_API_PATH,
  parse: parsePreferences,
  defaultValue: DEFAULT_PREFERENCES,
  prepareBeforeSave: preparePreferencesBeforeSave,
  fileSync: true,
  fileSyncInProtectedMode: true,
});

let hydrated = false;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let pendingPersist: AppPreferences | null = null;
let persistChain: Promise<void> = Promise.resolve();

function withDefaults(prefs: AppPreferences): AppPreferences {
  if (!prefs || !prefs.theme) {
    return { ...DEFAULT_PREFERENCES, journalCharts: { ...DEFAULT_JOURNAL_CHARTS } };
  }
  return prefs;
}

function prepare(prefs: AppPreferences): AppPreferences {
  return preparePreferencesBeforeSave(prefs);
}

function isDefaultMosaic(prefs: AppPreferences): boolean {
  return blocksGeomEqual(
    prefs.goldDashboardLayout.blocks,
    defaultGoldDashboardLayout().blocks,
  );
}

export function isPreferencesHydrated(): boolean {
  return hydrated;
}

/** Test helper — reset hydrate/persist state between cases. */
export function resetPreferencesPersistStateForTests(): void {
  hydrated = false;
  pendingPersist = null;
  if (persistTimer != null) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  persistChain = Promise.resolve();
}

export function loadPreferences(): AppPreferences {
  return withDefaults(store.loadItemsLocal());
}

async function writePreferencesToDisk(prefs: AppPreferences): Promise<void> {
  const stamped: AppPreferences = { ...prepare(prefs), prefsWrittenAt: Date.now() };
  const body = JSON.stringify(stamped);
  localStorage.setItem(PREFERENCES_KEY, body);
  const res = await apiMutate(PREFERENCES_API_PATH, body, 'POST', { allowEmpty: false });
  if (!res.ok) {
    throw new Error(`preferences disk write failed: HTTP ${res.status}`);
  }
}

/**
 * Disk (`preferences.json`) is the source of truth when present.
 * LS→disk migrate only on 404 / missing file, once (flag in LS).
 * Never POST localStorage over an existing preferences.json.
 */
function isAbsentPreferencesPayload(status: number, raw: string): boolean {
  if (status === 404) return true;
  // jsonStorageHandler serves missing object stores as 200 "{}".
  const trimmed = raw.trim();
  return trimmed === '' || trimmed === '{}';
}

export async function hydratePreferencesFromDisk(): Promise<AppPreferences> {
  const local = loadPreferences();
  try {
    const res = await apiGet(PREFERENCES_API_PATH);
    let raw = '';
    if (res.ok || res.status === 404) {
      try {
        raw = await res.text();
      } catch {
        raw = '';
      }
    }
    if (!res.ok && res.status !== 404) {
      hydrated = true;
      return local;
    }
    if (isAbsentPreferencesPayload(res.status, raw)) {
      // Disk/store truly absent — seed from LS. Re-seed even if the migrate
      // flag was set earlier while the API served a false-empty `200 {}`
      // (jsonStorageHandler) without creating preferences.json.
      await writePreferencesToDisk(local);
      localStorage.setItem(PREFERENCES_LS_MIGRATE_FLAG, '1');
      hydrated = true;
      return local;
    }
    const filePrefs = withDefaults(parsePreferences(raw));
    // File wins — mirror to LS only; never write LS back over disk.
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify(filePrefs));
    localStorage.setItem(PREFERENCES_LS_MIGRATE_FLAG, '1');
    hydrated = true;
    return filePrefs;
  } catch {
    hydrated = true;
    return local;
  }
}

/** Immediate LS write; disk POST debounced ≤300ms (cancelled by flush). */
export function savePreferences(prefs: AppPreferences): void {
  if (!hydrated) return;
  const prepared: AppPreferences = {
    ...prepare(prefs),
    prefsWrittenAt: Date.now(),
  };
  localStorage.setItem(PREFERENCES_KEY, JSON.stringify(prepared));
  pendingPersist = prepared;
  if (persistTimer != null) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    const next = pendingPersist;
    pendingPersist = null;
    if (!next) return;
    persistChain = persistChain
      .then(() => writePreferencesToDisk(next))
      .catch(() => {
        /* disk briefly unavailable */
      });
  }, PRESIST_DEBOUNCE_MS);
}

/** Sync LS + await disk POST (lock / before-quit / blur). No-op until hydrated. */
export async function flushPreferencesAsync(prefs: AppPreferences): Promise<void> {
  if (!hydrated) return;
  if (persistTimer != null) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  const fromDebounce = pendingPersist;
  pendingPersist = null;
  const prepared = prepare(fromDebounce ?? prefs);

  try {
    const res = await apiGet(PREFERENCES_API_PATH);
    if (res.ok) {
      const rawText = await res.text();
      const disk = withDefaults(parsePreferences(rawText));
      // Quit must not clobber durable custom mosaic with factory / stale React.
      if (!fromDebounce) {
        if (isDefaultMosaic(prepared) && !isDefaultMosaic(disk)) {
          localStorage.setItem(PREFERENCES_KEY, JSON.stringify(disk));
          return;
        }
        if (
          blocksGeomEqual(prepared.goldDashboardLayout.blocks, disk.goldDashboardLayout.blocks)
        ) {
          localStorage.setItem(PREFERENCES_KEY, JSON.stringify(disk));
          return;
        }
        // Unstamped / older React that diverges from stamped disk = stale snapshot.
        // Real edits go through savePreferences (stamps + pendingPersist).
        const diskAt = disk.prefsWrittenAt ?? 0;
        const localAt = prepared.prefsWrittenAt ?? 0;
        if (
          diskAt > 0 &&
          localAt === 0 &&
          !blocksGeomEqual(prepared.goldDashboardLayout.blocks, disk.goldDashboardLayout.blocks)
        ) {
          localStorage.setItem(PREFERENCES_KEY, JSON.stringify(disk));
          return;
        }
        if (diskAt > 0 && localAt > 0 && diskAt > localAt) {
          localStorage.setItem(PREFERENCES_KEY, JSON.stringify(disk));
          return;
        }
      }
    }
  } catch {
    /* fall through and write */
  }

  localStorage.setItem(PREFERENCES_KEY, JSON.stringify(prepared));
  persistChain = persistChain
    .then(() => writePreferencesToDisk(prepared))
    .catch(() => {
      /* ignore */
    });
  await persistChain;
}

/** Fire-and-forget wrapper for sync call sites. */
export function flushPreferences(prefs: AppPreferences): void {
  void flushPreferencesAsync(prefs);
}

export function getAutoLockMs(minutes: number): number | null {
  if (minutes <= 0) return null;
  return minutes * 60_000;
}

declare global {
  interface Window {
    __tjFlushPreferences?: () => Promise<void>;
    __tjPreferencesHydrated?: boolean;
  }
}

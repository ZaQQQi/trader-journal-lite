import { bootstrapApiToken, apiMutate, apiMutateKeepalive } from '@/apiClient';
import { getSessionProfileId } from '@/profileSession';
import { loadProfileChartSettings, saveProfileChartSettings } from '@/profileChartStore';
import {
  DEFAULT_JOURNAL_CHARTS,
  loadPreferences,
  PREFERENCES_KEY,
  savePreferences,
  type JournalChartSettings,
  type JournalChartSlot,
} from '@/preferencesStorage';
import { normalizeChartInterval } from '@/chartIntervals';
import { fixLegacyTvSymbol } from '@/chartTvSymbol';

export type { JournalChartSettings, JournalChartSlot };

const API_PATH = '/api/journal-charts';
const LEFT_KEY = 'journal-tv-left:v1';
const RIGHT_KEY = 'journal-tv-right:v1';
const ACTIVE_KEY = 'journal-tv-active:v1';
const INTERVAL_KEY = 'journal-tv-interval:v1';
const LEFT_INTERVAL_KEY = 'journal-tv-left-interval:v1';
const RIGHT_INTERVAL_KEY = 'journal-tv-right-interval:v1';
const STORE_VERSION = 1;

type ChartStore = {
  version: typeof STORE_VERSION;
  profiles: Record<string, JournalChartSettings>;
  guest?: JournalChartSettings;
};

let cache: JournalChartSettings | null = null;
let hydrated = false;
let saveChain: Promise<void> = Promise.resolve();
/** Настройки из vault при unlock — только fallback, не перезаписывают файл. */
let vaultChartFallback: JournalChartSettings | null = null;

export function stageVaultChartSettings(
  settings: Partial<JournalChartSettings> | null | undefined,
): void {
  vaultChartFallback = settings ? normalizeJournalChartSettings(settings) : null;
}

export function clearVaultChartFallback(): void {
  vaultChartFallback = null;
}

function normalizeSlot(value: unknown): JournalChartSlot {
  return value === 'right' ? 'right' : 'left';
}

function normalizeSymbol(value: unknown, fallback: string): string {
  if (typeof value !== 'string' || !value.trim()) return fallback;
  return fixLegacyTvSymbol(value);
}

export function normalizeJournalChartSettings(
  raw: Partial<JournalChartSettings> | null | undefined,
): JournalChartSettings {
  const interval = normalizeChartInterval(raw?.interval, DEFAULT_JOURNAL_CHARTS.interval);
  return {
    left: normalizeSymbol(raw?.left, DEFAULT_JOURNAL_CHARTS.left),
    right: normalizeSymbol(raw?.right, DEFAULT_JOURNAL_CHARTS.right),
    activeSlot: normalizeSlot(raw?.activeSlot),
    interval,
    leftInterval: normalizeChartInterval(raw?.leftInterval ?? raw?.interval, interval),
    rightInterval: normalizeChartInterval(raw?.rightInterval ?? raw?.interval, interval),
  };
}

function settingsEqual(a: JournalChartSettings, b: JournalChartSettings): boolean {
  return (
    a.left === b.left &&
    a.right === b.right &&
    a.activeSlot === b.activeSlot &&
    a.interval === b.interval &&
    (a.leftInterval ?? a.interval) === (b.leftInterval ?? b.interval) &&
    (a.rightInterval ?? a.interval) === (b.rightInterval ?? b.interval)
  );
}

function readLegacyLocalStorage(): Partial<JournalChartSettings> | null {
  try {
    const left = localStorage.getItem(LEFT_KEY);
    const right = localStorage.getItem(RIGHT_KEY);
    const activeSlot = localStorage.getItem(ACTIVE_KEY);
    const interval = localStorage.getItem(INTERVAL_KEY);
    const leftInterval = localStorage.getItem(LEFT_INTERVAL_KEY);
    const rightInterval = localStorage.getItem(RIGHT_INTERVAL_KEY);
    if (!left && !right && !activeSlot && !interval && !leftInterval && !rightInterval) return null;
    return {
      left: left ?? undefined,
      right: right ?? undefined,
      activeSlot: activeSlot === 'right' ? 'right' : activeSlot === 'left' ? 'left' : undefined,
      interval: interval ?? undefined,
      leftInterval: leftInterval ?? interval ?? undefined,
      rightInterval: rightInterval ?? interval ?? undefined,
    };
  } catch {
    return null;
  }
}

function writeLegacyLocalStorage(settings: JournalChartSettings): void {
  try {
    localStorage.setItem(LEFT_KEY, settings.left);
    localStorage.setItem(RIGHT_KEY, settings.right);
    localStorage.setItem(ACTIVE_KEY, settings.activeSlot);
    localStorage.setItem(INTERVAL_KEY, settings.interval);
    localStorage.setItem(LEFT_INTERVAL_KEY, settings.leftInterval ?? settings.interval);
    localStorage.setItem(RIGHT_INTERVAL_KEY, settings.rightInterval ?? settings.interval);
  } catch {
    // ignore
  }
}

function writePreferences(settings: JournalChartSettings): void {
  const prefs = loadPreferences();
  savePreferences({ ...prefs, journalCharts: settings });
}

function storeKey(): string {
  return getSessionProfileId() ?? '__guest__';
}

function readSettingsFromStore(store: ChartStore): JournalChartSettings | null {
  const key = storeKey();
  if (key === '__guest__') {
    return store.guest ? normalizeJournalChartSettings(store.guest) : null;
  }
  const profileSettings = store.profiles[key];
  return profileSettings ? normalizeJournalChartSettings(profileSettings) : null;
}

function writeSettingsToStore(store: ChartStore, settings: JournalChartSettings): ChartStore {
  const key = storeKey();
  const next = normalizeJournalChartSettings(settings);
  if (key === '__guest__') {
    return { ...store, guest: next };
  }
  return {
    ...store,
    profiles: { ...store.profiles, [key]: next },
  };
}

function parseStore(raw: string): ChartStore | null {
  try {
    const parsed = JSON.parse(raw) as Partial<ChartStore> & Partial<JournalChartSettings>;
    if (
      parsed.version === STORE_VERSION &&
      parsed.profiles &&
      typeof parsed.profiles === 'object'
    ) {
      return {
        version: STORE_VERSION,
        profiles: Object.fromEntries(
          Object.entries(parsed.profiles).map(([id, value]) => [
            id,
            normalizeJournalChartSettings(value as Partial<JournalChartSettings>),
          ]),
        ),
        guest: parsed.guest ? normalizeJournalChartSettings(parsed.guest) : undefined,
      };
    }
    if (typeof parsed.left === 'string' && typeof parsed.right === 'string') {
      return {
        version: STORE_VERSION,
        profiles: {},
        guest: normalizeJournalChartSettings(parsed),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function emptyStore(): ChartStore {
  return { version: STORE_VERSION, profiles: {} };
}

function applySettings(settings: JournalChartSettings): JournalChartSettings {
  const next = normalizeJournalChartSettings(settings);
  cache = next;
  writeLegacyLocalStorage(next);
  writePreferences(next);
  saveProfileChartSettings(next);
  return next;
}

/** Синхронная загрузка: кэш → profile → preferences → legacy → defaults. */
export function loadJournalChartsLocal(): JournalChartSettings {
  if (cache) return cache;

  const fromProfile = loadProfileChartSettings();
  const fromPrefs = loadPreferences().journalCharts;
  const merged = normalizeJournalChartSettings({
    ...DEFAULT_JOURNAL_CHARTS,
    ...readLegacyLocalStorage(),
    ...fromPrefs,
    ...vaultChartFallback,
    ...fromProfile,
  });

  cache = merged;
  return merged;
}

export function journalChartInterval(
  settings: JournalChartSettings,
  slot: JournalChartSlot,
): string {
  if (slot === 'left') return settings.leftInterval ?? settings.interval;
  return settings.rightInterval ?? settings.interval;
}

export function areJournalChartsHydrated(): boolean {
  return hydrated;
}

export function hasPersistedJournalCharts(): boolean {
  if (loadProfileChartSettings()) return true;
  const current = loadJournalChartsLocal();
  if (!settingsEqual(current, DEFAULT_JOURNAL_CHARTS)) return true;
  if (readLegacyLocalStorage()) return true;
  try {
    const raw = localStorage.getItem(PREFERENCES_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { journalCharts?: Partial<JournalChartSettings> };
    if (!parsed.journalCharts) return false;
    return !settingsEqual(
      normalizeJournalChartSettings(parsed.journalCharts),
      DEFAULT_JOURNAL_CHARTS,
    );
  } catch {
    return false;
  }
}

async function loadStoreFromFile(): Promise<ChartStore | null> {
  try {
    const res = await fetch(API_PATH);
    if (res.status === 404) return null;
    if (!res.ok) return null;
    return parseStore(await res.text());
  } catch {
    return null;
  }
}

async function saveStoreToFile(store: ChartStore): Promise<boolean> {
  await bootstrapApiToken();
  try {
    const res = await apiMutate(API_PATH, JSON.stringify(store));
    return res.ok || res.status === 204;
  } catch {
    return false;
  }
}

/** Загрузка при старте: profile record → файл → vault fallback → preferences. */
export async function loadJournalCharts(): Promise<JournalChartSettings> {
  const fromProfile = loadProfileChartSettings();
  const store = await loadStoreFromFile();
  const fromFile = store ? readSettingsFromStore(store) : null;
  const merged = normalizeJournalChartSettings({
    ...DEFAULT_JOURNAL_CHARTS,
    ...readLegacyLocalStorage(),
    ...loadPreferences().journalCharts,
    ...vaultChartFallback,
    ...fromFile,
    ...fromProfile,
  });
  applySettings(merged);
  clearVaultChartFallback();
  hydrated = true;
  return merged;
}

function notifyChartsChanged(settings: JournalChartSettings): void {
  window.dispatchEvent(new CustomEvent('journal-charts-changed', { detail: settings }));
}

async function persistToFile(settings: JournalChartSettings): Promise<void> {
  const store = (await loadStoreFromFile()) ?? emptyStore();
  await saveStoreToFile(writeSettingsToStore(store, settings));
}

export function saveJournalCharts(settings: JournalChartSettings): void {
  const next = applySettings(settings);
  notifyChartsChanged(next);
  saveChain = saveChain.then(() => persistToFile(next)).catch(() => undefined);
}

export function flushJournalCharts(settings: JournalChartSettings): void {
  const next = applySettings(settings);
  void bootstrapApiToken().then(async () => {
    const store = (await loadStoreFromFile()) ?? emptyStore();
    apiMutateKeepalive(API_PATH, JSON.stringify(writeSettingsToStore(store, next)));
  });
}

export function resetJournalChartsCache(): void {
  cache = null;
}

export function notifyAppDataRestored(): void {
  hydrated = true;
  window.dispatchEvent(new Event('app-data-restored'));
}

export async function flushJournalChartsAsync(settings: JournalChartSettings): Promise<void> {
  const next = applySettings(settings);
  await persistToFile(next);
}

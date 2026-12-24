import { cryptoToTv, fixLegacyTvSymbol } from '@/chartTvSymbol';
import {
  DEFAULT_CHART_INTERVAL,
  normalizeChartInterval,
  normalizeIntervalList,
} from '@/chartIntervals';
import { getSessionProfileId } from '@/profileSession';

export const MULTI_CHARTS_KEY = 'trade-journal:multi-charts:v1';
export const MULTI_CHART_COUNT_MAX = 10;
export const MULTI_CHART_COUNT_OPTIONS = [1, 2, 4, 6, 8, 10] as const;
export type MultiChartCount = (typeof MULTI_CHART_COUNT_OPTIONS)[number];
export const DEFAULT_MULTI_CHART_COUNT: MultiChartCount = 2;

const PROFILE_RECORD_PREFIX = 'trade-journal:profile:v1:';
const PROFILES_INDEX_KEY = 'trade-journal:profiles-index:v1';

export const DEFAULT_MULTI_CHART_SYMBOLS: readonly string[] = [
  cryptoToTv('BTC'),
  cryptoToTv('ETH'),
  cryptoToTv('SOL'),
  cryptoToTv('HYPE'),
  'NASDAQ:NVDA',
  'AMEX:SPY',
  'TVC:GOLD',
  cryptoToTv('XRP'),
  cryptoToTv('BNB'),
  cryptoToTv('DOGE'),
];

export type MultiChartSettings = {
  chartCount: MultiChartCount;
  symbols: string[];
  /** Legacy — общий TF, если intervals не задан */
  interval: string;
  intervals: string[];
  /** Монотонная метка правки. Более новая копия побеждает при выходе и между окнами. */
  updatedAt?: number;
};

let cache: MultiChartSettings | null = null;
/** Настройки из vault при unlock — fallback, не перезаписывают локальные. */
let vaultMultiFallback: MultiChartSettings | null = null;

function resolveProfileId(profileId?: string | null): string | null {
  if (profileId) return profileId;
  const sessionId = getSessionProfileId();
  if (sessionId) return sessionId;
  try {
    const raw = localStorage.getItem(PROFILES_INDEX_KEY);
    if (!raw) return null;
    const index = JSON.parse(raw) as { lastProfileId?: string | null };
    return index.lastProfileId ?? null;
  } catch {
    return null;
  }
}

export function loadProfileMultiChartSettings(
  profileId?: string | null,
): MultiChartSettings | null {
  const id = resolveProfileId(profileId);
  if (!id) return null;
  try {
    const raw = localStorage.getItem(`${PROFILE_RECORD_PREFIX}${id}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { multiCharts?: Partial<MultiChartSettings> };
    if (!parsed.multiCharts) return null;
    return normalizeMultiChartSettings(parsed.multiCharts);
  } catch {
    return null;
  }
}

export function saveProfileMultiChartSettings(
  settings: MultiChartSettings,
  profileId?: string | null,
): boolean {
  const id = resolveProfileId(profileId);
  if (!id) return false;
  try {
    const key = `${PROFILE_RECORD_PREFIX}${id}`;
    const raw = localStorage.getItem(key);
    if (!raw) return false;
    const record = JSON.parse(raw) as Record<string, unknown>;
    record.multiCharts = normalizeMultiChartSettings(settings);
    localStorage.setItem(key, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

export function stageVaultMultiChartSettings(
  settings: Partial<MultiChartSettings> | null | undefined,
): void {
  vaultMultiFallback = settings ? normalizeMultiChartSettings(settings) : null;
}

export function clearVaultMultiFallback(): void {
  vaultMultiFallback = null;
}

export function resetMultiChartsCache(): void {
  cache = null;
}

export function normalizeMultiChartCount(raw: unknown): MultiChartCount {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (MULTI_CHART_COUNT_OPTIONS.includes(n as MultiChartCount)) {
    return n as MultiChartCount;
  }
  return DEFAULT_MULTI_CHART_COUNT;
}

function normalizeSymbols(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : [];
  const symbols: string[] = [];
  for (let i = 0; i < MULTI_CHART_COUNT_MAX; i++) {
    const value = list[i];
    symbols.push(
      typeof value === 'string' && value.trim()
        ? fixLegacyTvSymbol(value)
        : (DEFAULT_MULTI_CHART_SYMBOLS[i] ?? cryptoToTv('BTC')),
    );
  }
  return symbols;
}

export function normalizeMultiChartSettings(
  raw: Partial<MultiChartSettings> | null | undefined,
): MultiChartSettings {
  const interval = normalizeChartInterval(raw?.interval, DEFAULT_CHART_INTERVAL);
  const chartCount = normalizeMultiChartCount(raw?.chartCount);
  const updatedAt = typeof raw?.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0;
  return {
    chartCount,
    symbols: normalizeSymbols(raw?.symbols),
    interval,
    intervals: normalizeIntervalList(
      raw?.intervals ?? raw?.interval,
      MULTI_CHART_COUNT_MAX,
      interval,
    ),
    updatedAt,
  };
}

function chartRevision(settings: MultiChartSettings | null | undefined): number {
  const value = settings?.updatedAt;
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/** При равной метке побеждает первый аргумент. */
export function preferNewerMultiChartSettings(
  primary: MultiChartSettings | null | undefined,
  secondary: MultiChartSettings | null | undefined,
): MultiChartSettings | null {
  if (!primary) return secondary ?? null;
  if (!secondary) return primary;
  return chartRevision(secondary) > chartRevision(primary) ? secondary : primary;
}

function readMultiFromStorage(): MultiChartSettings | null {
  try {
    const raw = localStorage.getItem(MULTI_CHARTS_KEY);
    if (!raw) return null;
    return normalizeMultiChartSettings(JSON.parse(raw) as Partial<MultiChartSettings>);
  } catch {
    return null;
  }
}

function defaultMultiChartSettings(): MultiChartSettings {
  const interval = DEFAULT_CHART_INTERVAL;
  return {
    chartCount: DEFAULT_MULTI_CHART_COUNT,
    symbols: normalizeSymbols(DEFAULT_MULTI_CHART_SYMBOLS),
    interval,
    intervals: normalizeIntervalList([], MULTI_CHART_COUNT_MAX, interval),
  };
}

function mergeMultiChartSources(
  fromLocal: MultiChartSettings | null,
  vaultFallback: MultiChartSettings | null,
  fromProfile: MultiChartSettings | null,
): MultiChartSettings {
  const ranked = [fromLocal, fromProfile, vaultFallback].filter(
    (item): item is MultiChartSettings => item != null,
  );
  const newest = ranked.reduce<MultiChartSettings | null>(
    (best, item) => preferNewerMultiChartSettings(best, item),
    null,
  );
  return newest ?? defaultMultiChartSettings();
}

function writeMultiSettings(settings: MultiChartSettings, bump: boolean): MultiChartSettings {
  const next = normalizeMultiChartSettings(settings);
  if (bump) next.updatedAt = Date.now();
  cache = next;
  localStorage.setItem(MULTI_CHARTS_KEY, JSON.stringify(next));
  saveProfileMultiChartSettings(next);
  return next;
}

function applyMultiSettings(settings: MultiChartSettings): MultiChartSettings {
  return writeMultiSettings(settings, true);
}

/** Синхронная загрузка. Кэш не перекрывает копию из localStorage с той же или более новой меткой. */
export function loadMultiChartsLocal(): MultiChartSettings {
  const fromLocal = readMultiFromStorage();
  if (cache && chartRevision(cache) > chartRevision(fromLocal)) return cache;

  const fromProfile = loadProfileMultiChartSettings();
  const merged = mergeMultiChartSources(fromLocal, vaultMultiFallback, fromProfile);
  cache = merged;
  return merged;
}

export function saveMultiCharts(settings: MultiChartSettings): void {
  const next = applyMultiSettings(settings);
  window.dispatchEvent(new CustomEvent('multi-charts-changed', { detail: next }));
}

export function flushMultiCharts(settings?: MultiChartSettings): void {
  const disk = readMultiFromStorage();
  const memory = settings ?? cache;
  const memoryRev = chartRevision(memory);
  const diskRev = chartRevision(disk);
  if (disk && diskRev >= memoryRev) {
    cache = disk;
    return;
  }
  if (!memory) return;
  writeMultiSettings(memory, false);
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== MULTI_CHARTS_KEY || !event.newValue) return;
    try {
      const next = normalizeMultiChartSettings(JSON.parse(event.newValue) as Partial<MultiChartSettings>);
      if (chartRevision(next) >= chartRevision(cache)) {
        cache = next;
        window.dispatchEvent(new CustomEvent('multi-charts-changed', { detail: next }));
      }
    } catch {
      /* ignore */
    }
  });
}

/** Загрузка при входе в приложение — profile record переживает перезапуск Chrome. */
export function loadMultiCharts(): MultiChartSettings {
  const fromProfile = loadProfileMultiChartSettings();
  const fromLocal = readMultiFromStorage();
  const merged = mergeMultiChartSources(fromLocal, vaultMultiFallback, fromProfile);
  const next = writeMultiSettings(merged, false);
  clearVaultMultiFallback();
  return next;
}

export function updateMultiChartSymbol(index: number, tvSymbol: string): MultiChartSettings {
  const current = loadMultiChartsLocal();
  const symbols = [...current.symbols];
  if (index >= 0 && index < MULTI_CHART_COUNT_MAX) {
    symbols[index] = fixLegacyTvSymbol(tvSymbol);
  }
  const next = { ...current, symbols };
  saveMultiCharts(next);
  return next;
}

export function updateMultiChartInterval(index: number, interval: string): MultiChartSettings {
  const current = loadMultiChartsLocal();
  const intervals = [...current.intervals];
  const normalized = normalizeChartInterval(interval, DEFAULT_CHART_INTERVAL);
  if (index >= 0 && index < MULTI_CHART_COUNT_MAX) {
    intervals[index] = normalized;
  }
  const next = { ...current, intervals, interval: normalized };
  saveMultiCharts(next);
  return next;
}

export function updateMultiChartCount(chartCount: MultiChartCount): MultiChartSettings {
  const current = loadMultiChartsLocal();
  const next = { ...current, chartCount: normalizeMultiChartCount(chartCount) };
  saveMultiCharts(next);
  return next;
}

export function multiChartInterval(settings: MultiChartSettings, index: number): string {
  return settings.intervals[index] ?? settings.interval;
}

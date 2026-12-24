import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { getProjectDataDir, getTraderJournalAppDir } from './appDataPaths.ts';
import { writeFileAtomic } from './atomicFile.ts';
import {
  eventsFromInvestingRows,
  mergeInvestingActuals,
  needsActualRefresh,
  parseFfCalendar,
  type EconomicCalendarEvent,
} from './economicCalendar.ts';
import { parseInvestingCalendarHtml, type InvestingCalendarRow } from './investingCalendar.ts';

const execFileAsync = promisify(execFile);

const FF_URL = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json';
/** Disk TTL: newer than this is "fresh"; older is served as stale when network fails. */
export const CALENDAR_CACHE_TTL_MS = 20 * 60 * 1000;
const FF_MEMORY_MS = CALENDAR_CACHE_TTL_MS;
const FF_BACKOFF_MS = 15 * 60 * 1000;
const INVESTING_URL = 'https://www.investing.com/economic-calendar/Service/getCalendarFilteredData';
const INVESTING_MEMORY_MS = 2 * 60 * 1000;
const INVESTING_BACKOFF_MS = 10 * 60 * 1000;
/** Network timeout for fetch / async curl (P1-4: no spawnSync). */
export const CALENDAR_FETCH_TIMEOUT_MS = 10_000;
let fetchTimeoutMs = CALENDAR_FETCH_TIMEOUT_MS;
const COUNTRY_IDS = ['5', '4', '72', '35', '6', '25', '37', '12', '17'];
const CACHE_FILE = 'economic-calendar-cache.json';

const FF_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  Accept: 'application/json',
};

const INVESTING_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  Accept: 'application/json, text/javascript, */*; q=0.01',
  'Content-Type': 'application/x-www-form-urlencoded',
  'X-Requested-With': 'XMLHttpRequest',
  Referer: 'https://www.investing.com/economic-calendar/',
  Origin: 'https://www.investing.com',
  'Accept-Language': 'en-US,en;q=0.9',
};

export type EconomicCalendarFetchResult = {
  events: EconomicCalendarEvent[];
  error?: string;
  /** True when serving cache after network failure / timeout. */
  stale?: boolean;
  /** ISO timestamp of when the returned payload was originally cached. */
  cachedAt?: string;
};

type DiskCachePayload = {
  at: number;
  events: EconomicCalendarEvent[];
};

type FetchLike = (
  input: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal },
) => Promise<{ ok: boolean; status: number; text(): Promise<string>; json(): Promise<unknown> }>;

let ffCache: { at: number; events: EconomicCalendarEvent[] } | null = null;
let ffBackoffUntil = 0;
let investingCache: { at: number; rows: InvestingCalendarRow[] } | null = null;
let investingBackoffUntil = 0;
let fetchImpl: FetchLike = globalThis.fetch as FetchLike;
let curlEnabled = true;

/** Test hooks — restore defaults in afterEach. */
export function setEconomicCalendarFetchImplForTests(impl: FetchLike | null): void {
  fetchImpl = impl ?? (globalThis.fetch as FetchLike);
}

export function setEconomicCalendarCurlEnabledForTests(enabled: boolean): void {
  curlEnabled = enabled;
}

export function setEconomicCalendarFetchTimeoutForTests(ms: number | null): void {
  fetchTimeoutMs = ms == null ? CALENDAR_FETCH_TIMEOUT_MS : Math.max(1, ms);
}

export function resetEconomicCalendarMemoryCacheForTests(): void {
  ffCache = null;
  ffBackoffUntil = 0;
  investingCache = null;
  investingBackoffUntil = 0;
  fetchTimeoutMs = CALENDAR_FETCH_TIMEOUT_MS;
}

function diskCachePath(): string {
  return path.join(getProjectDataDir(), CACHE_FILE);
}

function legacyDiskCachePath(): string {
  return path.join(getTraderJournalAppDir(), CACHE_FILE);
}

function isEventArray(value: unknown): value is EconomicCalendarEvent[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        Boolean(item && typeof item === 'object' && typeof (item as EconomicCalendarEvent).title === 'string'),
    )
  );
}

export function readDiskCalendarCache(now = Date.now()): {
  events: EconomicCalendarEvent[];
  at: number;
  fresh: boolean;
  ageMs: number;
} | null {
  for (const filePath of [diskCachePath(), legacyDiskCachePath()]) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<DiskCachePayload>;
      if (!isEventArray(parsed.events) || typeof parsed.at !== 'number') continue;
      const ageMs = Math.max(0, now - parsed.at);
      return {
        events: parsed.events,
        at: parsed.at,
        fresh: ageMs <= CALENDAR_CACHE_TTL_MS,
        ageMs,
      };
    } catch {
      /* try next */
    }
  }
  return null;
}

export function writeDiskCalendarCache(events: EconomicCalendarEvent[], at = Date.now()): void {
  if (events.length === 0) return;
  try {
    fs.mkdirSync(getProjectDataDir(), { recursive: true });
    const payload: DiskCachePayload = { at, events };
    writeFileAtomic(diskCachePath(), `${JSON.stringify(payload)}\n`);
  } catch {
    /* ignore disk errors */
  }
}

function splitCurlPayload(raw: string): { status: number; text: string } {
  const marker = raw.lastIndexOf('\n__HTTP__');
  if (marker < 0) return { status: 0, text: raw };
  const text = raw.slice(0, marker);
  const status = Number.parseInt(raw.slice(marker + '\n__HTTP__'.length).trim(), 10);
  return { status: Number.isFinite(status) ? status : 0, text };
}

/** Async curl fallback only (never spawnSync). */
async function curlRequestAsync(
  url: string,
  init: { method?: string; headers: Record<string, string>; body?: string },
): Promise<{ status: number; text: string }> {
  const bin = os.platform() === 'win32' ? 'curl.exe' : 'curl';
  const args = [
    '-sS',
    '-L',
    '--max-time',
    String(Math.ceil(fetchTimeoutMs / 1000)),
    '-w',
    '\n__HTTP__%{http_code}',
  ];
  for (const [key, value] of Object.entries(init.headers)) {
    if (key.toLowerCase() === 'user-agent') args.push('-A', value);
    else args.push('-H', `${key}: ${value}`);
  }
  if ((init.method ?? 'GET') === 'POST' && init.body != null) {
    args.push('--data-binary', init.body);
  }
  args.push(url);
  const { stdout } = await execFileAsync(bin, args, {
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
    windowsHide: true,
    timeout: fetchTimeoutMs + 1_000,
  });
  return splitCurlPayload(stdout ?? '');
}

async function httpText(
  url: string,
  init: { method?: string; headers: Record<string, string>; body?: string },
): Promise<{ status: number; text: string }> {
  const res = await fetchImpl(url, {
    method: init.method,
    headers: init.headers,
    body: init.body,
    signal: AbortSignal.timeout(fetchTimeoutMs),
  });
  return { status: res.status, text: await res.text() };
}

async function postInvesting(body: string): Promise<{ status: number; text: string }> {
  try {
    const res = await httpText(INVESTING_URL, {
      method: 'POST',
      headers: INVESTING_HEADERS,
      body,
    });
    if (res.status === 200 || (res.status !== 403 && res.status !== 429 && res.status !== 503)) {
      return res;
    }
  } catch {
    /* fall through to async curl */
  }
  if (!curlEnabled) throw new Error('investing calendar fetch failed');
  return curlRequestAsync(INVESTING_URL, { method: 'POST', headers: INVESTING_HEADERS, body });
}

async function fetchInvestingCalendar(force = false): Promise<InvestingCalendarRow[]> {
  const now = Date.now();
  if (!force && investingCache && now - investingCache.at < INVESTING_MEMORY_MS) {
    return investingCache.rows;
  }
  if (now < investingBackoffUntil && investingCache) {
    return investingCache.rows;
  }

  const body = new URLSearchParams();
  for (const id of COUNTRY_IDS) body.append('country[]', id);
  body.append('importance[]', '1');
  body.append('importance[]', '2');
  body.append('importance[]', '3');
  body.set('timeZone', '55');
  body.set('timeFilter', 'timeRemain');
  body.set('currentTab', 'thisWeek');
  body.set('limit_from', '0');

  const res = await postInvesting(body.toString());
  if (res.status === 429) {
    investingBackoffUntil = now + INVESTING_BACKOFF_MS;
    if (investingCache) return investingCache.rows;
    throw new Error('investing calendar HTTP 429');
  }
  if (res.status < 200 || res.status >= 300) throw new Error(`investing calendar HTTP ${res.status}`);
  let json: unknown;
  try {
    json = JSON.parse(res.text);
  } catch {
    throw new Error('investing calendar JSON');
  }
  const html =
    json && typeof json === 'object' && 'data' in json && typeof (json as { data: unknown }).data === 'string'
      ? (json as { data: string }).data
      : '';
  const rows = parseInvestingCalendarHtml(html);
  investingCache = { at: Date.now(), rows };
  return rows;
}

async function loadFfSchedule(): Promise<{
  events: EconomicCalendarEvent[];
  error?: string;
  at?: number;
  fromNetwork: boolean;
}> {
  const now = Date.now();
  if (ffCache && (now - ffCache.at < FF_MEMORY_MS || now < ffBackoffUntil)) {
    return { events: ffCache.events, at: ffCache.at, fromNetwork: false };
  }

  try {
    const res = await fetchImpl(FF_URL, {
      headers: FF_HEADERS,
      signal: AbortSignal.timeout(fetchTimeoutMs),
    });
    if (res.status === 429) {
      ffBackoffUntil = now + FF_BACKOFF_MS;
      return { events: ffCache?.events ?? [], at: ffCache?.at, fromNetwork: false, error: 'calendar HTTP 429' };
    }
    if (!res.ok) {
      return {
        events: ffCache?.events ?? [],
        at: ffCache?.at,
        fromNetwork: false,
        error: `calendar HTTP ${res.status}`,
      };
    }
    const json: unknown = await res.json();
    const events = parseFfCalendar(json);
    const at = Date.now();
    ffCache = { at, events };
    return { events, at, fromNetwork: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'calendar fetch failed';
    return {
      events: ffCache?.events ?? [],
      at: ffCache?.at,
      fromNetwork: false,
      error: message,
    };
  }
}

function fromDiskStale(
  disk: NonNullable<ReturnType<typeof readDiskCalendarCache>>,
  error?: string,
): EconomicCalendarFetchResult {
  return {
    events: disk.events,
    error,
    stale: true,
    cachedAt: new Date(disk.at).toISOString(),
  };
}

/**
 * Load economic calendar without blocking the event loop (async fetch / execFile only).
 * On network failure or timeout, returns the last disk cache with `stale: true`.
 */
export async function fetchEconomicCalendar(force = false): Promise<EconomicCalendarFetchResult> {
  const disk = readDiskCalendarCache();

  if (!force && disk?.fresh && disk.events.length > 0) {
    return {
      events: disk.events,
      cachedAt: new Date(disk.at).toISOString(),
      stale: false,
    };
  }

  let rows: InvestingCalendarRow[] = [];
  let investingError: string | undefined;
  try {
    rows = await fetchInvestingCalendar(force);
  } catch (err) {
    investingError = err instanceof Error ? err.message : 'investing calendar failed';
    rows = [];
  }

  let events = eventsFromInvestingRows(rows);
  let gotFreshNetwork = events.length > 0;

  if (events.length === 0) {
    const ff = await loadFfSchedule();
    const wantActuals = needsActualRefresh(ff.events) || force;
    if (rows.length === 0) {
      try {
        rows = await fetchInvestingCalendar(wantActuals);
      } catch (err) {
        investingError =
          investingError ?? (err instanceof Error ? err.message : 'investing calendar failed');
        rows = [];
      }
    }
    events = ff.events.length > 0 ? mergeInvestingActuals(ff.events, rows) : eventsFromInvestingRows(rows);
    gotFreshNetwork = ff.fromNetwork || rows.length > 0;

    if (events.length === 0 && disk && disk.events.length > 0) {
      events = rows.length > 0 ? mergeInvestingActuals(disk.events, rows) : disk.events;
      if (!gotFreshNetwork) {
        return fromDiskStale(disk, investingError ?? ff.error);
      }
    }

    if (events.length === 0) {
      if (disk && disk.events.length > 0) {
        return fromDiskStale(disk, investingError ?? ff.error);
      }
      return { events: [], error: investingError ?? ff.error };
    }

    if (gotFreshNetwork) {
      const at = Date.now();
      writeDiskCalendarCache(events, at);
      ffCache = { at, events };
      return { events, cachedAt: new Date(at).toISOString(), stale: false };
    }

    if (disk && disk.events.length > 0) {
      return fromDiskStale(disk, investingError ?? ff.error);
    }
    return { events, error: investingError ?? ff.error, stale: true };
  }

  const at = Date.now();
  writeDiskCalendarCache(events, at);
  ffCache = { at, events };
  return { events, cachedAt: new Date(at).toISOString(), stale: false };
}

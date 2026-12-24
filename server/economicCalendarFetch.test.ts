/** @vitest-environment node */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-cal-fetch-'));

vi.mock('./appDataPaths.ts', () => ({
  getProjectDataDir: () => tmpData,
  getTraderJournalAppDir: () => path.join(tmpData, 'app'),
}));

import {
  CALENDAR_CACHE_TTL_MS,
  fetchEconomicCalendar,
  readDiskCalendarCache,
  resetEconomicCalendarMemoryCacheForTests,
  setEconomicCalendarCurlEnabledForTests,
  setEconomicCalendarFetchImplForTests,
  setEconomicCalendarFetchTimeoutForTests,
  writeDiskCalendarCache,
} from './economicCalendarFetch.ts';
import type { EconomicCalendarEvent } from './economicCalendar.ts';

const sampleEvent: EconomicCalendarEvent = {
  id: 'USD|2026-01-01T12:00:00.000Z|CPI',
  title: 'CPI',
  country: 'USD',
  at: '2026-01-01T12:00:00.000Z',
  impact: 'high',
  kind: 'cpi',
  actual: '',
  forecast: '1%',
  previous: '0.9%',
};

beforeEach(() => {
  resetEconomicCalendarMemoryCacheForTests();
  setEconomicCalendarCurlEnabledForTests(false);
  setEconomicCalendarFetchTimeoutForTests(80);
  for (const name of fs.readdirSync(tmpData)) {
    fs.rmSync(path.join(tmpData, name), { recursive: true, force: true });
  }
});

afterEach(() => {
  setEconomicCalendarFetchImplForTests(null);
  setEconomicCalendarCurlEnabledForTests(true);
  setEconomicCalendarFetchTimeoutForTests(null);
  resetEconomicCalendarMemoryCacheForTests();
});

describe('economicCalendarFetch P1-4', () => {
  it('TTL marks disk cache fresh then stale', () => {
    const now = Date.now();
    writeDiskCalendarCache([sampleEvent], now - 1_000);
    expect(readDiskCalendarCache(now)?.fresh).toBe(true);

    writeDiskCalendarCache([sampleEvent], now - CALENDAR_CACHE_TTL_MS - 5_000);
    expect(readDiskCalendarCache(now)?.fresh).toBe(false);
  });

  it('slow network past timeout returns stale disk cache without blocking the loop forever', async () => {
    writeDiskCalendarCache([sampleEvent], Date.now() - CALENDAR_CACHE_TTL_MS - 60_000);

    setEconomicCalendarFetchImplForTests(async (_url, init) => {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => resolve(), 30_000);
        init?.signal?.addEventListener('abort', () => {
          clearTimeout(timer);
          reject(Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }));
        });
      });
      return {
        ok: true,
        status: 200,
        text: async () => '[]',
        json: async () => [],
      };
    });

    const started = Date.now();
    let tick = 0;
    const timer = setInterval(() => {
      tick += 1;
    }, 10);
    const result = await fetchEconomicCalendar(true);
    clearInterval(timer);
    const elapsed = Date.now() - started;

    expect(result.stale).toBe(true);
    expect(result.events[0]?.title).toBe('CPI');
    expect(result.cachedAt).toBeTruthy();
    expect(elapsed).toBeLessThan(1_500);
    expect(tick).toBeGreaterThan(2);
  });

  it('serves fresh disk cache within TTL without hitting network', async () => {
    writeDiskCalendarCache([sampleEvent], Date.now());
    let calls = 0;
    setEconomicCalendarFetchImplForTests(async () => {
      calls += 1;
      throw new Error('network should not be called');
    });
    const result = await fetchEconomicCalendar(false);
    expect(calls).toBe(0);
    expect(result.stale).toBe(false);
    expect(result.events).toHaveLength(1);
  });
});

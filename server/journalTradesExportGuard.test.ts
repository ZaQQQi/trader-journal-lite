import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  decideTradesExportDelivery,
  readTradesExportLastGood,
  writeTradesExportLastGood,
} from './journalTradesExportGuard.ts';
import type { TradesExportFetchResult } from './journalTradesExportPositions.ts';

const dirs: string[] = [];
function tmpDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-export-guard-'));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('decideTradesExportDelivery', () => {
  it('skips all-source and unconfirmed-empty results', () => {
    const failed: TradesExportFetchResult = {
      ok: false,
      error: 'all_sources_failed',
      walletsResolved: true,
      walletCount: 2,
      incomplete: true,
      sources: [],
    };
    expect(decideTradesExportDelivery(failed, null)).toEqual({
      action: 'skip',
      reason: 'all_sources_failed',
    });

    const empty: TradesExportFetchResult = {
      ok: true,
      rows: [],
      walletsResolved: true,
      walletCount: 2,
      incomplete: true,
      sources: [{ source: 'w1:hl', status: 'failed', rows: 0 }],
    };
    expect(decideTradesExportDelivery(empty, { savedAt: '2026-01-01', positionCount: 10, perVenue: {} }))
      .toEqual({ action: 'skip', reason: 'empty_unconfirmed' });
  });

  it('sends confirmed zero and partial position results', () => {
    const zero: TradesExportFetchResult = {
      ok: true,
      rows: [],
      walletsResolved: true,
      walletCount: 1,
      incomplete: false,
      sources: [{ source: 'w1:hl', status: 'ok', rows: 0 }],
    };
    expect(decideTradesExportDelivery(zero, { savedAt: '2026-01-01', positionCount: 4, perVenue: {} }))
      .toMatchObject({ action: 'send', confirmedZero: true, incomplete: false });

    const partial: TradesExportFetchResult = {
      ok: true,
      rows: [{ asset: 'BTC', side: 'long', size: 1, entry: 100, upnl: 0, venue: 'Hyperliquid' }],
      walletsResolved: true,
      walletCount: 2,
      incomplete: true,
      sources: [{ source: 'w1:hl', status: 'failed', rows: 0 }],
    };
    expect(decideTradesExportDelivery(partial, null))
      .toEqual({ action: 'send', incomplete: true, confirmedZero: false });
  });

  it('stores last-good data without addresses', () => {
    const dir = tmpDir();
    writeTradesExportLastGood({ positionCount: 3, perVenue: { Hyperliquid: 2, Aster: 1 } }, dir);
    const saved = readTradesExportLastGood(dir);
    expect(saved?.positionCount).toBe(3);
    expect(JSON.stringify(saved)).not.toMatch(/0x[a-f0-9]{40}/i);
  });

  it('returns null for malformed last-good JSON', () => {
    const dir = tmpDir();
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'trades-export-last-good.json'), '{broken');
    expect(readTradesExportLastGood(dir)).toBeNull();
  });

  it('reports zero_after_nonzero when confirmed zero follows positions', () => {
    const result: TradesExportFetchResult = {
      ok: true,
      rows: [],
      walletsResolved: true,
      walletCount: 1,
      incomplete: false,
      sources: [{ source: 'w1:hl', status: 'ok', rows: 0 }],
    };
    expect(decideTradesExportDelivery(result, {
      savedAt: '2026-12-14T08:17:42Z',
      positionCount: 10,
      perVenue: { Hyperliquid: 10 },
    })).toEqual({
      action: 'send',
      incomplete: false,
      confirmedZero: true,
      zeroAfterNonzero: true,
    });
  });
});

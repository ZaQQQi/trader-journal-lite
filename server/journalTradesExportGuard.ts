import fs from 'node:fs';
import path from 'node:path';
import { writeFileAtomic } from './atomicFile.ts';
import type { TradesExportFetchResult } from './journalTradesExportPositions.ts';
import { getProjectDataDir } from './appDataPaths.ts';

function tradesExportStateDir(): string {
  return path.join(getProjectDataDir(), 'lite-export-state');
}

export type TradesExportLastGood = {
  savedAt: string;
  positionCount: number;
  perVenue: Record<string, number>;
};

export type TradesExportDeliveryDecision =
  | { action: 'skip'; reason: string }
  | {
      action: 'send';
      incomplete: boolean;
      confirmedZero: boolean;
      zeroAfterNonzero?: boolean;
    };

export function decideTradesExportDelivery(
  result: TradesExportFetchResult,
  lastGood: TradesExportLastGood | null,
): TradesExportDeliveryDecision {
  if (!result.ok) return { action: 'skip', reason: result.error };
  if (result.rows.length === 0) {
    if (result.incomplete) return { action: 'skip', reason: 'empty_unconfirmed' };
    return {
      action: 'send',
      incomplete: false,
      confirmedZero: true,
      zeroAfterNonzero: (lastGood?.positionCount ?? 0) > 0,
    };
  }
  return { action: 'send', incomplete: result.incomplete, confirmedZero: false };
}

export function getTradesExportLastGoodPath(stateDir = tradesExportStateDir()): string {
  return path.join(stateDir, 'trades-export-last-good.json');
}

export function readTradesExportLastGood(
  stateDir = tradesExportStateDir(),
): TradesExportLastGood | null {
  try {
    const filePath = getTradesExportLastGoodPath(stateDir);
    if (!fs.existsSync(filePath)) return null;
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<TradesExportLastGood>;
    if (
      typeof parsed.savedAt !== 'string' ||
      typeof parsed.positionCount !== 'number' ||
      !Number.isFinite(parsed.positionCount) ||
      parsed.positionCount < 0 ||
      !parsed.perVenue ||
      typeof parsed.perVenue !== 'object'
    ) {
      return null;
    }
    return {
      savedAt: parsed.savedAt,
      positionCount: parsed.positionCount,
      perVenue: parsed.perVenue,
    };
  } catch {
    return null;
  }
}

export function writeTradesExportLastGood(
  input: Omit<TradesExportLastGood, 'savedAt'>,
  stateDir = tradesExportStateDir(),
): TradesExportLastGood {
  const next: TradesExportLastGood = {
    savedAt: new Date().toISOString(),
    positionCount: input.positionCount,
    perVenue: input.perVenue,
  };
  const dir = stateDir;
  fs.mkdirSync(dir, { recursive: true });
  writeFileAtomic(getTradesExportLastGoodPath(dir), `${JSON.stringify(next, null, 2)}\n`);
  return next;
}

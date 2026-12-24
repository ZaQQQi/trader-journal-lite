import fs from 'node:fs';
import path from 'node:path';
import { ClassicLevel } from 'classic-level';
import { JOURNAL_STORAGE_ORIGINS } from './constants.ts';
import { findChromeLocalStorageLevelDb } from './discoverSources.ts';
import {
  filterJournalStorageSnapshot,
  shouldIncludeBrowserStorageKey,
} from './browserStorageFilter.ts';

/**
 * Chrome Local Storage LevelDB key format:
 *   "_" + origin + "\0" + "\x01" + storageKey
 * The 0x01 byte marks a UTF-16 string key (Chromium).
 */
export function decodeChromeLocalStorageKey(
  rawKey: string,
): { origin: string; storageKey: string } | null {
  if (!rawKey.startsWith('_')) return null;
  const body = rawKey.slice(1);
  for (const origin of JOURNAL_STORAGE_ORIGINS) {
    const prefix = `${origin}\x00`;
    if (!body.startsWith(prefix)) continue;
    let storageKey = body.slice(prefix.length);
    // Strip Chromium type/encoding byte(s) before the actual key name.
    while (storageKey.length > 0 && storageKey.charCodeAt(0) < 32) {
      storageKey = storageKey.slice(1);
    }
    if (!storageKey) return null;
    return { origin, storageKey };
  }
  return null;
}

/**
 * Chrome/Electron store string values with a leading type byte:
 * - 0x00 0x00 + UTF-16LE
 * - 0x00 + UTF-16LE (odd leading pad; common for some keys)
 * - 0x01 + UTF-8  (profiles / many Electron setItem writes)
 * - 0x01 + UTF-16LE (rare)
 */
export function decodeChromeLocalStorageValue(raw: Buffer | string): string {
  const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw, 'latin1');
  if (buf.length === 0) return '';

  // Common: 0x00 0x00 + UTF-16LE
  if (buf.length >= 2 && buf[0] === 0 && buf[1] === 0) {
    return buf.subarray(2).toString('utf16le').replace(/\0+$/, '');
  }

  // Type marker 0x01 + payload
  if (buf[0] === 1 && buf.length >= 2) {
    const b1 = buf[1]!;
    // UTF-8 JSON / digit / quote (profiles, "1", etc.)
    if (b1 === 0x7b || b1 === 0x5b || b1 === 0x22 || (b1 >= 0x30 && b1 <= 0x39)) {
      return buf.subarray(1).toString('utf8');
    }
    return buf.subarray(1).toString('utf16le').replace(/\0+$/, '');
  }

  // Leading 0x00 then UTF-16LE payload (0x5B 0x00 … = "[")
  if (buf.length >= 3 && buf[0] === 0 && buf[1] !== 0 && buf[2] === 0) {
    return buf.subarray(1).toString('utf16le').replace(/\0+$/, '');
  }

  // Mistaken 0x00 + UTF-8 JSON (broken writes) — still recoverable
  if (buf.length >= 2 && buf[0] === 0 && (buf[1] === 0x7b || buf[1] === 0x5b)) {
    return buf.subarray(1).toString('utf8');
  }

  // Already aligned UTF-16LE (ASCII in even bytes, zeros in odd)
  if (buf.length >= 2 && buf.length % 2 === 0 && buf[1] === 0) {
    return buf.toString('utf16le').replace(/\0+$/, '');
  }
  return buf.toString('utf8');
}

export async function readChromeLocalStorageSnapshot(
  chromeProfileDir: string,
): Promise<{ snapshot: Record<string, string>; levelDbPath: string; keyCount: number } | null> {
  const levelDbPath = findChromeLocalStorageLevelDb(chromeProfileDir);
  if (!levelDbPath) return null;

  const db = new ClassicLevel<string, Buffer>(levelDbPath, {
    createIfMissing: false,
    compression: true,
    keyEncoding: 'utf8',
    valueEncoding: 'buffer',
  });

  const snapshot: Record<string, string> = {};

  try {
    for await (const [rawKey, rawValue] of db.iterator()) {
      const decoded = decodeChromeLocalStorageKey(String(rawKey));
      if (!decoded) continue;
      if (!shouldIncludeBrowserStorageKey(decoded.storageKey)) continue;
      snapshot[decoded.storageKey] = decodeChromeLocalStorageValue(rawValue);
    }
  } finally {
    await db.close().catch(() => {});
  }

  const sanitized = filterJournalStorageSnapshot(snapshot);
  return {
    snapshot: sanitized,
    levelDbPath,
    keyCount: Object.keys(sanitized).length,
  };
}

export function writePendingBrowserSnapshot(profilesDir: string, snapshot: Record<string, string>): string {
  fs.mkdirSync(profilesDir, { recursive: true });
  const target = path.join(profilesDir, 'chrome-localStorage-pending.json');
  fs.writeFileSync(target, `${JSON.stringify(snapshot, null, 2)}\n`, 'utf8');
  return target;
}

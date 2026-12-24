import fs from 'node:fs';
import path from 'node:path';
import { ClassicLevel } from 'classic-level';
import { getProfilesDir } from '../server/desktopStorage.ts';
import { decodeChromeLocalStorageValue } from './readChromeLocalStorage.ts';
import { mergeMyWalletsRaw, MY_WALLETS_STORAGE_KEY } from './mergeMyWalletsStorage.ts';

/** Packaged UI origin — must match DESKTOP_FIXED_HOST/PORT in paths.ts. */
export function desktopProdOrigin(): string {
  return 'http://127.0.0.1:5179';
}

export function electronLocalStorageLevelDbPath(profilesDir = getProfilesDir()): string {
  return path.join(profilesDir, 'Partitions', 'trader-journal', 'Local Storage', 'leveldb');
}

function encodeLocalStorageKey(origin: string, storageKey: string): Buffer {
  return Buffer.from(`_${origin}\x00\x01${storageKey}`, 'utf8');
}

/** Match Electron localStorage.setItem encoding: 0x01 + UTF-8. */
function encodeLocalStorageValue(value: string): Buffer {
  return Buffer.concat([Buffer.from([1]), Buffer.from(value, 'utf8')]);
}

/**
 * Write journal keys into Electron partition LevelDB for a fixed origin.
 * Call ONLY when no BrowserWindow is using the partition (before first window).
 */
export async function writeSnapshotToElectronLocalStorage(
  snapshot: Record<string, string>,
  opts?: { origin?: string; profilesDir?: string },
): Promise<{ origin: string; keysWritten: number; myWalletsTotal: number }> {
  const origin = opts?.origin ?? desktopProdOrigin();
  const levelDbPath = electronLocalStorageLevelDbPath(opts?.profilesDir);
  if (!fs.existsSync(levelDbPath)) {
    throw new Error(`Electron Local Storage not found: ${levelDbPath}`);
  }

  const db = new ClassicLevel<Buffer, Buffer>(levelDbPath, {
    createIfMissing: false,
    compression: true,
    keyEncoding: 'buffer',
    valueEncoding: 'buffer',
  });

  let keysWritten = 0;
  let myWalletsTotal = 0;

  try {
    let nextSnapshot = { ...snapshot };
    if (typeof snapshot[MY_WALLETS_STORAGE_KEY] === 'string') {
      const existingKey = encodeLocalStorageKey(origin, MY_WALLETS_STORAGE_KEY);
      let existingRaw: string | null = null;
      try {
        const buf = await db.get(existingKey);
        existingRaw = decodeChromeLocalStorageValue(buf);
      } catch {
        /* missing */
      }
      nextSnapshot[MY_WALLETS_STORAGE_KEY] = mergeMyWalletsRaw(
        existingRaw,
        snapshot[MY_WALLETS_STORAGE_KEY],
      );
    }

    const batch = db.batch();
    for (const [storageKey, value] of Object.entries(nextSnapshot)) {
      const encodedKey = encodeLocalStorageKey(origin, storageKey);
      // Preserve desktop profile auth (password/PIN) — Chrome snapshot must not clobber it.
      if (storageKey.startsWith('trade-journal:profile:v1:')) {
        try {
          const existingBuf = await db.get(encodedKey);
          const existingRaw = decodeChromeLocalStorageValue(existingBuf);
          const existing = JSON.parse(existingRaw) as { passwordWrap?: unknown };
          if (existing?.passwordWrap) {
            continue;
          }
        } catch {
          /* missing — write incoming */
        }
      }
      batch.put(encodedKey, encodeLocalStorageValue(value));
      keysWritten += 1;
    }
    await batch.write();

    if (typeof nextSnapshot[MY_WALLETS_STORAGE_KEY] === 'string') {
      try {
        const arr = JSON.parse(nextSnapshot[MY_WALLETS_STORAGE_KEY]) as unknown[];
        myWalletsTotal = Array.isArray(arr) ? arr.length : 0;
      } catch {
        myWalletsTotal = 0;
      }
    }
  } finally {
    await db.close().catch(() => {});
  }

  return { origin, keysWritten, myWalletsTotal };
}

/** Read one key from Electron LS (app must not hold the DB). */
export async function readElectronLocalStorageKey(
  storageKey: string,
  opts?: { origin?: string; profilesDir?: string },
): Promise<string | null> {
  const origin = opts?.origin ?? desktopProdOrigin();
  const levelDbPath = electronLocalStorageLevelDbPath(opts?.profilesDir);
  if (!fs.existsSync(levelDbPath)) return null;

  const db = new ClassicLevel<Buffer, Buffer>(levelDbPath, {
    createIfMissing: false,
    compression: true,
    keyEncoding: 'buffer',
    valueEncoding: 'buffer',
  });
  try {
    const buf = await db.get(encodeLocalStorageKey(origin, storageKey));
    return decodeChromeLocalStorageValue(buf);
  } catch {
    return null;
  } finally {
    await db.close().catch(() => {});
  }
}

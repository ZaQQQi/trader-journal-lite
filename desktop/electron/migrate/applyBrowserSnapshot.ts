import fs from 'node:fs';
import path from 'node:path';
import type { BrowserWindow } from 'electron';
import { getProfilesDir } from '../server/desktopStorage.ts';
import { APPLIED_BROWSER_SNAPSHOT, PENDING_BROWSER_SNAPSHOT } from './constants.ts';
import { resolveMigrationPaths } from './discoverSources.ts';
import {
  countWatchWalletsInRaw,
  countWalletsInRaw,
  mergeMyWalletsRaw,
  MY_WALLETS_STORAGE_KEY,
} from './mergeMyWalletsStorage.ts';
import { readChromeLocalStorageSnapshot, writePendingBrowserSnapshot } from './readChromeLocalStorage.ts';
import {
  desktopProdOrigin,
  readElectronLocalStorageKey,
  writeSnapshotToElectronLocalStorage,
} from './writeElectronLocalStorage.ts';

type AppliedMeta = {
  appliedAt?: string;
  keys?: number;
  myWalletsWatchCount?: number;
  myWalletsTotal?: number;
  hasMyWalletsKey?: boolean;
  origin?: string;
  verifiedWalletCount?: number | null;
  method?: string;
};

export function hasPendingBrowserMigration(): boolean {
  return fs.existsSync(path.join(getProfilesDir(), PENDING_BROWSER_SNAPSHOT));
}

export function hasAppliedBrowserMigration(): boolean {
  return fs.existsSync(path.join(getProfilesDir(), APPLIED_BROWSER_SNAPSHOT));
}

function readAppliedMeta(): AppliedMeta {
  const appliedPath = path.join(getProfilesDir(), APPLIED_BROWSER_SNAPSHOT);
  if (!fs.existsSync(appliedPath)) return {};
  try {
    return JSON.parse(fs.readFileSync(appliedPath, 'utf8')) as AppliedMeta;
  } catch {
    return {};
  }
}

function appliedKeyCount(): number {
  const keys = readAppliedMeta().keys;
  return typeof keys === 'number' ? keys : 0;
}

function shouldQueueChromeSnapshot(
  snapshot: Record<string, string>,
  keyCount: number,
  diskWatchCount: number | null,
): { queue: boolean; reason: string } {
  if (keyCount <= 0) return { queue: false, reason: 'empty snapshot' };
  if (hasPendingBrowserMigration()) return { queue: false, reason: 'pending already' };

  const chromeWalletsRaw = snapshot[MY_WALLETS_STORAGE_KEY];
  const chromeWatchCount = countWatchWalletsInRaw(chromeWalletsRaw);
  const chromeTotal = countWalletsInRaw(chromeWalletsRaw);
  const hasMyWalletsKey = typeof chromeWalletsRaw === 'string';
  const applied = readAppliedMeta();
  const appliedWatch = applied.myWalletsWatchCount;
  const appliedTotal = applied.myWalletsTotal;

  if (!hasAppliedBrowserMigration()) {
    return { queue: true, reason: 'never applied' };
  }
  // Old applies (before verify) or wrong-origin applies must run again.
  if (applied.origin == null || applied.verifiedWalletCount == null) {
    return { queue: true, reason: 'previous apply not verified' };
  }
  if (typeof applied.origin === 'string' && !applied.origin.includes(':5179')) {
    return { queue: true, reason: `previous apply on wrong origin (${applied.origin})` };
  }
  // In-page applies can look verified then get overwritten by React — redo unless LevelDB apply.
  if (applied.method !== 'leveldb' && applied.method !== 'leveldb-repair') {
    return { queue: true, reason: 'previous apply was not LevelDB (may have been overwritten)' };
  }
  if (appliedKeyCount() < keyCount) {
    return { queue: true, reason: `more keys (${keyCount} > ${appliedKeyCount()})` };
  }
  // Prefer live disk count — merge can collapse duplicates so Chrome watch > applied meta.
  const effectiveDiskWatch = diskWatchCount ?? appliedWatch ?? 0;
  // Require a real gap (duplicates/merge noise is usually 1).
  if (hasMyWalletsKey && chromeWatchCount > effectiveDiskWatch + 1) {
    return {
      queue: true,
      reason: `more watch wallets in Chrome (${chromeWatchCount} > disk ${effectiveDiskWatch})`,
    };
  }
  if (hasMyWalletsKey && chromeTotal > (appliedTotal ?? 0) + 2) {
    return {
      queue: true,
      reason: `more my-wallets in Chrome (${chromeTotal} > ${appliedTotal ?? 0})`,
    };
  }
  // First successful LS apply had 0 watches / missing key — keep retrying while Chrome has watches.
  if (hasMyWalletsKey && chromeWatchCount > 0 && effectiveDiskWatch === 0) {
    return { queue: true, reason: 'Chrome has watches; desktop disk has none' };
  }
  return { queue: false, reason: 'up to date' };
}

/** If installer skipped Chrome LS (file locked), try again at desktop launch. */
export async function preparePendingChromeSnapshot(): Promise<boolean> {
  const { sources, targets } = resolveMigrationPaths();
  if (!sources.chromeProfileDir) return hasPendingBrowserMigration();

  try {
    const read = await readChromeLocalStorageSnapshot(sources.chromeProfileDir);
    if (!read || read.keyCount === 0) return hasPendingBrowserMigration();

    const pendingPath = path.join(targets.profilesDir, PENDING_BROWSER_SNAPSHOT);
    if (fs.existsSync(pendingPath)) {
      try {
        const pending = JSON.parse(fs.readFileSync(pendingPath, 'utf8')) as Record<string, string>;
        const pendingWatch = countWatchWalletsInRaw(pending[MY_WALLETS_STORAGE_KEY]);
        const chromeWatch = countWatchWalletsInRaw(read.snapshot[MY_WALLETS_STORAGE_KEY]);
        if (
          chromeWatch > pendingWatch ||
          read.keyCount > Object.keys(pending).length ||
          countWalletsInRaw(read.snapshot[MY_WALLETS_STORAGE_KEY]) >
            countWalletsInRaw(pending[MY_WALLETS_STORAGE_KEY])
        ) {
          writePendingBrowserSnapshot(targets.profilesDir, read.snapshot);
          console.log(
            `[desktop] refreshed pending Chrome LS (${read.keyCount} keys, watch ${pendingWatch} → ${chromeWatch})`,
          );
        }
      } catch {
        writePendingBrowserSnapshot(targets.profilesDir, read.snapshot);
      }
      return true;
    }

    const diskRaw = await readElectronLocalStorageKey(MY_WALLETS_STORAGE_KEY, {
      origin: desktopProdOrigin(),
      profilesDir: targets.profilesDir,
    }).catch(() => null);
    const diskWatch = countWatchWalletsInRaw(diskRaw);

    const decision = shouldQueueChromeSnapshot(read.snapshot, read.keyCount, diskWatch);
    if (!decision.queue) {
      console.log(`[desktop] Chrome LS skip queue: ${decision.reason}`);
      return false;
    }

    writePendingBrowserSnapshot(targets.profilesDir, read.snapshot);
    console.log(
      `[desktop] queued Chrome localStorage migration (${read.keyCount} keys, ${decision.reason})`,
    );
    return true;
  } catch (err) {
    console.warn(
      '[desktop] Chrome localStorage not readable (close the web journal and retry):',
      err instanceof Error ? err.message : err,
    );
    return hasPendingBrowserMigration();
  }
}

export async function applyPendingBrowserMigrationToDisk(): Promise<boolean> {
  const profilesDir = getProfilesDir();
  const pendingPath = path.join(profilesDir, PENDING_BROWSER_SNAPSHOT);
  if (!fs.existsSync(pendingPath)) return false;

  const raw = fs.readFileSync(pendingPath, 'utf8');
  const snapshot = JSON.parse(raw) as Record<string, string>;
  const keys = Object.keys(snapshot);
  if (keys.length === 0) {
    fs.unlinkSync(pendingPath);
    return false;
  }

  try {
    const written = await writeSnapshotToElectronLocalStorage(snapshot, {
      origin: desktopProdOrigin(),
      profilesDir,
    });

    const verifyRaw = await readElectronLocalStorageKey(MY_WALLETS_STORAGE_KEY, {
      origin: written.origin,
      profilesDir,
    });
    const verifiedWalletCount = countWalletsInRaw(verifyRaw);
    const myWalletsWatchCount = countWatchWalletsInRaw(verifyRaw);
    const expected = countWalletsInRaw(snapshot[MY_WALLETS_STORAGE_KEY]);

    if (
      typeof snapshot[MY_WALLETS_STORAGE_KEY] === 'string' &&
      verifiedWalletCount < Math.max(1, Math.min(expected, written.myWalletsTotal))
    ) {
      console.error(
        `[desktop] LevelDB apply verify failed: disk my-wallets=${verifiedWalletCount} expected~${written.myWalletsTotal}`,
      );
      return false;
    }

    fs.writeFileSync(
      path.join(profilesDir, APPLIED_BROWSER_SNAPSHOT),
      `${JSON.stringify(
        {
          appliedAt: new Date().toISOString(),
          keys: keys.length,
          myWalletsWatchCount,
          myWalletsTotal: verifiedWalletCount,
          hasMyWalletsKey: verifyRaw != null,
          origin: written.origin,
          verifiedWalletCount,
          method: 'leveldb',
        },
        null,
        2,
      )}\n`,
      'utf8',
    );
    fs.unlinkSync(pendingPath);
    console.log(
      `[desktop] applied Chrome LS via LevelDB (${keys.length} keys, my-wallets=${verifiedWalletCount} watch=${myWalletsWatchCount}, ${written.origin})`,
    );
    return true;
  } catch (err) {
    console.warn(
      '[desktop] LevelDB apply failed (will try in-window):',
      err instanceof Error ? err.message : err,
    );
    return false;
  }
}

export async function applyPendingBrowserMigration(win: BrowserWindow): Promise<boolean> {
  const profilesDir = getProfilesDir();
  const pendingPath = path.join(profilesDir, PENDING_BROWSER_SNAPSHOT);
  if (!fs.existsSync(pendingPath)) return false;

  const raw = fs.readFileSync(pendingPath, 'utf8');
  const snapshot = JSON.parse(raw) as Record<string, string>;
  const keys = Object.keys(snapshot);

  if (keys.length === 0) {
    fs.unlinkSync(pendingPath);
    return false;
  }

  // Merge my-wallets in Node against current desktop localStorage (never wipe watches).
  if (typeof snapshot[MY_WALLETS_STORAGE_KEY] === 'string') {
    try {
      const existingRaw = (await win.webContents.executeJavaScript(
        `localStorage.getItem(${JSON.stringify(MY_WALLETS_STORAGE_KEY)})`,
        true,
      )) as string | null;
      snapshot[MY_WALLETS_STORAGE_KEY] = mergeMyWalletsRaw(
        existingRaw,
        snapshot[MY_WALLETS_STORAGE_KEY],
      );
    } catch (err) {
      console.warn(
        '[desktop] my-wallets merge skipped:',
        err instanceof Error ? err.message : err,
      );
    }
  }

  const mergedWalletsRaw = snapshot[MY_WALLETS_STORAGE_KEY];
  const myWalletsWatchCount = countWatchWalletsInRaw(mergedWalletsRaw);
  const myWalletsTotal = countWalletsInRaw(mergedWalletsRaw);
  const hasMyWalletsKey = typeof mergedWalletsRaw === 'string';

  const origin = (await win.webContents.executeJavaScript('location.origin', true)) as string;
  const verify = (await win.webContents.executeJavaScript(
    `(function () {
      const snapshot = ${JSON.stringify(snapshot)};
      const PROFILE_PREFIX = 'trade-journal:profile:v1';
      const INDEX_KEY = 'trade-journal:profiles-index:v1';
      const MY_WALLETS_KEY = ${JSON.stringify(MY_WALLETS_STORAGE_KEY)};
      const PIN_FIELDS = ['pinSalt', 'pinVerifier', 'pinWrap', 'pinLength', 'pinFailCount', 'pinLockedUntil', 'pinLockLevel', 'pinKdf'];
      function isProfileKey(key) {
        return key === PROFILE_PREFIX || key.startsWith(PROFILE_PREFIX + ':');
      }
      function indexProfileCount(raw) {
        try {
          const parsed = JSON.parse(raw);
          return Array.isArray(parsed && parsed.profiles) ? parsed.profiles.length : 0;
        } catch (e) {
          return 0;
        }
      }
      function mergeProfile(existingRaw, incomingRaw) {
        try {
          const existing = JSON.parse(existingRaw);
          const incoming = JSON.parse(incomingRaw);
          if (!incoming || typeof incoming !== 'object') return existingRaw;
          // Desktop auth wins once a password wrap exists — never re-import Chrome PIN/password.
          if (existing && existing.passwordWrap) {
            return existingRaw;
          }
          const next = Object.assign({}, incoming);
          if (existing && existing.pinWrap && !incoming.pinWrap) {
            for (const field of PIN_FIELDS) {
              if (field in existing) next[field] = existing[field];
            }
          }
          return JSON.stringify(next);
        } catch (e) {
          return incomingRaw;
        }
      }
      let written = 0;
      let walletCount = -1;
      for (const [key, value] of Object.entries(snapshot)) {
        try {
          if (isProfileKey(key)) {
            const existing = localStorage.getItem(key);
            localStorage.setItem(key, existing ? mergeProfile(existing, value) : value);
          } else if (key === INDEX_KEY) {
            const existing = localStorage.getItem(key);
            if (existing && indexProfileCount(existing) > 0 && indexProfileCount(value) === 0) {
              continue;
            }
            localStorage.setItem(key, value);
          } else if (key === MY_WALLETS_KEY) {
            // Already merged in main process against current desktop list.
            localStorage.setItem(key, value);
          } else {
            localStorage.setItem(key, value);
          }
          written += 1;
        } catch (e) { /* quota */ }
      }
      try {
        const raw = localStorage.getItem(MY_WALLETS_KEY);
        walletCount = raw ? JSON.parse(raw).length : 0;
      } catch (e) {
        walletCount = -1;
      }
      return { written: written, walletCount: walletCount, origin: location.origin };
    })()`,
    true,
  )) as { written?: number; walletCount?: number; origin?: string };

  if (
    hasMyWalletsKey &&
    typeof verify?.walletCount === 'number' &&
    verify.walletCount >= 0 &&
    verify.walletCount < myWalletsTotal
  ) {
    console.error(
      `[desktop] Chrome LS apply verify failed on ${origin}: localStorage my-wallets=${verify.walletCount} expected>=${myWalletsTotal} — keeping pending`,
    );
    return false;
  }

  const appliedPath = path.join(profilesDir, APPLIED_BROWSER_SNAPSHOT);
  // Must stamp method — without it shouldQueue() re-queues every boot and LevelDB
  // apply overwrites desktop profile auth (PIN/password) from Chrome again.
  fs.writeFileSync(
    appliedPath,
    `${JSON.stringify(
      {
        appliedAt: new Date().toISOString(),
        keys: keys.length,
        myWalletsWatchCount,
        myWalletsTotal,
        hasMyWalletsKey,
        origin: typeof verify?.origin === 'string' ? verify.origin : origin,
        verifiedWalletCount: verify?.walletCount ?? null,
        method: 'leveldb-repair',
      },
      null,
      2,
    )}\n`,
    'utf8',
  );
  fs.unlinkSync(pendingPath);
  console.log(
    `[desktop] applied Chrome localStorage migration (${keys.length} keys, my-wallets watch=${myWalletsWatchCount} total=${myWalletsTotal}, origin=${origin}, verified=${verify?.walletCount ?? '?'})`,
  );
  return true;
}

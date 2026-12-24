import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertVendorDesktopReady } from './patch-vendor-desktop.mjs';

/** @type {Array<string | { from: string; to?: string }>} */
export const COPY_ENTRIES = [
  'src',
  'server',
  'public',
  'index.html',
  'vite.config.ts',
  'vitest.config.ts',
  'tsconfig.json',
  'tsconfig.app.json',
  'tsconfig.node.json',
  { from: 'package.json', to: 'package.json' },
  { from: 'package.json', to: 'package.journal.json' },
];

const SKIP_DIR_NAMES = new Set(['node_modules', 'dist', '.git', 'data']);
const PRESERVE_IN_VENDOR = new Set(['node_modules', 'data', 'package-lock.json']);

function sleepSync(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    /* busy wait — sync script only, keeps Node deps minimal */
  }
}

function isBusyRenameError(err) {
  const code = err && typeof err === 'object' ? err.code : '';
  return code === 'EPERM' || code === 'EACCES' || code === 'EBUSY';
}

/**
 * Rename with short retries (Windows often holds vendor open briefly).
 * @param {string} from
 * @param {string} to
 * @param {(line: string) => void} note
 * @param {number} [attempts]
 */
export function renameWithRetry(from, to, note, attempts = 6) {
  let lastErr;
  for (let i = 0; i < attempts; i += 1) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (err) {
      lastErr = err;
      if (!isBusyRenameError(err) || i === attempts - 1) throw err;
      const wait = 150 * (i + 1);
      note(`retry rename ${path.basename(from)}→${path.basename(to)} after ${wait}ms (${err.code})`);
      sleepSync(wait);
    }
  }
  throw lastErr;
}

/**
 * Overlay staging files into live vendor without renaming the vendor root
 * (keeps node_modules/data locked handles intact).
 * @param {string} stagingRoot
 * @param {string} vendorRoot
 * @param {(line: string) => void} note
 */
export function overlayStagingIntoVendor(stagingRoot, vendorRoot, note) {
  if (!fs.existsSync(vendorRoot)) {
    fs.mkdirSync(vendorRoot, { recursive: true });
  }
  for (const name of fs.readdirSync(stagingRoot)) {
    if (PRESERVE_IN_VENDOR.has(name)) continue;
    const src = path.join(stagingRoot, name);
    const dest = path.join(vendorRoot, name);
    const stat = fs.statSync(src);
    if (stat.isDirectory()) {
      if (fs.existsSync(dest)) rimraf(dest);
      copyDir(src, dest);
    } else {
      copyFile(src, dest);
    }
  }
  note('overlay: vendor.tmp → vendor (in-place; vendor root not renamed)');
  rimraf(stagingRoot);
  note('removed: vendor.tmp after overlay');
}

/**
 * @param {{
 *   vendorRoot: string;
 *   stagingRoot: string;
 *   backupRoot: string;
 *   note: (line: string) => void;
 * }} args
 * @returns {{ ok: true } | { ok: false; error: string }}
 */
export function commitVendorStaging({ vendorRoot, stagingRoot, backupRoot, note }) {
  rimraf(backupRoot);
  try {
    if (fs.existsSync(vendorRoot)) {
      renameWithRetry(vendorRoot, backupRoot, note);
      note('renamed: vendor → vendor.old');
    }
    try {
      renameWithRetry(stagingRoot, vendorRoot, note);
      note('renamed: vendor.tmp → vendor');
    } catch (err) {
      if (fs.existsSync(backupRoot) && !fs.existsSync(vendorRoot)) {
        try {
          renameWithRetry(backupRoot, vendorRoot, note);
          note('restored: vendor.old → vendor after failed commit');
        } catch {
          /* keep original err */
        }
      }
      throw err;
    }

    if (fs.existsSync(backupRoot)) {
      for (const name of PRESERVE_IN_VENDOR) {
        const from = path.join(backupRoot, name);
        const dest = path.join(vendorRoot, name);
        if (!fs.existsSync(from)) continue;
        if (fs.existsSync(dest)) rimraf(dest);
        renameWithRetry(from, dest, note);
        note(`preserved: vendor.old/${name} → vendor/${name}`);
      }
      rimraf(backupRoot);
      note('removed: vendor.old');
    }
    return { ok: true };
  } catch (err) {
    if (!isBusyRenameError(err)) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
    note(
      'WARN: vendor rename locked (EPERM/EACCES) — falling back to in-place overlay. Close Trader Journal Desktop if sync keeps failing.',
    );
    // Restore vendor root if we moved it away but could not swap staging in.
    if (!fs.existsSync(vendorRoot) && fs.existsSync(backupRoot)) {
      try {
        renameWithRetry(backupRoot, vendorRoot, note);
        note('restored: vendor.old → vendor before overlay');
      } catch (restoreErr) {
        return {
          ok: false,
          error:
            `Cannot rename desktop/vendor (locked). Close Trader Journal Desktop and retry. ` +
            `(${restoreErr instanceof Error ? restoreErr.message : String(restoreErr)})`,
        };
      }
    }
    if (!fs.existsSync(stagingRoot)) {
      return {
        ok: false,
        error:
          'Cannot rename desktop/vendor (locked by Desktop or antivirus). Close Trader Journal Desktop and retry desktop:sync.',
      };
    }
    try {
      overlayStagingIntoVendor(stagingRoot, vendorRoot, note);
      if (fs.existsSync(backupRoot)) {
        rimraf(backupRoot);
        note('removed: leftover vendor.old after overlay');
      }
      return { ok: true };
    } catch (overlayErr) {
      return {
        ok: false,
        error:
          `desktop:sync failed — desktop/vendor is locked (close Trader Journal Desktop). ` +
          `${overlayErr instanceof Error ? overlayErr.message : String(overlayErr)}`,
      };
    }
  }
}

/**
 * @param {{ cwd?: string; desktopRoot?: string }} [options]
 * @returns {{
 *   available: boolean;
 *   reason?: string;
 *   desktopRoot?: string;
 *   journalRoot?: string;
 *   vendorRoot?: string;
 *   lastSyncedAt?: string | null;
 * }}
 */
export function resolveDesktopSyncLayout(options = {}) {
  /** @type {string[]} */
  const candidates = [];
  if (options.desktopRoot) candidates.push(path.resolve(options.desktopRoot));
  if (options.cwd) candidates.push(path.resolve(options.cwd));
  candidates.push(process.cwd());
  candidates.push(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));

  const seen = new Set();
  for (const desktopRoot of candidates) {
    if (seen.has(desktopRoot)) continue;
    seen.add(desktopRoot);

    const scriptPath = path.join(desktopRoot, 'scripts', 'sync-from-journal.mjs');
    const journalRoot = path.resolve(desktopRoot, '..');
    if (!fs.existsSync(scriptPath)) continue;
    if (!fs.existsSync(path.join(journalRoot, 'package.json'))) continue;

    const vendorRoot = path.join(desktopRoot, 'vendor');
    let lastSyncedAt = null;
    const manifest = readSyncManifest(vendorRoot);
    if (manifest && typeof manifest.syncedAt === 'string') lastSyncedAt = manifest.syncedAt;

    return {
      available: true,
      desktopRoot,
      journalRoot,
      vendorRoot,
      lastSyncedAt,
    };
  }

  return {
    available: false,
    reason: 'Dev repo not found (desktop/scripts missing). Not available in installed .exe.',
  };
}

export function hashFile(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

/**
 * @param {string} dir
 * @returns {string[]}
 */
export function listSyncedRelativeFiles(dir) {
  /** @type {string[]} */
  const out = [];
  if (!fs.existsSync(dir)) return out;

  /** @param {string} current @param {string} rel */
  function walk(current, rel) {
    for (const name of fs.readdirSync(current, { withFileTypes: true })) {
      if (name.isDirectory() && SKIP_DIR_NAMES.has(name.name)) continue;
      const nextRel = rel ? `${rel}/${name.name}` : name.name;
      const full = path.join(current, name.name);
      if (name.isDirectory()) walk(full, nextRel);
      else if (name.isFile()) out.push(nextRel.replace(/\\/g, '/'));
    }
  }
  walk(dir, '');
  out.sort();
  return out;
}

/**
 * @param {string} vendorRoot
 * @returns {null | {
 *   syncedAt?: string;
 *   version?: string;
 *   journalRoot?: string;
 *   vendorRoot?: string;
 *   files?: Record<string, string>;
 *   entries?: string[];
 * }}
 */
export function readSyncManifest(vendorRoot) {
  const manifestPath = path.join(vendorRoot, '.sync-manifest.json');
  if (!fs.existsSync(manifestPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Build sha256 map for all files that sync copies into vendor (relative to staging/vendor root).
 * @param {string} journalRoot
 * @param {string} [desktopRoot] for vite.desktop.config.ts
 * @returns {Record<string, string>}
 */
export function buildJournalSyncFileHashes(journalRoot, desktopRoot) {
  /** @type {Record<string, string>} */
  const files = {};
  for (const entry of COPY_ENTRIES) {
    const from = typeof entry === 'string' ? entry : entry.from;
    const to = typeof entry === 'string' ? entry : (entry.to ?? entry.from);
    const src = path.join(journalRoot, from);
    if (!fs.existsSync(src)) {
      throw new Error(`Sync source missing (fail-loud): ${from}`);
    }
    const stat = fs.statSync(src);
    if (stat.isFile()) {
      files[to.replace(/\\/g, '/')] = hashFile(src);
      continue;
    }
    for (const rel of listSyncedRelativeFiles(src)) {
      files[`${to}/${rel}`.replace(/\\/g, '/')] = hashFile(path.join(src, rel));
    }
  }
  if (desktopRoot) {
    const viteConfigSrc = path.join(desktopRoot, 'vite.desktop.config.ts');
    if (fs.existsSync(viteConfigSrc)) {
      files['vite.desktop.config.ts'] = hashFile(viteConfigSrc);
    }
  }
  return files;
}

function rimraf(target) {
  if (!fs.existsSync(target)) return;
  fs.rmSync(target, { recursive: true, force: true });
}

function copyFile(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

function copyDir(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const name of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (name.isDirectory() && SKIP_DIR_NAMES.has(name.name)) continue;
    const src = path.join(srcDir, name.name);
    const dest = path.join(destDir, name.name);
    if (name.isDirectory()) copyDir(src, dest);
    else if (name.isFile()) copyFile(src, dest);
  }
}

function sameHashMaps(a, b) {
  if (!a || !b) return false;
  const keysA = Object.keys(a).sort();
  const keysB = Object.keys(b).sort();
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i += 1) {
    if (keysA[i] !== keysB[i]) return false;
    if (a[keysA[i]] !== b[keysB[i]]) return false;
  }
  return true;
}

/**
 * Fail-loud hash + version check of a vendor (or staging) tree vs journal.
 * @param {string} root
 * @param {string} sourceRoot
 * @param {string} [desktopPkgRoot]
 * @returns {{ ok: boolean; missing: string[]; log: string[]; filesChecked: number }}
 */
export function verifyVendorSource(root, sourceRoot, desktopPkgRoot) {
  /** @type {string[]} */
  const log = [];
  /** @type {string[]} */
  const missing = [];
  let filesChecked = 0;

  const rootPkgPath = path.join(sourceRoot, 'package.json');
  const vendorPkgPath = path.join(root, 'package.json');
  if (!fs.existsSync(rootPkgPath)) {
    missing.push(`journal package.json (${rootPkgPath})`);
  } else if (!fs.existsSync(vendorPkgPath)) {
    missing.push('vendor/package.json');
  } else {
    const rootVersion = JSON.parse(fs.readFileSync(rootPkgPath, 'utf8')).version;
    const vendorVersion = JSON.parse(fs.readFileSync(vendorPkgPath, 'utf8')).version;
    if (rootVersion !== vendorVersion) {
      missing.push(`package.json version (journal ${rootVersion} ≠ vendor ${vendorVersion})`);
      log.push(`MISMATCH: package.json version journal=${rootVersion} vendor=${vendorVersion}`);
    } else {
      log.push(`ok: package.json version ${rootVersion}`);
    }
  }

  if (desktopPkgRoot) {
    const desktopPkgPath = path.join(desktopPkgRoot, 'package.json');
    if (fs.existsSync(desktopPkgPath) && fs.existsSync(rootPkgPath)) {
      const rootVersion = JSON.parse(fs.readFileSync(rootPkgPath, 'utf8')).version;
      const desktopVersion = JSON.parse(fs.readFileSync(desktopPkgPath, 'utf8')).version;
      if (rootVersion !== desktopVersion) {
        missing.push(`desktop package.json version (journal ${rootVersion} ≠ desktop ${desktopVersion})`);
        log.push(`MISMATCH: desktop package.json version ${desktopVersion}`);
      } else {
        log.push(`ok: desktop package.json version ${desktopVersion}`);
      }
    }
  }

  /** @type {Record<string, string>} */
  let expected;
  try {
    expected = buildJournalSyncFileHashes(sourceRoot, desktopPkgRoot);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    missing.push(message);
    log.push(`FAIL: ${message}`);
    return { ok: false, missing, log, filesChecked };
  }

  for (const [rel, expectedHash] of Object.entries(expected)) {
    filesChecked += 1;
    const dest = path.join(root, rel);
    if (!fs.existsSync(dest) || !fs.statSync(dest).isFile()) {
      missing.push(`vendor missing: ${rel}`);
      log.push(`MISSING: vendor/${rel}`);
      continue;
    }
    const actual = hashFile(dest);
    if (actual !== expectedHash) {
      missing.push(`hash mismatch: ${rel}`);
      log.push(`MISMATCH sha256: vendor/${rel}`);
    }
  }

  if (missing.length === 0) {
    log.push(`ok: ${filesChecked} synced file hashes match journal`);
  }

  const manifest = readSyncManifest(root);
  if (!manifest?.files) {
    missing.push('vendor/.sync-manifest.json files map');
    log.push('MISSING: vendor/.sync-manifest.json (files sha256 map)');
  } else if (!sameHashMaps(manifest.files, expected)) {
    missing.push('sync manifest files map out of date');
    log.push('MISMATCH: .sync-manifest.json files ≠ journal hashes');
  } else {
    log.push(`ok: sync manifest (${Object.keys(manifest.files).length} hashes)`);
  }

  return { ok: missing.length === 0, missing, log, filesChecked };
}

/**
 * @param {{
 *   cwd?: string;
 *   desktopRoot?: string;
 *   failBeforeCommit?: boolean;
 *   failAfterCopiedFiles?: number;
 * }} [options]
 */
export function runDesktopVendorSync(options = {}) {
  /** @type {string[]} */
  const log = [];
  const layout = resolveDesktopSyncLayout(options);
  if (!layout.available || !layout.desktopRoot || !layout.journalRoot || !layout.vendorRoot) {
    return { ok: false, error: layout.reason ?? 'Desktop sync unavailable', log };
  }

  const { desktopRoot, journalRoot, vendorRoot } = layout;
  const stagingRoot = `${vendorRoot}.tmp`;
  const backupRoot = `${vendorRoot}.old`;

  function note(line) {
    log.push(line);
  }

  try {
    let expectedHashes;
    try {
      expectedHashes = buildJournalSyncFileHashes(journalRoot, desktopRoot);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, error: message, log };
    }

    const existingManifest = readSyncManifest(vendorRoot);
    if (
      existingManifest?.files &&
      sameHashMaps(existingManifest.files, expectedHashes) &&
      fs.existsSync(path.join(vendorRoot, 'package.json'))
    ) {
      const assertOk = assertVendorDesktopReady(vendorRoot);
      for (const line of assertOk.log) note(line);
      if (!assertOk.ok) {
        return { ok: false, error: assertOk.error, log };
      }
      const check = verifyVendorSource(vendorRoot, journalRoot, desktopRoot);
      for (const line of check.log) note(line);
      if (!check.ok) {
        return {
          ok: false,
          error: `Sync verify failed:\n - ${check.missing.join('\n - ')}`,
          log,
        };
      }
      note('Sync idempotent: vendor already matches journal hashes — no changes.');
      return {
        ok: true,
        log,
        syncedAt: existingManifest.syncedAt,
        journalRoot,
        vendorRoot,
        skipped: true,
      };
    }

    rimraf(stagingRoot);
    fs.mkdirSync(stagingRoot, { recursive: true });

    let copiedFiles = 0;
    for (const entry of COPY_ENTRIES) {
      const from = typeof entry === 'string' ? entry : entry.from;
      const to = typeof entry === 'string' ? entry : (entry.to ?? entry.from);
      const src = path.join(journalRoot, from);
      const dest = path.join(stagingRoot, to);

      if (!fs.existsSync(src)) {
        rimraf(stagingRoot);
        return { ok: false, error: `Sync source missing (fail-loud): ${from}`, log };
      }

      const stat = fs.statSync(src);
      if (stat.isDirectory()) {
        copyDir(src, dest);
        copiedFiles += listSyncedRelativeFiles(src).length;
      } else {
        copyFile(src, dest);
        copiedFiles += 1;
      }
      note(`copied: ${from} -> vendor.tmp/${to}`);

      if (
        typeof options.failAfterCopiedFiles === 'number' &&
        copiedFiles >= options.failAfterCopiedFiles
      ) {
        throw new Error('Simulated sync interrupt during copy');
      }
    }

    const rootVersion = JSON.parse(fs.readFileSync(path.join(journalRoot, 'package.json'), 'utf8'))
      .version;
    for (const pkgPath of [
      path.join(desktopRoot, 'package.json'),
      path.join(stagingRoot, 'package.json'),
      path.join(stagingRoot, 'package.journal.json'),
    ]) {
      if (!fs.existsSync(pkgPath)) continue;
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      if (pkg.version === rootVersion) continue;
      pkg.version = rootVersion;
      fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
      note(`synced version ${rootVersion} -> ${path.relative(desktopRoot, pkgPath)}`);
    }

    const viteConfigSrc = path.join(desktopRoot, 'vite.desktop.config.ts');
    if (fs.existsSync(viteConfigSrc)) {
      copyFile(viteConfigSrc, path.join(stagingRoot, 'vite.desktop.config.ts'));
      note('copied: desktop/vite.desktop.config.ts -> vendor.tmp/');
    }

    const syncedAt = new Date().toISOString();
    // Recompute after version bumps / vite copy.
    expectedHashes = buildJournalSyncFileHashes(journalRoot, desktopRoot);
    fs.writeFileSync(
      path.join(stagingRoot, '.sync-manifest.json'),
      `${JSON.stringify(
        {
          syncedAt,
          version: rootVersion,
          journalRoot,
          vendorRoot,
          entries: COPY_ENTRIES.map((entry) => (typeof entry === 'string' ? entry : entry.from)),
          files: expectedHashes,
        },
        null,
        2,
      )}\n`,
      'utf8',
    );

    const assertOk = assertVendorDesktopReady(stagingRoot);
    for (const line of assertOk.log) note(line);
    if (!assertOk.ok) {
      rimraf(stagingRoot);
      return { ok: false, error: assertOk.error, log };
    }

    const check = verifyVendorSource(stagingRoot, journalRoot, desktopRoot);
    for (const line of check.log) note(line);
    if (!check.ok) {
      rimraf(stagingRoot);
      return {
        ok: false,
        error: `Sync staging verify failed:\n - ${check.missing.join('\n - ')}`,
        log,
      };
    }

    if (options.failBeforeCommit) {
      throw new Error('Simulated sync interrupt before commit');
    }

    // Prefer atomic rename swap; on Windows EPERM (Desktop/antivirus lock) retry,
    // then fall back to in-place overlay so sync still completes.
    const commit = commitVendorStaging({
      vendorRoot,
      stagingRoot,
      backupRoot,
      note,
    });
    if (!commit.ok) {
      rimraf(stagingRoot);
      return { ok: false, error: commit.error, log };
    }

    note('Sync complete. Journal source was not modified.');
    note('Desktop paths via TJ_APP_DIR / TJ_TOKEN_FILE (no vendor code patch).');

    return { ok: true, log, syncedAt, journalRoot, vendorRoot, skipped: false };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    rimraf(stagingRoot);
    // If vendor was moved to .old and commit failed mid-way, restore.
    if (!fs.existsSync(vendorRoot) && fs.existsSync(backupRoot)) {
      try {
        fs.renameSync(backupRoot, vendorRoot);
        note('restored: vendor.old → vendor after sync error');
      } catch {
        /* keep error below */
      }
    }
    return { ok: false, error: message, log };
  }
}

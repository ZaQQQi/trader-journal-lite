import fs from 'node:fs';
import path from 'node:path';

export const JOURNAL_BRIDGE_PRELOAD = 'journal-bridge-preload.cjs';
export const HYPERSCAN_GUEST_PRELOAD = 'hyperscan-guest-preload.cjs';

export const DIST_ELECTRON_PRELOAD_FILES = [
  JOURNAL_BRIDGE_PRELOAD,
  HYPERSCAN_GUEST_PRELOAD,
] as const;

type FsStat = Pick<typeof fs, 'existsSync'>;

/**
 * Resolve dist-electron next to the running main bundle (app.asar/dist-electron in packaged).
 * Dev fallback: repo desktop/dist-electron when main runs via tsx from electron/.
 */
export function resolveDistElectronDir(
  opts: {
    mainDirname?: string;
    packagedAppPath?: string | null;
    devDistElectronDir?: string | null;
  } = {},
  fsApi: FsStat = fs,
): string {
  const mainDir = opts.mainDirname ?? (typeof __dirname === 'string' ? __dirname : '');
  if (mainDir) {
    const besideMain = path.join(mainDir, 'main.cjs');
    if (fsApi.existsSync(besideMain)) return mainDir;
    const sibling = path.join(mainDir, 'dist-electron');
    if (fsApi.existsSync(path.join(sibling, 'main.cjs'))) return sibling;
  }
  if (opts.packagedAppPath) {
    const inAsar = path.join(opts.packagedAppPath, 'dist-electron');
    if (fsApi.existsSync(path.join(inAsar, 'main.cjs'))) return inAsar;
  }
  if (opts.devDistElectronDir && fsApi.existsSync(path.join(opts.devDistElectronDir, 'main.cjs'))) {
    return opts.devDistElectronDir;
  }
  return mainDir || opts.devDistElectronDir || opts.packagedAppPath || '';
}

export function tryResolveDistElectronPreload(
  distElectronDir: string,
  fileName: string,
  fsApi: FsStat = fs,
): string | null {
  if (!distElectronDir) return null;
  const candidate = path.join(distElectronDir, fileName);
  return fsApi.existsSync(candidate) ? candidate : null;
}

/** @deprecated Use tryResolveDistElectronPreload with resolveDistElectronDir — throws if missing. */
export function resolveDistElectronPreload(desktopRoot: string, fileName: string): string {
  const bundled = path.join(desktopRoot, 'dist-electron', fileName);
  if (fs.existsSync(bundled)) return bundled;
  throw new Error(
    `Missing ${fileName} — run npm run desktop:bundle (or desktop:build) before starting Electron.`,
  );
}
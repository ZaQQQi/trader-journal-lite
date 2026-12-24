import fs from 'node:fs';
import path from 'node:path';

export const REPACK_DIST_ELECTRON_FILES = [
  'main.cjs',
  'journal-bridge-preload.cjs',
  'hyperscan-guest-preload.cjs',
];

/**
 * Copy dist-electron bundle (main + HyperScan preloads) into asar staging.
 * @returns {string[]} basenames copied
 */
export function stageDistElectronBundle(desktopRoot, stageDir, fsApi = fs) {
  const srcDir = path.join(desktopRoot, 'dist-electron');
  const destDir = path.join(stageDir, 'dist-electron');
  fsApi.mkdirSync(destDir, { recursive: true });
  const copied = [];
  for (const name of REPACK_DIST_ELECTRON_FILES) {
    const src = path.join(srcDir, name);
    if (!fsApi.existsSync(src)) {
      throw new Error(
        `[repack-app-asar] Missing dist-electron/${name} — run: npm run desktop:bundle`,
      );
    }
    fsApi.copyFileSync(src, path.join(destDir, name));
    copied.push(name);
  }
  return copied;
}
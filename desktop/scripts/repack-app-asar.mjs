/**
 * Repack app.asar for installed Trader Journal after `npm run desktop:bundle`.
 * Includes dist-electron/main.cjs + classic-level from desktop/node_modules (offline — no npm install).
 *
 * Usage: node scripts/repack-app-asar.mjs [path-to-resources-folder]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { stageDistElectronBundle } from './repackAppAsarLib.mjs';

function sleepSync(ms) {
  if (process.platform === 'win32') {
    execFileSync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', `Start-Sleep -Milliseconds ${ms}`],
      { stdio: 'ignore', windowsHide: true },
    );
  } else {
    execFileSync('sleep', [String(Math.ceil(ms / 1000))], { stdio: 'ignore' });
  }
}

const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mainCjs = path.join(desktopRoot, 'dist-electron', 'main.cjs');
const defaultResources = path.join(
  process.env.LOCALAPPDATA ?? '',
  'Programs',
  'Trader Journal',
  'resources',
);

const resourcesDir = process.argv[2] ? path.resolve(process.argv[2]) : defaultResources;
const outAsar = path.join(resourcesDir, 'app.asar');
const stage = path.join(desktopRoot, 'release', 'asar-staging');
const asarCli = path.join(desktopRoot, 'node_modules', '@electron', 'asar', 'bin', 'asar.js');
const packed = path.join(desktopRoot, 'release', 'app.asar');
const desktopNm = path.join(desktopRoot, 'node_modules');

if (!fs.existsSync(mainCjs)) {
  console.error('[repack-app-asar] Missing dist-electron/main.cjs — run: npm run desktop:bundle');
  process.exit(1);
}

if (!fs.existsSync(asarCli)) {
  console.error('[repack-app-asar] Missing @electron/asar — run: npm install --prefix desktop');
  process.exit(1);
}

function rimraf(target) {
  if (!fs.existsSync(target)) return;
  for (let i = 0; i < 5; i++) {
    try {
      fs.rmSync(target, { recursive: true, force: true, maxRetries: 3, retryDelay: 400 });
      return;
    } catch (e) {
      const code = e && typeof e === 'object' && 'code' in e ? e.code : '';
      if (code !== 'EPERM' && code !== 'EBUSY') throw e;
      if (i === 4) throw e;
    }
    sleepSync(600);
  }
}

/** Copy package + production deps from desktop/node_modules (no network). */
function copyModuleTree(pkgName, destNm, seen = new Set()) {
  if (seen.has(pkgName)) return;
  seen.add(pkgName);
  const src = path.join(desktopNm, ...pkgName.split('/'));
  if (!fs.existsSync(src)) {
    throw new Error(
      `[repack-app-asar] missing ${pkgName} in desktop/node_modules — run: npm install --prefix desktop`,
    );
  }
  const dest = path.join(destNm, ...pkgName.split('/'));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true });
  let pkg;
  try {
    pkg = JSON.parse(fs.readFileSync(path.join(src, 'package.json'), 'utf8'));
  } catch {
    return;
  }
  const deps = { ...(pkg.dependencies ?? {}) };
  for (const dep of Object.keys(deps)) {
    copyModuleTree(dep, destNm, seen);
  }
}

const desktopPkg = JSON.parse(
  fs.readFileSync(path.join(desktopRoot, 'package.json'), 'utf8'),
);
const appVersion = typeof desktopPkg.version === 'string' ? desktopPkg.version : '0.0.0';

rimraf(stage);
stageDistElectronBundle(desktopRoot, stage);
fs.writeFileSync(
  path.join(stage, 'package.json'),
  `${JSON.stringify(
    {
      name: 'trader-journal-desktop',
      version: appVersion,
      main: 'dist-electron/main.cjs',
      dependencies: {
        'classic-level': '^3.0.0',
      },
    },
    null,
    2,
  )}\n`,
  'utf8',
);

console.log('[repack-app-asar] copy classic-level from desktop/node_modules (offline)…');
const stageNm = path.join(stage, 'node_modules');
fs.mkdirSync(stageNm, { recursive: true });
copyModuleTree('classic-level', stageNm);

console.log('[repack-app-asar] packing asar (unpack native .node)…');
execFileSync(
  process.execPath,
  [asarCli, 'pack', stage, packed, '--unpack', '{**/*.node,**/node_modules/classic-level/**}'],
  { stdio: 'inherit' },
);

const unpackedSrc = `${packed}.unpacked`;
const unpackedDest = path.join(resourcesDir, 'app.asar.unpacked');
if (fs.existsSync(unpackedSrc)) {
  rimraf(unpackedDest);
  fs.cpSync(unpackedSrc, unpackedDest, { recursive: true });
  rimraf(unpackedSrc);
}

fs.mkdirSync(resourcesDir, { recursive: true });
fs.copyFileSync(packed, outAsar);
console.log(`[repack-app-asar] version ${appVersion} → ${outAsar}`);
if (fs.existsSync(unpackedDest)) {
  console.log(`[repack-app-asar] → ${unpackedDest}`);
}

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { verifyVendorDist } from './verify-desktop-build.mjs';

const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vendorIcon = path.join(desktopRoot, 'vendor', 'public', 'app-icon.png');
const buildDir = path.join(desktopRoot, 'build');
const releaseDir = path.join(desktopRoot, 'release');

function rmDirBestEffort(dirPath, label, { fatal = true } = {}) {
  if (!fs.existsSync(dirPath)) return true;
  console.log(`\n[desktop:pack] removing ${label}…`);
  try {
    fs.rmSync(dirPath, { recursive: true, force: true, maxRetries: 8, retryDelay: 500 });
    return true;
  } catch (err) {
    console.error(
      `[desktop:pack] could not remove ${dirPath}: ${err instanceof Error ? err.message : err}`,
    );
    if (!fatal) return false;
    console.error('Close Trader Journal / Explorer windows on desktop\\release, then retry.');
    process.exit(1);
  }
}

function sleepMs(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function cleanPackDirs({ fatal = true } = {}) {
  rmDirBestEffort(path.join(releaseDir, 'win-unpacked'), 'stale win-unpacked', { fatal });
  rmDirBestEffort(path.join(releaseDir, 'win-unpacked.tmp'), 'stale win-unpacked.tmp', { fatal });
}

function removeOldInstallers() {
  if (!fs.existsSync(releaseDir)) return;
  for (const name of fs.readdirSync(releaseDir)) {
    if (/^Trader Journal(?: Lite)? Setup .*\.exe(\.blockmap)?$/i.test(name)) {
      const full = path.join(releaseDir, name);
      console.log(`[desktop:pack] removing old installer: ${name}`);
      try {
        fs.unlinkSync(full);
      } catch (err) {
        console.warn(
          `[desktop:pack] could not remove ${name}: ${err instanceof Error ? err.message : err}`,
        );
      }
    }
  }
}

function run(label, command, args, { retries = 0 } = {}) {
  const maxAttempts = Math.max(1, retries + 1);
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    console.log(
      `\n[desktop:pack] ${label}${maxAttempts > 1 ? ` (attempt ${attempt}/${maxAttempts})` : ''}…`,
    );
    const result = spawnSync(command, args, {
      cwd: desktopRoot,
      stdio: 'inherit',
      shell: process.platform === 'win32',
      env: process.env,
    });
    if (result.status === 0) return;

    cleanPackDirs({ fatal: false });

    if (attempt >= maxAttempts) {
      console.error(`[desktop:pack] failed: ${label}`);
      process.exit(result.status ?? 1);
    }
    console.warn(
      `[desktop:pack] ${label} failed — retrying in 3s (often Windows Defender lock)…`,
    );
    sleepMs(3000);
  }
}

function assertVendorReady() {
  if (!fs.existsSync(vendorIcon)) {
    console.error('Missing vendor/public/app-icon.png — run: npm run sync');
    process.exit(1);
  }
  if (!fs.existsSync(path.join(desktopRoot, 'vendor', 'package.json'))) {
    console.error('Missing vendor/ — run: npm run sync && npm run vendor:install');
    process.exit(1);
  }
}

{
  console.log('\n[desktop:pack] check:versions…');
  const check = spawnSync('npm', ['run', 'check:versions'], {
    cwd: path.dirname(desktopRoot),
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: process.env,
  });
  if (check.status !== 0) process.exit(check.status ?? 1);
}
assertVendorReady();
removeOldInstallers();
run('sync journal → vendor (UI + server)', 'npm', ['run', 'sync']);
rmDirBestEffort(path.join(desktopRoot, 'vendor', 'dist'), 'stale vendor/dist');
cleanPackDirs();

fs.mkdirSync(buildDir, { recursive: true });
fs.copyFileSync(vendorIcon, path.join(buildDir, 'icon.png'));

run('assert vendor desktop env paths', 'npm', ['run', 'patch-vendor']);
run('build UI (vendor/dist)', 'npm', ['run', 'desktop:build']);

{
  const check = verifyVendorDist();
  for (const line of check.log) console.log(`[desktop:pack] ${line}`);
  if (!check.ok) {
    console.error(
      '[desktop:pack] vendor/dist is incomplete — sync/build did not pick up latest journal src:\n - ' +
        check.missing.join('\n - '),
    );
    process.exit(1);
  }
  console.log('[desktop:pack] vendor/dist verified (clocks, calendar, whale, close-behavior)');
}

run('bundle Electron main', 'node', ['scripts/build-electron-main.mjs']);
{
  const mainJs = fs.readFileSync(path.join(desktopRoot, 'dist-electron', 'main.cjs'), 'utf8');
  if (!mainJs.includes('economic-calendar') || !mainJs.includes('earnings-calendar')) {
    console.error(
      '[desktop:pack] dist-electron/main.cjs is missing calendar API routes — Electron would 404 /api/economic-calendar',
    );
    process.exit(1);
  }
  if (!mainJs.includes('close-behavior') && !mainJs.includes('minimizedToTray')) {
    console.error('[desktop:pack] dist-electron/main.cjs is missing close-to-tray behavior');
    process.exit(1);
  }
  if (mainJs.includes('import_meta.url') || mainJs.includes('import.meta.url')) {
    console.error(
      '[desktop:pack] dist-electron/main.cjs still references import.meta.url — packaged app will crash on launch',
    );
    process.exit(1);
  }
  if (!/\brequire\(["']classic-level["']\)/.test(mainJs)) {
    console.error(
      '[desktop:pack] dist-electron/main.cjs must require("classic-level") as an external native module',
    );
    process.exit(1);
  }
}
run('create Windows installer', 'npx', ['electron-builder', '--win', '--x64'], { retries: 2 });

const setups = fs
  .readdirSync(releaseDir)
  .filter((name) => /^Trader Journal(?: Lite)? Setup .*\.exe$/i.test(name))
  .map((name) => {
    const full = path.join(releaseDir, name);
    return { name, full, mtime: fs.statSync(full).mtimeMs };
  })
  .sort((a, b) => b.mtime - a.mtime);

if (setups.length === 0) {
  console.error('[desktop:pack] No Setup.exe produced in release/');
  process.exit(1);
}

const newest = setups[0];
fs.writeFileSync(
  path.join(releaseDir, 'LATEST-SETUP.txt'),
  `${newest.full}\n${newest.name}\nbuiltAt=${new Date().toISOString()}\n`,
  'utf8',
);

console.log(`\n[desktop:pack] Done.`);
console.log(`[desktop:pack] Installer: ${newest.full}`);
console.log(`[desktop:pack] Built at: ${new Date(newest.mtime).toLocaleString()}`);
console.log('[desktop:pack] Install THIS file, then open shortcut Trader Journal_PC (not Chrome).');

import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const electronBin = require('electron');

const liveAppDir = path.join(
  process.env.LOCALAPPDATA || process.env.APPDATA || os.homedir(),
  'TraderJournal',
);
/**
 * Never default desktop:dev onto the production TraderJournal app-data.
 * A separate folder avoids rewriting live `.secret-key` when safeStorage is unavailable.
 * Override with TJ_APP_DIR only if it does not resolve to the live Desktop root.
 */
const requested = process.env.TJ_APP_DIR?.trim();
const defaultDevAppDir = path.join(
  process.env.LOCALAPPDATA || process.env.APPDATA || os.homedir(),
  'TraderJournal-dev-obs-qr',
);
let appDir = requested || defaultDevAppDir;
if (path.resolve(appDir) === path.resolve(liveAppDir)) {
  console.error(
    `[desktop:dev] Refusing TJ_APP_DIR=${appDir} (live Desktop data). Using ${defaultDevAppDir}`,
  );
  appDir = defaultDevAppDir;
}
const tokenFile =
  process.env.TJ_TOKEN_FILE?.trim() &&
  path.resolve(path.dirname(process.env.TJ_TOKEN_FILE.trim())) !== path.resolve(liveAppDir)
    ? process.env.TJ_TOKEN_FILE.trim()
    : path.join(appDir, '.api-token');

const env = {
  ...process.env,
  DESKTOP_DEV_MODE: '1',
  TJ_APP_DIR: appDir,
  TJ_TOKEN_FILE: tokenFile,
  // Keep clear of packaged Lite API :5179 and dev UI on :5188.
  TJ_DESKTOP_API_PORT: process.env.TJ_DESKTOP_API_PORT?.trim() || '5185',
  DESKTOP_UI_PORT: process.env.DESKTOP_UI_PORT?.trim() || '5184',
  NODE_OPTIONS: [process.env.NODE_OPTIONS, '--import', 'tsx'].filter(Boolean).join(' '),
};
delete env.ELECTRON_RUN_AS_NODE;

/**
 * Vite UI is served from desktop/vendor, not repo src/. Sync so UI fixes
 * (e.g. Observation QR password button) actually reach desktop:dev.
 */
console.log('[desktop:dev] Syncing journal → desktop/vendor …');
const sync = require('node:child_process').spawnSync(
  process.platform === 'win32' ? 'npm.cmd' : 'npm',
  ['run', 'sync'],
  { cwd: desktopRoot, stdio: 'inherit', env: process.env, shell: process.platform === 'win32' },
);
if (sync.status !== 0) {
  console.error('[desktop:dev] sync failed — aborting (UI would be stale)');
  process.exit(sync.status ?? 1);
}

console.log(`[desktop:dev] TJ_APP_DIR=${appDir}`);
console.log(
  `[desktop:dev] ports API=:${env.TJ_DESKTOP_API_PORT} UI=:${env.DESKTOP_UI_PORT} (packaged Lite uses :5179)`,
);
console.log('[desktop:dev] Starting Electron (API in main + Vite UI + observationWorker)...');

const child = require('node:child_process').spawn(electronBin, ['.'], {
  cwd: desktopRoot,
  stdio: 'inherit',
  env,
  windowsHide: false,
});

child.on('error', (err) => {
  console.error(`[desktop:dev] ${err.message}`);
  process.exit(1);
});

child.on('exit', (code) => {
  process.exit(code ?? 0);
});

process.on('SIGINT', () => child.kill());
process.on('SIGTERM', () => child.kill());

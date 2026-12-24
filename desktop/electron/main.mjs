import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow } from 'electron';

const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vendorRoot = path.join(desktopRoot, 'vendor');
const phase0Html = path.join(desktopRoot, 'electron', 'phase0.html');
const appIcon = path.join(vendorRoot, 'public', 'app-icon.png');

/** Must run before vendor/server modules load (they resolve DATA_DIR / TOKEN_FILE at import). */
function applyDesktopProcessEnv() {
  if (!process.env.TJ_APP_DIR?.trim()) {
    const base = process.env.LOCALAPPDATA || process.env.APPDATA || os.homedir();
    process.env.TJ_APP_DIR = path.join(base, 'TraderJournalLite');
  }
  if (!process.env.TJ_TOKEN_FILE?.trim()) {
    process.env.TJ_TOKEN_FILE = path.join(process.env.TJ_APP_DIR.trim(), '.api-token');
  }
}

applyDesktopProcessEnv();

const desktopDevMode = process.env.DESKTOP_DEV_MODE === '1';
const desktopStandalone = process.env.DESKTOP_STANDALONE === '1';

function hasObservationBackupFlag(argv = process.argv) {
  return argv.some(
    (a) => a === '--observation-backup' || String(a).startsWith('--observation-backup='),
  );
}

async function bootPhase2() {
  const { register } = await import('tsx/esm/api');
  register();
  await import('./main.ts');
}

function resolveIcon() {
  if (fs.existsSync(appIcon)) return appIcon;
  return undefined;
}

function createPhase0Window() {
  const win = new BrowserWindow({
    width: 960,
    height: 640,
    minWidth: 640,
    minHeight: 480,
    title: 'Trader Journal Desktop',
    autoHideMenuBar: true,
    icon: resolveIcon(),
    backgroundColor: '#070b14',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  void win.loadFile(phase0Html);
}

// AV-safe scheduled-task mode: no phase0 splash — main.ts runs CLI and exits.
if (hasObservationBackupFlag() || desktopDevMode || desktopStandalone) {
  void bootPhase2();
} else {
  app.whenReady().then(() => {
    createPhase0Window();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createPhase0Window();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}

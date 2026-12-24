import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const electronBin = require('electron');

const appDir =
  process.env.TJ_APP_DIR?.trim() ||
  path.join(process.env.LOCALAPPDATA || process.env.APPDATA || os.homedir(), 'TraderJournal');
const tokenFile = process.env.TJ_TOKEN_FILE?.trim() || path.join(appDir, '.api-token');

const env = {
  ...process.env,
  DESKTOP_STANDALONE: '1',
  TJ_APP_DIR: appDir,
  TJ_TOKEN_FILE: tokenFile,
  NODE_OPTIONS: [process.env.NODE_OPTIONS, '--import', 'tsx'].filter(Boolean).join(' '),
};
delete env.ELECTRON_RUN_AS_NODE;

console.log('[desktop:prod] Electron + built UI (run desktop:build first)...');

const child = require('node:child_process').spawn(electronBin, ['.'], {
  cwd: desktopRoot,
  stdio: 'inherit',
  env,
  windowsHide: false,
});

child.on('exit', (code) => process.exit(code ?? 0));

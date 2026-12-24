import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Fixed origin for packaged/prod UI+API.
 * Browser localStorage is still origin-scoped; P1-1 also persists the encrypted
 * vault to `%LOCALAPPDATA%\\TraderJournal\\profiles\\profile-vault.json` so a
 * random port / cleared partition can restore profiles from disk.
 * Keep clear of Chrome journal :5173 and desktop:dev (API :5185 / Vite :5184).
 */
export const DESKTOP_FIXED_PORT = 5179;
export const DESKTOP_FIXED_HOST = '127.0.0.1';
/** desktop:dev API — must not collide with packaged Lite on :5179. */
export const DESKTOP_DEV_API_PORT = 5189;
/** desktop:dev Vite UI — must not collide with legacy :5174 or packaged :5179. */
export const DESKTOP_DEV_UI_PORT = 5188;

/**
 * Prod install stays on DESKTOP_FIXED_PORT (localStorage origin).
 * Staging/smoke may set TJ_DESKTOP_API_PORT to run beside packaged Lite on :5179.
 * desktop:dev defaults to DESKTOP_DEV_API_PORT when DESKTOP_DEV_MODE=1.
 */
export function resolveDesktopApiPort(
  env: NodeJS.ProcessEnv = process.env,
  fallback = DESKTOP_FIXED_PORT,
): number {
  const raw = env.TJ_DESKTOP_API_PORT?.trim();
  if (!raw) {
    if (env.DESKTOP_DEV_MODE === '1' && fallback === DESKTOP_FIXED_PORT) {
      return DESKTOP_DEV_API_PORT;
    }
    return fallback;
  }
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 65535) {
    throw new Error(`Invalid TJ_DESKTOP_API_PORT: ${raw}`);
  }
  return n;
}

/** Vite UI port for desktop:dev (Origin allowlist + proxy). Packaged UI uses API port. */
export function resolveDesktopUiPort(
  env: NodeJS.ProcessEnv = process.env,
  fallback = DESKTOP_DEV_UI_PORT,
): number {
  const raw = env.DESKTOP_UI_PORT?.trim() || env.TJ_DESKTOP_UI_PORT?.trim();
  if (!raw) return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 65535) {
    throw new Error(`Invalid DESKTOP_UI_PORT: ${raw}`);
  }
  return n;
}

export type RuntimePaths = {
  desktopRoot: string;
  vendorRoot: string;
  appIcon: string;
  viteConfig: string;
  distDir: string;
};

export function getRuntimePaths(electronRoot: string): RuntimePaths {
  if (app.isPackaged) {
    const vendorRoot = path.join(process.resourcesPath, 'vendor');
    return {
      desktopRoot: path.dirname(process.execPath),
      vendorRoot,
      appIcon: path.join(vendorRoot, 'public', 'app-icon.png'),
      viteConfig: '',
      distDir: path.join(vendorRoot, 'dist'),
    };
  }

  // Normal: electronRoot = <desktop>/electron → vendor at <desktop>/vendor
  let desktopRoot = path.resolve(electronRoot, '..');
  let vendorRoot = path.join(desktopRoot, 'vendor');

  // Fallback: electronRoot was process.cwd()=<desktop> (no __dirname in ESM)
  if (!fs.existsSync(path.join(vendorRoot, 'package.json'))) {
    const altVendor = path.join(electronRoot, 'vendor');
    if (fs.existsSync(path.join(altVendor, 'package.json'))) {
      desktopRoot = path.resolve(electronRoot);
      vendorRoot = altVendor;
    }
  }

  return {
    desktopRoot,
    vendorRoot,
    appIcon: path.join(vendorRoot, 'public', 'app-icon.png'),
    viteConfig: path.join(vendorRoot, 'vite.desktop.config.ts'),
    distDir: path.join(vendorRoot, 'dist'),
  };
}

export function isPackagedApp(): boolean {
  return app.isPackaged;
}

export function isDesktopDevMode(): boolean {
  return !app.isPackaged && process.env.DESKTOP_DEV_MODE === '1';
}

export function isDesktopProdRuntime(): boolean {
  return app.isPackaged || process.env.DESKTOP_STANDALONE === '1';
}

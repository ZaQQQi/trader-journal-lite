import type { BrowserWindow as BrowserWindowType } from 'electron';
import { BrowserWindow } from 'electron';
import { applyHyperScanGuards } from './hyperScanGuards.ts';
import { HYPERSCAN_ORIGIN, HYPERSCAN_PARTITION } from './hyperScanWebviewPolicy.ts';

export type HyperScanWindowDeps = {
  resolveGuestPreloadPath: () => string;
  resolveIcon: () => string | undefined;
  resolveHostForGuest: () => Electron.WebContents | null;
  registerGuest: (guest: Electron.WebContents, host: Electron.WebContents) => void;
  unregisterGuest: (guest: Electron.WebContents) => void;
  onDomReady?: (guest: Electron.WebContents) => void;
  onGuestPreloadMissing?: () => void;
};

let hyperScanStandaloneWindow: BrowserWindowType | null = null;

export function openHyperScanWindow(deps: HyperScanWindowDeps): BrowserWindowType | null {
  if (hyperScanStandaloneWindow && !hyperScanStandaloneWindow.isDestroyed()) {
    hyperScanStandaloneWindow.show();
    hyperScanStandaloneWindow.focus();
    return hyperScanStandaloneWindow;
  }

  const guestPreload = deps.resolveGuestPreloadPath();
  if (!guestPreload) {
    deps.onGuestPreloadMissing?.();
    return null;
  }
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    title: 'HyperScan',
    autoHideMenuBar: true,
    icon: deps.resolveIcon(),
    backgroundColor: '#070b14',
    webPreferences: {
      partition: HYPERSCAN_PARTITION,
      preload: guestPreload,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      nodeIntegrationInSubFrames: false,
    },
  });

  applyHyperScanGuards(win.webContents);
  const host = deps.resolveHostForGuest() ?? win.webContents;
  deps.registerGuest(win.webContents, host);

  win.webContents.on('dom-ready', () => {
    deps.onDomReady?.(win.webContents);
  });

  win.on('closed', () => {
    if (hyperScanStandaloneWindow === win) hyperScanStandaloneWindow = null;
    deps.unregisterGuest(win.webContents);
  });

  hyperScanStandaloneWindow = win;
  void win.loadURL(`${HYPERSCAN_ORIGIN}/`);
  return win;
}

export function getHyperScanStandaloneWindow(): BrowserWindowType | null {
  if (hyperScanStandaloneWindow?.isDestroyed()) return null;
  return hyperScanStandaloneWindow;
}

export function resetHyperScanStandaloneWindowForTests(): void {
  hyperScanStandaloneWindow = null;
}
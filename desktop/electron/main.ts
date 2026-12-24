import path from 'node:path';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import {
  app,
  BrowserWindow,
  Menu,
  Tray,
  dialog,
  ipcMain,
  nativeImage,
  safeStorage,
  screen,
  session,
  shell,
  powerMonitor,
  type BrowserWindow as BrowserWindowType,
  type Session,
  type WebContents,
  type WebPreferences,
} from 'electron';
import {
  createJournalHttpServer,
  type JournalHttpServer,
} from './server/createJournalHttpServer.ts';
import { configureElectronAppPaths } from './server/configureElectronPaths.ts';
import { appendCrashLog } from './server/desktopCrashLog.ts';
import { flushRendererPreferencesForQuit } from './server/quitCleanup.ts';
import {
  ensureDesktopStorageLayout,
  getLogsDir,
  getTraderJournalAppDir,
  logDesktopStoragePaths,
  seedAppDataFromLegacyVendor,
} from './server/desktopStorage.ts';
import {
  isAllowedInAppNavigation,
  isMultiChartsPopupUrl as isMultiChartsPopupUrlGuard,
  isSafeExternalHttpUrl,
} from './server/navigationGuard.ts';
import { startDevVite, waitForDevServer } from './server/startDevVite.ts';
import {
  centerSizeInWorkArea,
  DEFAULT_MIN_HEIGHT,
  DEFAULT_MIN_WIDTH,
  fitBoundsToWorkArea,
  type BoundsRect,
} from './fitWindowBounds.ts';
import {
  DESKTOP_DEV_API_PORT,
  DESKTOP_DEV_UI_PORT,
  DESKTOP_FIXED_HOST,
  DESKTOP_FIXED_PORT,
  getRuntimePaths,
  isDesktopDevMode,
  isDesktopProdRuntime,
  isPackagedApp,
  resolveDesktopApiPort,
  resolveDesktopUiPort,
} from './paths.ts';
import { createDesktopUpdater, type DesktopUpdaterController } from './desktopUpdates.ts';
import { backupDesktopInstallBeforeUpdate } from './desktopUpdateBackup.ts';
import { shouldReloadAppOnFocusExisting } from './focusExistingPolicy.ts';
import { installSystemCaTrust } from '../../server/systemCa.ts';
import { createTradesWidget } from './tradesWidget.ts';

installSystemCaTrust();
import { resolveSingleInstanceOutcome, shouldReadWindowState } from './singleInstancePolicy.ts';
import {
  clearUserQuitMarkerForOrdinaryStartup,
  writeUserQuitMarker,
} from './server/userQuitMarker.ts';
import {
  detectPreviousRunUnclean,
  logMainLifecycle,
  truncateLifecycleText,
  writeMainAlive,
  shouldWriteMainAlive,
} from './server/mainLifecycleLog.ts';
import { startMainHeartbeat, shouldStartMainHeartbeat } from './server/mainHeartbeat.ts';
import { startMainBlockedDetector } from './server/mainBlockedDetector.ts';
import { attachHyperScanEmbedDiagnostics, HYPERSCAN_EMBED_HOST } from './hyperScanEmbedDiagnostics.ts';
import { registerHyperScanAuthIpc } from './hyperScanAuthIpc.ts';
import { applyHyperScanGuards } from './hyperScanGuards.ts';
import { HYPERSCAN_CREDENTIALS_FILENAME } from './hyperScanCredentialStore.ts';
import {
  HYPERSCAN_GUEST_PRELOAD,
  JOURNAL_BRIDGE_PRELOAD,
  resolveDistElectronDir,
  tryResolveDistElectronPreload,
} from './hyperScanResourcePaths.ts';
import {
  HYPERSCAN_ORIGIN,
  HYPERSCAN_PARTITION,
  isHyperScanOrigin,
  sanitizeWebviewAttach,
} from './hyperScanWebviewPolicy.ts';

/** Lazy — classic-level native load can block packaged boot if pulled at import time. */
async function loadBrowserMigration() {
  return import('./migrate/applyBrowserSnapshot.ts');
}

configureElectronAppPaths(app);

/** Lite: observation scheduled backup mode removed. */
const observationBackupRequest = null;

let gotLock = app.requestSingleInstanceLock();
const ownsProcessLifecycle = gotLock;
const ordinaryMainLifecycle = shouldWriteMainAlive(observationBackupRequest, gotLock);

if (gotLock) {
  ensureDesktopStorageLayout();
  try {
    clearUserQuitMarkerForOrdinaryStartup(getTraderJournalAppDir(), true);
  } catch (error) {
    logMainLifecycle('user-quit-marker-clear-failed', {
      detail: truncateLifecycleText(error instanceof Error ? error.message : String(error)),
    });
  }
  if (shouldStartMainHeartbeat(ordinaryMainLifecycle, gotLock)) {
    detectPreviousRunUnclean();
    writeMainAlive();
  }
  logMainLifecycle('app-start', {
    ppid: process.ppid,
    packaged: app.isPackaged,
    mode: 'ordinary',
    argvFlags: process.argv
      .filter((arg) => arg.startsWith('--'))
      .map((arg) => arg.split('=')[0])
      .join(','),
  });
}

/**
 * ESM/tsx has no __dirname. Falling back to process.cwd() (desktop/) made
 * getRuntimePaths() look for vendor one level too high → "Vite not found".
 */
function resolveElectronRoot(): string {
  if (typeof __dirname === 'string' && __dirname.length > 0) return __dirname;
  const cwd = process.cwd();
  const asElectronChild = path.join(cwd, 'electron');
  if (fs.existsSync(path.join(cwd, 'vendor', 'package.json'))) return asElectronChild;
  return cwd;
}

const electronRoot = resolveElectronRoot();
const paths = getRuntimePaths(electronRoot);
const { vendorRoot, appIcon, viteConfig } = paths;

const isDev = isDesktopDevMode();
const isProdRuntime = isDesktopProdRuntime();
const UI_HOST = '127.0.0.1';
const UI_PORT = isDev ? resolveDesktopUiPort(process.env, DESKTOP_DEV_UI_PORT) : DESKTOP_FIXED_PORT;

let isQuitting = false;
let mainQuitSource: string | null = null;
let crashDialogOpen = false;
let lastCrashDialogAt = 0;
const CRASH_DIALOG_MIN_INTERVAL_MS = 30_000;

function openLogsFolder(): void {
  const logsDir = getLogsDir();
  fs.mkdirSync(logsDir, { recursive: true });
  void shell.openPath(logsDir);
}

function showCrashErrorDialog(kind: string, error: unknown): void {
  if (crashDialogOpen || isQuitting) return;
  const now = Date.now();
  // Always log before this is called; throttle only the visible dialog.
  if (now - lastCrashDialogAt < CRASH_DIALOG_MIN_INTERVAL_MS) return;
  lastCrashDialogAt = now;
  crashDialogOpen = true;
  const detail =
    error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  void dialog
    .showMessageBox({
      type: 'error',
      title: 'Trader Journal',
      message: 'Произошла ошибка',
      detail: `${kind}\n${detail}\n\nПодробности записаны в папку логов.`,
      buttons: ['OK', 'Открыть папку логов'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    })
    .then((result) => {
      if (result.response === 1) openLogsFolder();
    })
    .finally(() => {
      crashDialogOpen = false;
    });
}

function installProcessCrashHandlers(): void {
  process.on('uncaughtException', (err) => {
    logMainLifecycle('uncaughtException', { name: truncateLifecycleText(err?.name), detail: truncateLifecycleText(err instanceof Error ? err.message : String(err)) });
    try {
      appendCrashLog('uncaughtException', err);
    } catch {
      console.error('[desktop] uncaughtException (log failed)', err);
    }
    console.error('[desktop] uncaughtException', err);
    // Keep the window alive when possible — do not process.exit here.
    showCrashErrorDialog('uncaughtException', err);
  });

  process.on('unhandledRejection', (reason) => {
    logMainLifecycle('unhandledRejection', {
      name: truncateLifecycleText(reason instanceof Error ? reason.name : 'UnhandledRejection'),
      detail: truncateLifecycleText(reason instanceof Error ? reason.message : String(reason)),
    });
    try {
      appendCrashLog('unhandledRejection', reason);
    } catch {
      console.error('[desktop] unhandledRejection (log failed)', reason);
    }
    console.error('[desktop] unhandledRejection', reason);
    showCrashErrorDialog('unhandledRejection', reason);
  });
}

if (ownsProcessLifecycle) {
  installProcessCrashHandlers();
  process.on('exit', (code) => {
    logMainLifecycle('process-exit', { exitCode: code, source: mainQuitSource ?? 'unknown' });
    if (ordinaryMainLifecycle) writeMainAlive(mainQuitSource);
  });
  const mainAliveInterval = setInterval(() => {
    if (ordinaryMainLifecycle) writeMainAlive(mainQuitSource);
  }, 60_000);
  mainAliveInterval.unref?.();
}

let uiHasBeenShown = false;
let mainWindow: BrowserWindowType | null = null;
let chartsOnlyHidePending = false;
let mainWindowShouldStayHidden = false;
/** Главное окно скрыто по крестику «в трей» — не гасим процесс. */
let minimizedToTray = false;
let closePromptOpen = false;
let tray: Tray | null = null;
let viteProc: ChildProcess | null = null;
let apiServer: JournalHttpServer | null = null;
let stopMainHeartbeat: (() => void) | null = null;
let stopMainBlockedDetector: (() => void) | null = null;
let appLoadUrl: string | null = null;
let desktopUpdater: DesktopUpdaterController | null = null;
let tradesWidget: ReturnType<typeof createTradesWidget> | null = null;

type CloseBehaviorMode = 'ask' | 'tray' | 'quit';

function safeLifecycleWindowTitle(win: BrowserWindowType): string {
  try {
    return win.isDestroyed() ? '' : win.getTitle();
  } catch {
    return '';
  }
}

function closeBehaviorPath(): string {
  return path.join(path.dirname(app.getPath('userData')), 'close-behavior.json');
}

function readCloseBehavior(): CloseBehaviorMode {
  try {
    const raw = fs.readFileSync(closeBehaviorPath(), 'utf8');
    const parsed = JSON.parse(raw) as { mode?: string };
    if (parsed.mode === 'tray' || parsed.mode === 'quit' || parsed.mode === 'ask') {
      return parsed.mode;
    }
  } catch {
    /* default */
  }
  return 'ask';
}

function writeCloseBehavior(mode: CloseBehaviorMode): void {
  try {
    fs.writeFileSync(
      closeBehaviorPath(),
      JSON.stringify({ mode, updatedAt: new Date().toISOString() }, null, 2),
      'utf8',
    );
  } catch (err) {
    console.error('[desktop] failed to save close behavior:', err);
  }
}

function sharedWebPreferences(): WebPreferences {
  return {
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    partition: 'persist:trader-journal',
  };
}

let cachedDistElectronDir: string | null = null;

function getDistElectronDirForPreload(): string {
  if (cachedDistElectronDir) return cachedDistElectronDir;
  cachedDistElectronDir = resolveDistElectronDir({
    mainDirname: typeof __dirname === 'string' ? __dirname : undefined,
    packagedAppPath: app.isPackaged ? app.getAppPath() : null,
    devDistElectronDir: path.join(paths.desktopRoot, 'dist-electron'),
  });
  return cachedDistElectronDir;
}

function logHyperScanPreloadMissing(fileName: string): void {
  logMainLifecycle('hyperscan-preload-missing', {
    detail: truncateLifecycleText(fileName),
  });
}

function tryResolveJournalBridgePreloadPath(): string | null {
  return tryResolveDistElectronPreload(getDistElectronDirForPreload(), JOURNAL_BRIDGE_PRELOAD);
}

function tryResolveHyperScanGuestPreloadPath(): string | null {
  return tryResolveDistElectronPreload(getDistElectronDirForPreload(), HYPERSCAN_GUEST_PRELOAD);
}

function mainWindowWebPreferences(): WebPreferences {
  const bridgePreload = tryResolveJournalBridgePreloadPath();
  if (!bridgePreload) {
    logHyperScanPreloadMissing(JOURNAL_BRIDGE_PRELOAD);
    return sharedWebPreferences();
  }
  return {
    ...sharedWebPreferences(),
    webviewTag: true,
    preload: bridgePreload,
  };
}

let hyperScanAuth: ReturnType<typeof registerHyperScanAuthIpc> | null = null;

function ensureHyperScanAuthRegistered(): ReturnType<typeof registerHyperScanAuthIpc> {
  if (hyperScanAuth) return hyperScanAuth;
  const credentialsPath = path.join(app.getPath('userData'), HYPERSCAN_CREDENTIALS_FILENAME);
  hyperScanAuth = registerHyperScanAuthIpc({
    ipcMain,
    safeStorage,
    fs,
    credentialsPath,
    now: () => Date.now(),
    getMainWindow: () => (mainWindow && !mainWindow.isDestroyed() ? mainWindow : null),
    isRendererSenderAllowed: (sender) => {
      if (!mainWindow || mainWindow.isDestroyed()) return false;
      return sender === mainWindow.webContents;
    },
    isGuestSenderAllowed: (event) => {
      const frameUrl = event.senderFrame?.url ?? event.sender.getURL();
      if (!frameUrl || !isHyperScanOrigin(frameUrl)) return false;
      return hyperScanAuth?.hasGuest(event.sender) ?? false;
    },
    windowDeps: {
      resolveGuestPreloadPath: () => tryResolveHyperScanGuestPreloadPath() ?? '',
      onGuestPreloadMissing: () => logHyperScanPreloadMissing(HYPERSCAN_GUEST_PRELOAD),
      resolveIcon,
      resolveHostForGuest: () =>
        mainWindow && !mainWindow.isDestroyed() ? mainWindow.webContents : null,
      registerGuest: (guest, host) => hyperScanAuth!.registerGuest(guest, host),
      unregisterGuest: (guest) => hyperScanAuth!.unregisterGuest(guest),
      onDomReady: () => {
        void logHyperScanGuestCookies();
      },
    },
    logIgnored: (reason) => {
      logMainLifecycle('hyperscan-ipc-ignored', { detail: truncateLifecycleText(reason) });
    },
  });
  const hyperSession = session.fromPartition(HYPERSCAN_PARTITION);
  hyperScanAuth.attachHyperScanSession(hyperSession);
  attachHyperScanEmbedDiagnosticsToSession(hyperSession, logMainLifecycle);
  return hyperScanAuth;
}

function attachHyperScanEmbedDiagnosticsToSession(
  partSession: Session,
  log: typeof logMainLifecycle,
): void {
  const filter = {
    urls: [`https://${HYPERSCAN_EMBED_HOST}/*`, `https://www.${HYPERSCAN_EMBED_HOST}/*`],
  };
  partSession.webRequest.onCompleted(filter, (details) => {
    const url = `${new URL(details.url).protocol}//${new URL(details.url).hostname}${new URL(details.url).pathname}`;
    if (!url.includes(HYPERSCAN_EMBED_HOST)) return;
    log('hyperscan-embed-request-completed', {
      statusCode: details.statusCode,
      resourceType: details.resourceType,
      url: url.slice(0, 120),
    });
  });
  partSession.webRequest.onHeadersReceived(filter, (details, callback) => {
    callback({ cancel: false, responseHeaders: details.responseHeaders });
  });
}

async function logHyperScanGuestCookies(): Promise<void> {
  try {
    const hyperSession = session.fromPartition(HYPERSCAN_PARTITION);
    const cookies = await hyperSession.cookies.get({ url: HYPERSCAN_ORIGIN });
    const flags = cookies
      .map((c) => `${c.sameSite ?? '-'}/${c.secure}/${c.httpOnly}/${c.session}`)
      .join(';');
    logMainLifecycle('hyperscan-embed', {
      cookieCount: cookies.length,
      detail: truncateLifecycleText(flags),
    });
  } catch {
    /* ignore */
  }
}

function isMultiChartsPopupUrl(url: string): boolean {
  return isMultiChartsPopupUrlGuard(url);
}

function isChartsOnlyPopupUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.searchParams.has('multiChartsWindow') && parsed.searchParams.has('chartsOnly');
  } catch {
    return false;
  }
}

function isMainJournalReloadUrl(url: string): boolean {
  try {
    return !new URL(url).searchParams.has('multiChartsWindow');
  } catch {
    return false;
  }
}

function openExternalSafely(url: string): void {
  if (!isSafeExternalHttpUrl(url)) return;
  void shell.openExternal(url);
}

function navigationGuardOpts() {
  const allowedFileRoots = [
    paths.distDir,
    path.join(vendorRoot, 'dist'),
    path.join(vendorRoot, 'public'),
    process.resourcesPath ? path.join(process.resourcesPath, 'app.asar') : '',
    process.resourcesPath ? path.join(process.resourcesPath, 'app.asar.unpacked') : '',
    process.resourcesPath ? path.join(process.resourcesPath, 'vendor', 'dist') : '',
  ].filter(Boolean);
  return {
    isPackaged: app.isPackaged,
    apiPort: isDev ? resolveDesktopApiPort(process.env, DESKTOP_DEV_API_PORT) : DESKTOP_FIXED_PORT,
    uiPort: isDev ? UI_PORT : DESKTOP_FIXED_PORT,
    allowedFileRoots,
  };
}

/** Block in-window navigation to the open web; http(s) opens in the OS browser. */
function attachNavigationGuards(contents: WebContents): void {
  contents.on('will-navigate', (event, url) => {
    if (isAllowedInAppNavigation(url, navigationGuardOpts())) return;
    event.preventDefault();
    openExternalSafely(url);
  });

  contents.setWindowOpenHandler(({ url }) => {
    if (isMainJournalReloadUrl(url) && contents !== mainWindow?.webContents) {
      queueMicrotask(() => openMainJournal());
      return { action: 'deny' };
    }

    if (isMultiChartsPopupUrl(url) && isAllowedInAppNavigation(url, navigationGuardOpts())) {
      if (contents === mainWindow?.webContents && isChartsOnlyPopupUrl(url)) {
        queueMicrotask(() => hideMainWindowForChartsPopup(true));
      } else if (contents === mainWindow?.webContents) {
        queueMicrotask(() => hideMainWindowForChartsPopup(false));
      }
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 1600,
          height: 920,
          minWidth: 640,
          minHeight: 480,
          title: 'Trader Journal — Multi Charts',
          autoHideMenuBar: true,
          icon: resolveIcon(),
          backgroundColor: '#070b14',
          webPreferences: sharedWebPreferences(),
        },
      };
    }

    // External links (and anything else) never load inside the app window.
    openExternalSafely(url);
    return { action: 'deny' };
  });
}

/** @deprecated name kept for call sites — now installs will-navigate + windowOpenHandler. */
function attachIndependentPopupHandler(contents: WebContents): void {
  attachNavigationGuards(contents);
}

function showOrCreateMainWindow(): void {
  minimizedToTray = false;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
    mainWindow.focus();
    return;
  }
  if (!appLoadUrl) return;
  void loadAppUrl(appLoadUrl);
}

function focusExistingInstance(): void {
  mainWindowShouldStayHidden = false;
  chartsOnlyHidePending = false;
  minimizedToTray = false;
  if (isQuitting) {
    logMainLifecycle('quit-requested', { source: 'focus-existing-relaunch', detail: 'isQuitting' });
    if (ordinaryMainLifecycle) writeMainAlive('focus-existing-relaunch');
    app.relaunch();
    app.exit(0);
    return;
  }
  const alive = Boolean(mainWindow && !mainWindow.isDestroyed());
  if (!shouldReloadAppOnFocusExisting(alive) && mainWindow && !mainWindow.isDestroyed()) {
    // Existing window (minimized / hidden to tray): restore + focus only.
    // Never reload — loadAppUrl clears in-memory profile session and forces PIN.
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    return;
  }
  showOrCreateMainWindow();
}

function persistPartitionSession() {
  // Do not attach session.webRequest.onHeadersReceived that rewrites CSP (or other
  // security headers) on third-party responses. Journal CSP is set only on our
  // own local API responses; injecting it onto https://liquidate.fun would break
  // the embed's wss://liquidate.fun/ws + /api/* live feeds.
  return session.fromPartition('persist:trader-journal');
}

function resolveIcon(): string | undefined {
  try {
    return appIcon;
  } catch {
    return undefined;
  }
}

function pickTargetWindow(title: string): BrowserWindowType | null {
  const windows = BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed());
  if (title) {
    const match = windows.find((w) => w.getTitle() === title);
    if (match) return match;
  }
  if (mainWindow && !mainWindow.isDestroyed()) return mainWindow;
  return windows[0] ?? null;
}

function readSavedWindowBounds(): {
  width: number;
  height: number;
  x: number;
  y: number;
  maximized: boolean;
} | null {
  try {
    // userData is .../TraderJournal/profiles → sibling window-bounds.json
    const boundsPath = path.join(path.dirname(app.getPath('userData')), 'window-bounds.json');
    const raw = fs.readFileSync(boundsPath, 'utf8');
    const parsed = JSON.parse(raw) as {
      width?: number;
      height?: number;
      x?: number;
      y?: number;
      maximized?: boolean;
    };
    const width = Math.round(Number(parsed.width));
    const height = Math.round(Number(parsed.height));
    const x = Math.round(Number(parsed.x));
    const y = Math.round(Number(parsed.y));
    if (!Number.isFinite(width) || !Number.isFinite(height) || width < 900 || height < 600) {
      return null;
    }
    return {
      width,
      height,
      x: Number.isFinite(x) ? x : 40,
      y: Number.isFinite(y) ? y : 40,
      maximized: parsed.maximized === true,
    };
  } catch {
    return null;
  }
}

function writeSavedWindowBounds(win: BrowserWindowType): void {
  try {
    const boundsPath = path.join(path.dirname(app.getPath('userData')), 'window-bounds.json');
    const b = win.getBounds();
    const payload = {
      width: b.width,
      height: b.height,
      x: b.x,
      y: b.y,
      maximized: win.isMaximized(),
      updatedAt: new Date().toISOString(),
    };
    fs.writeFileSync(boundsPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  } catch {
    /* ignore */
  }
}

/** Resolve workArea for a candidate rect via getDisplayMatching (DPI / multi-monitor). */
function workAreaForBounds(bounds: BoundsRect) {
  return screen.getDisplayMatching(bounds).workArea;
}

function fitToCurrentDisplay(bounds: BoundsRect): BoundsRect {
  return fitBoundsToWorkArea(bounds, workAreaForBounds(bounds));
}

function resolveStartupBounds(saved: ReturnType<typeof readSavedWindowBounds>): {
  bounds: BoundsRect;
  maximized: boolean;
  minWidth: number;
  minHeight: number;
} {
  if (saved && !saved.maximized) {
    const candidate = {
      x: saved.x,
      y: saved.y,
      width: saved.width,
      height: saved.height,
    };
    const area = workAreaForBounds(candidate);
    const bounds = fitBoundsToWorkArea(candidate, area);
    return {
      bounds,
      maximized: false,
      minWidth: Math.min(DEFAULT_MIN_WIDTH, area.width),
      minHeight: Math.min(DEFAULT_MIN_HEIGHT, area.height),
    };
  }
  const cursor = screen.getCursorScreenPoint();
  const area = screen.getDisplayNearestPoint(cursor).workArea;
  const bounds = centerSizeInWorkArea(1440, 900, area);
  return {
    bounds,
    maximized: saved?.maximized === true,
    minWidth: Math.min(DEFAULT_MIN_WIDTH, area.width),
    minHeight: Math.min(DEFAULT_MIN_HEIGHT, area.height),
  };
}

function applySavedWindowBounds(win: BrowserWindowType): void {
  const saved = readSavedWindowBounds();
  if (!saved) {
    const { bounds, minWidth, minHeight } = resolveStartupBounds(null);
    win.setMinimumSize(minWidth, minHeight);
    win.setBounds(bounds);
    return;
  }
  if (saved.maximized) {
    win.maximize();
    return;
  }
  const { bounds, minWidth, minHeight } = resolveStartupBounds(saved);
  win.setMinimumSize(minWidth, minHeight);
  win.setBounds(bounds);
}

function handleWindowControl(
  action: 'minimize' | 'maximize' | 'restore' | 'capture',
  title: string,
): void {
  const win = pickTargetWindow(title);
  if (!win) return;
  if (action === 'minimize') {
    win.minimize();
    return;
  }
  if (action === 'maximize') {
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
    return;
  }
  if (action === 'restore') {
    applySavedWindowBounds(win);
    return;
  }
  if (action === 'capture') {
    writeSavedWindowBounds(win);
  }
}

function hideMainWindow(): void {
  mainWindowShouldStayHidden = true;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.hide();
  }
}

function minimizeMainToTray(win: BrowserWindowType): void {
  minimizedToTray = true;
  createAppTray();
  logMainLifecycle('window-close', {
    title: truncateLifecycleText(safeLifecycleWindowTitle(win)),
    isQuitting,
    minimizedToTray: true,
    closeBehavior: readCloseBehavior(),
    outcome: 'tray',
  });
  if (shouldReadWindowState(win.isDestroyed())) {
    if (!win.isMinimized()) writeSavedWindowBounds(win);
    win.hide();
  }
}

function showMainWindow(): void {
  chartsOnlyHidePending = false;
  mainWindowShouldStayHidden = false;
  minimizedToTray = false;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show();
    mainWindow.focus();
    uiHasBeenShown = true;
    return;
  }
  if (!appLoadUrl) return;
  void loadAppUrl(appLoadUrl);
}

function openMainJournal(): void {
  const existed = Boolean(mainWindow && !mainWindow.isDestroyed());
  showMainWindow();
  if (!existed || !mainWindow || mainWindow.isDestroyed()) return;
  void mainWindow.webContents.executeJavaScript(
    `window.dispatchEvent(new CustomEvent('journal:enter-app'))`,
    true,
  );
}

function armChartsOnlyHide(): void {
  chartsOnlyHidePending = true;
  mainWindowShouldStayHidden = true;
}

function disarmChartsOnlyHide(): void {
  chartsOnlyHidePending = false;
  mainWindowShouldStayHidden = false;
}

function isMainWindowChartsOnly(): boolean {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  try {
    return new URL(mainWindow.webContents.getURL()).searchParams.has('chartsOnly');
  } catch {
    return false;
  }
}

function hideMainWindowForChartsPopup(force = false): void {
  if (!force && !chartsOnlyHidePending && !isMainWindowChartsOnly()) return;
  chartsOnlyHidePending = false;
  mainWindowShouldStayHidden = true;
  hideMainWindow();
}

function attachMainWindowVisibilityGuard(win: BrowserWindowType): void {
  win.on('show', () => {
    if (!mainWindowShouldStayHidden) return;
    queueMicrotask(() => {
      if (mainWindow && !mainWindow.isDestroyed() && mainWindowShouldStayHidden) {
        mainWindow.hide();
      }
    });
  });
}

async function flushRendererPreferencesBeforeQuit(): Promise<void> {
  try {
    await flushRendererPreferencesForQuit(mainWindow);
  } catch (error) {
    logMainLifecycle('quit-renderer-flush-failed', {
      detail: truncateLifecycleText(error instanceof Error ? error.message : String(error)),
    });
  }
}

function requestAppQuit(source = 'unknown'): void {
  if (isQuitting) return;
  isQuitting = true;
  mainQuitSource = source;
  logMainLifecycle('quit-requested', { source, detail: 'requestAppQuit' });
  stopMainHeartbeat?.();
  stopMainHeartbeat = null;
  stopMainBlockedDetector?.();
  stopMainBlockedDetector = null;
  if (ordinaryMainLifecycle) writeMainAlive(source);
  if (source === 'tray-exit' || source === 'close-dialog-quit' || source === 'close-behavior-quit') {
    try {
      writeUserQuitMarker(getTraderJournalAppDir(), source, app.getVersion());
    } catch (error) {
      logMainLifecycle('user-quit-marker-write-failed', {
        source,
        detail: truncateLifecycleText(error instanceof Error ? error.message : String(error)),
      });
    }
  }
  const watchdog = setTimeout(() => {
    logMainLifecycle('quit-requested', { source: 'quit-timeout-force-exit', detail: '6-second watchdog' });
    if (ordinaryMainLifecycle) writeMainAlive('quit-timeout-force-exit');
    app.exit(0);
  }, 6000);
  void (async () => {
    try {
      // 1) preferences.json (await fetch) while :API still up
      await flushRendererPreferencesBeforeQuit();
      // 2) Chromium localStorage LevelDB
      await Promise.race([
        persistPartitionSession().flushStorageData(),
        new Promise<void>((resolve) => setTimeout(resolve, 1500)),
      ]);
    } catch {
      /* ignore */
    }
    destroyAppTray();
    clearTimeout(watchdog);
    app.quit();
  })();
}

function handleShutdown(source = 'unknown', remoteAddress = 'unknown'): void {
  logMainLifecycle('api-shutdown', { shutdownSource: source, remoteAddress });
  requestAppQuit('api-shutdown');
}

function restartDesktopDev(): void {
  isQuitting = true;
  const devScript = path.join(paths.desktopRoot, 'scripts', 'desktop-dev.mjs');
  if (fs.existsSync(devScript)) {
    const child = spawn(process.platform === 'win32' ? 'cmd.exe' : 'sh', process.platform === 'win32' ? ['/d', '/s', '/c', 'node', devScript] : ['-c', `node "${devScript}"`], {
      cwd: paths.desktopRoot,
      detached: true,
      stdio: 'ignore',
      env: { ...process.env, DESKTOP_DEV_MODE: '1' },
    });
    child.unref();
  }
  logMainLifecycle('quit-requested', { source: 'dev-restart', detail: 'restartDesktopDev' });
  if (ordinaryMainLifecycle) writeMainAlive('dev-restart');
  app.quit();
}

function createMainWindow(): BrowserWindowType {
  const saved = readSavedWindowBounds();
  const startup = resolveStartupBounds(saved);
  const win = new BrowserWindow({
    width: startup.bounds.width,
    height: startup.bounds.height,
    x: startup.bounds.x,
    y: startup.bounds.y,
    minWidth: startup.minWidth,
    minHeight: startup.minHeight,
    title: 'Trader Journal Desktop',
    autoHideMenuBar: true,
    icon: resolveIcon(),
    backgroundColor: '#070b14',
    show: false,
    webPreferences: mainWindowWebPreferences(),
  });
  win.webContents.on('did-start-navigation', (_event, _url, isInPlace, isMainFrame) => {
    if (isMainFrame && !isInPlace) tradesWidget?.lock();
  });
  win.webContents.on('render-process-gone', () => tradesWidget?.lock());
  // Re-fit after construction (OS / DPI may nudge) and when display metrics change.
  const refitToWorkArea = () => {
    if (win.isDestroyed() || win.isMaximized() || win.isMinimized()) return;
    const current = win.getBounds();
    const fitted = fitToCurrentDisplay(current);
    const area = workAreaForBounds(fitted);
    win.setMinimumSize(
      Math.min(DEFAULT_MIN_WIDTH, area.width),
      Math.min(DEFAULT_MIN_HEIGHT, area.height),
    );
    if (
      fitted.x !== current.x ||
      fitted.y !== current.y ||
      fitted.width !== current.width ||
      fitted.height !== current.height
    ) {
      win.setBounds(fitted);
    }
  };
  refitToWorkArea();

  ensureHyperScanAuthRegistered();
  attachIndependentPopupHandler(win.webContents);
  attachMainWindowVisibilityGuard(win);
  attachHyperScanEmbedDiagnostics(win, logMainLifecycle);

  let loadFails = 0;
  const reveal = () => {
    if (win.isDestroyed()) return;
    refitToWorkArea();
    if (startup.maximized) win.maximize();
    win.show();
    uiHasBeenShown = true;
  };
  win.once('ready-to-show', reveal);
  win.webContents.once('did-finish-load', reveal);
  const onDisplayMetricsChanged = () => refitToWorkArea();
  screen.on('display-metrics-changed', onDisplayMetricsChanged);

  win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, _url, isMainFrame) => {
    if (!isMainFrame || isQuitting) return;
    if (errorCode === -3) return;
    loadFails += 1;
    console.error(`[desktop] UI failed to load (${errorCode}): ${errorDescription}`);
    if (loadFails > 5) {
      dialog.showErrorBox(
        'Trader Journal',
        'Не удалось открыть интерфейс. Закройте все окна Trader Journal в диспетчере задач и запустите снова.',
      );
      return;
    }
    const retryUrl = appLoadUrl;
    if (!retryUrl) return;
    setTimeout(() => {
      if (isQuitting || !shouldReadWindowState(win.isDestroyed())) return;
      void win.loadURL(retryUrl);
    }, 400);
  });
  win.webContents.on('render-process-gone', (_event, details) => {
    if (isQuitting || !appLoadUrl) return;
    console.error('[desktop] renderer gone:', details.reason);
    setTimeout(() => {
      if (isQuitting || win.isDestroyed() || !appLoadUrl) return;
      void loadAppUrl(appLoadUrl);
    }, 300);
  });

  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  const scheduleSave = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (shouldReadWindowState(win.isDestroyed())) writeSavedWindowBounds(win);
    }, 400);
  };
  win.on('resize', scheduleSave);
  win.on('move', scheduleSave);
  win.on('close', (event) => {
    if (isQuitting) {
      logMainLifecycle('window-close', {
        title: truncateLifecycleText(safeLifecycleWindowTitle(win)),
        isQuitting,
        minimizedToTray,
        closeBehavior: readCloseBehavior(),
      });
      if (shouldReadWindowState(win.isDestroyed()) && !win.isMinimized()) writeSavedWindowBounds(win);
      return;
    }
    logMainLifecycle('window-close-requested', {
      title: truncateLifecycleText(safeLifecycleWindowTitle(win)),
      isQuitting,
      minimizedToTray,
      closeBehavior: readCloseBehavior(),
    });
    event.preventDefault();
    if (tradesWidget?.isOpen()) {
      minimizeMainToTray(win);
      return;
    }
    void handleMainWindowCloseRequest(win);
  });
  win.on('closed', () => {
    tradesWidget?.lock();
    logMainLifecycle('window-closed', {
      title: truncateLifecycleText(safeLifecycleWindowTitle(win)),
      isQuitting,
    });
    screen.removeListener('display-metrics-changed', onDisplayMetricsChanged);
    if (mainWindow === win) mainWindow = null;
  });
  win.on('session-end', (_event, reason) => {
    mainQuitSource = 'os-session-end';
    logMainLifecycle('quit-requested', { source: 'os-session-end', detail: truncateLifecycleText(reason) });
    if (ordinaryMainLifecycle) writeMainAlive('os-session-end');
  });

  mainWindow = win;
  return win;
}

async function loadAppUrl(url: string): Promise<void> {
  const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : createMainWindow();
  try {
    // Apply Chrome LS on a blank same-origin page first. Loading the SPA before
    // apply lets React saveMyWallets overwrite the migrated list with the old one.
    const migrate = await loadBrowserMigration();
    if (migrate.hasPendingBrowserMigration()) {
      const migrateUrl = new URL(url);
      migrateUrl.pathname = '/__tj_migrate';
      migrateUrl.search = '';
      migrateUrl.hash = '';
      await win.loadURL(migrateUrl.toString());
      const applied = await migrate.applyPendingBrowserMigration(win);
      if (applied) {
        try {
          await win.webContents.session.flushStorageData();
        } catch {
          /* ignore */
        }
      }
    }
  } catch (err) {
    console.error('[desktop] browser migration apply failed:', err);
  }
  await win.loadURL(url);
}

function destroyAppTray(): void {
  if (!tray) return;
  try {
    tray.destroy();
  } catch {
    /* ignore */
  }
  tray = null;
}

/** После закрытия графиков может остаться только скрытое main — не держим трей «навсегда». */
function quitIfNoVisibleWindows(): void {
  if (isQuitting || !uiHasBeenShown || minimizedToTray) return;
  const windows = BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed());
  if (windows.length === 0) {
    requestAppQuit('no-visible-windows');
    return;
  }
  if (windows.some((w) => w.isVisible() || w.isMinimized())) return;
  requestAppQuit('no-visible-windows');
}

export async function handleMainWindowCloseRequest(win: BrowserWindowType): Promise<void> {
  try {
    if (isQuitting || win.isDestroyed()) return;
    if (closePromptOpen) return;

    const mode = readCloseBehavior();
    if (mode === 'tray') {
      minimizeMainToTray(win);
      return;
    }
    if (mode === 'quit') {
      logMainLifecycle('window-close', {
        title: truncateLifecycleText(safeLifecycleWindowTitle(win)),
        isQuitting,
        minimizedToTray: false,
        closeBehavior: mode,
        outcome: 'quit',
      });
      requestAppQuit('close-behavior-quit');
      return;
    }

    closePromptOpen = true;
    try {
      const result = await dialog.showMessageBox(win, {
        type: 'question',
        buttons: ['Свернуть в трей', 'Закрыть', 'Отмена'],
        defaultId: 0,
        cancelId: 2,
        noLink: true,
        title: 'Trader Journal',
        message: 'Закрыть приложение?',
        detail:
          'Свернуть в системный трей — журнал продолжит работать в фоне.\nЗакрыть — полностью выйти из приложения.',
        checkboxLabel: 'Запомнить выбор',
        checkboxChecked: false,
      });

      if (result.response === 2 || !shouldReadWindowState(win.isDestroyed())) return;

      if (result.checkboxChecked) {
        writeCloseBehavior(result.response === 0 ? 'tray' : 'quit');
      }

      if (result.response === 0) {
        minimizeMainToTray(win);
        return;
      }
      logMainLifecycle('window-close', {
        title: truncateLifecycleText(safeLifecycleWindowTitle(win)),
        isQuitting,
        minimizedToTray: false,
        closeBehavior: mode,
        outcome: 'quit',
      });
      requestAppQuit('close-dialog-quit');
    } finally {
      closePromptOpen = false;
    }
  } catch (err) {
    logMainLifecycle('window-close-error', {
      title: truncateLifecycleText(safeLifecycleWindowTitle(win)),
      detail: truncateLifecycleText(err instanceof Error ? err.message : String(err)),
    });
    try {
      const fallback = await dialog.showMessageBox(win, {
        type: 'question',
        buttons: ['Свернуть в трей', 'Выйти'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
        title: 'Trader Journal',
        message: 'Закрыть приложение?',
      });
      if (fallback.response === 1) {
        requestAppQuit('close-error-dialog-quit');
      } else {
        minimizeMainToTray(win);
      }
    } catch {
      try {
        minimizeMainToTray(win);
      } catch {
        if (shouldReadWindowState(win.isDestroyed())) win.hide();
      }
    }
  }
}

function createAppTray(): void {
  if (tray) return;
  const icon = nativeImage.createFromPath(appIcon);
  if (icon.isEmpty()) return;

  tray = new Tray(icon.resize({ width: 16, height: 16 }));
  tray.setToolTip('Trader Journal Lite');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: 'Открыть',
        click: () => {
          focusExistingInstance();
        },
      },
      { type: 'separator' },
      {
        label: 'Выход',
        click: () => requestAppQuit('tray-exit'),
      },
    ]),
  );
  tray.on('double-click', () => {
    focusExistingInstance();
  });
}

async function bootDesktopApp(): Promise<void> {
  ensureDesktopStorageLayout();
  seedAppDataFromLegacyVendor(vendorRoot);
  logDesktopStoragePaths();
  ensureHyperScanAuthRegistered();
  tradesWidget = createTradesWidget({
    settingsPath: path.join(getTraderJournalAppDir(), 'trades-widget.json'),
    getMainWindow: () => mainWindow,
    getUrl: () => appLoadUrl,
    preload: tryResolveJournalBridgePreloadPath,
    focusJournal: focusExistingInstance,
  });

  // Packaged Desktop only — WEB / desktop:dev / unpackaged smoke keep updater off.
  const updaterAllowed = false;
  try {
    const { autoUpdater } = await import('electron-updater');
    const settingsPath = path.join(
      path.dirname(app.getPath('userData')),
      'desktop-updates.json',
    );
    desktopUpdater = createDesktopUpdater({
      autoUpdater: autoUpdater as never,
      currentVersion: app.getVersion(),
      updaterAllowed,
      settingsPath,
      backupBeforeInstall: () => backupDesktopInstallBeforeUpdate(),
      log: (message, err) => {
        if (err !== undefined) console.warn('[desktop-updates]', message, err);
        else console.log('[desktop-updates]', message);
      },
    });
    if (updaterAllowed) desktopUpdater.start();
  } catch (err) {
    console.warn('[desktop-updates] init skipped:', err instanceof Error ? err.message : err);
    desktopUpdater = null;
  }

  const hooks = {
    onWindowControl: handleWindowControl,
    onShutdown: handleShutdown,
    onHideMain: hideMainWindow,
    onShowMain: showMainWindow,
    onOpenJournal: openMainJournal,
    onArmChartsOnlyHide: armChartsOnlyHide,
    onDisarmChartsOnlyHide: disarmChartsOnlyHide,
    onGetCloseBehavior: () => readCloseBehavior(),
    onSetCloseBehavior: (mode: CloseBehaviorMode) => writeCloseBehavior(mode),
    onGetDesktopUpdateState: () =>
      desktopUpdater?.getState() ?? {
        status: 'disabled' as const,
        currentVersion: app.getVersion(),
        checkEnabled: true,
        updaterActive: false,
      },
    onSetDesktopUpdateCheckEnabled: (enabled: boolean) => {
      desktopUpdater?.setCheckEnabled(enabled);
      return (
        desktopUpdater?.getState() ?? {
          status: 'disabled' as const,
          currentVersion: app.getVersion(),
          checkEnabled: enabled,
          updaterActive: false,
        }
      );
    },
    onDesktopUpdateCheck: async () =>
      desktopUpdater?.checkNow() ?? {
        status: 'disabled' as const,
        currentVersion: app.getVersion(),
        checkEnabled: true,
        updaterActive: false,
      },
    onDesktopUpdateDownload: async () =>
      desktopUpdater?.download() ?? {
        status: 'disabled' as const,
        currentVersion: app.getVersion(),
        checkEnabled: true,
        updaterActive: false,
      },
    onDesktopUpdateInstall: async () =>
      desktopUpdater?.install() ?? {
        status: 'disabled' as const,
        currentVersion: app.getVersion(),
        checkEnabled: true,
        updaterActive: false,
      },
  };

  const distDir = isDev ? null : paths.distDir;

  if (!isDev && isProdRuntime && !fs.existsSync(paths.distDir)) {
    throw new Error(`UI build not found: ${paths.distDir}. Run npm run desktop:build`);
  }

  // Bind API before Chrome LevelDB migration — migrate can block for a long time
  // when the Chrome profile is locked, and deploy health checks the packaged API port.
  // desktop:dev → separate API/UI ports (default 5189 / 5188).
  // Staging/smoke: TJ_DESKTOP_API_PORT runs a second instance beside packaged :5179.
  const preferredPort = isDev
    ? resolveDesktopApiPort(process.env, DESKTOP_DEV_API_PORT)
    : resolveDesktopApiPort();
  apiServer = await createJournalHttpServer({
    hooks,
    desktopSyncHooks: isDev ? { onRestartDev: restartDesktopDev } : undefined,
    distDir,
    host: DESKTOP_FIXED_HOST,
    // Dev: Vite proxies /api → DESKTOP_DEV_API_PORT (default 5185).
    // Prod install: stay on DESKTOP_FIXED_PORT so localStorage/PIN origin is stable.
    port: preferredPort,
    allowEphemeralPort: false,
  });
  console.log(`[desktop] API → http://${DESKTOP_FIXED_HOST}:${apiServer.port}`);
  try {
    const progressPath = path.join(getLogsDir(), 'boot-progress.txt');
    fs.mkdirSync(getLogsDir(), { recursive: true });
    fs.appendFileSync(
      progressPath,
      `${new Date().toISOString()} api-bound :${apiServer.port} preferred=${preferredPort}\n`,
      'utf8',
    );
  } catch {
    /* ignore */
  }
  logMainLifecycle('api-bound', { port: apiServer.port, preferredPort });
  if (shouldStartMainHeartbeat(ordinaryMainLifecycle, gotLock)) {
    try {
      stopMainHeartbeat = startMainHeartbeat();
      stopMainBlockedDetector = startMainBlockedDetector();
    } catch {
      /* hang diagnostics must never affect startup */
    }

  }

  if (isDev) {
    viteProc = startDevVite({
      vendorRoot,
      configPath: viteConfig,
      apiPort: apiServer.port,
      bootstrap: apiServer.bootstrap,
      host: UI_HOST,
      port: UI_PORT,
    });

    viteProc.on('exit', (code) => {
      if (!isQuitting) {
        console.log(`[desktop] Vite exited (${code ?? 0})`);
        logMainLifecycle('quit-requested', { source: 'dev-vite-exit', detail: truncateLifecycleText(code) });
        if (ordinaryMainLifecycle) writeMainAlive('dev-vite-exit');
        app.quit();
      }
    });

    await waitForDevServer(UI_HOST, UI_PORT);
    appLoadUrl = `http://${UI_HOST}:${UI_PORT}/?launcher=1`;
    await loadAppUrl(appLoadUrl);
  } else {
    if (apiServer.port !== preferredPort) {
      console.warn(
        `[desktop] WARNING: bound to :${apiServer.port} instead of preferred :${preferredPort}.`,
      );
    } else if (preferredPort !== DESKTOP_FIXED_PORT) {
      console.warn(
        `[desktop] staging port :${preferredPort} (TJ_DESKTOP_API_PORT); install default remains :${DESKTOP_FIXED_PORT}.`,
      );
    }
    appLoadUrl = `http://${DESKTOP_FIXED_HOST}:${apiServer.port}/?launcher=1`;
    await loadAppUrl(appLoadUrl);
  }

  createAppTray();
  tradesWidget.openOnStartup();

  // Chrome LevelDB migrate only after local health succeeds and the window is up.
  // Never block packaged API / first paint; never rewrite Partitions on a half-booted deploy.
  void deferChromeMigrationUntilHealthy(apiServer.port);
}

async function deferChromeMigrationUntilHealthy(port: number): Promise<void> {
  if (process.env.TJ_SKIP_CHROME_MIGRATE === '1') {
    console.log('[desktop] skip Chrome migration — TJ_SKIP_CHROME_MIGRATE=1');
    return;
  }
  const url = `http://${DESKTOP_FIXED_HOST}:${port}/api/launcher-heartbeat`;
  let healthy = false;
  for (let i = 0; i < 20; i += 1) {
    try {
      const res = await fetch(url, { method: 'GET', headers: { Accept: 'application/json' } });
      if (res.ok) {
        healthy = true;
        break;
      }
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!healthy) {
    console.warn('[desktop] skip Chrome migration — local health check failed');
    return;
  }
  try {
    const migrate = await loadBrowserMigration();
    await migrate.preparePendingChromeSnapshot();
    await migrate.applyPendingBrowserMigrationToDisk();
  } catch (err) {
    console.warn(
      '[desktop] Chrome migration after health failed:',
      err instanceof Error ? err.message : err,
    );
  }
}

app.on('before-quit', () => {
  isQuitting = true;
  logMainLifecycle('before-quit', {});
  tradesWidget?.persistSettings();
  try {
    desktopUpdater?.stop();
  } catch {
    /* ignore */
  }
  for (const win of BrowserWindow.getAllWindows()) {
    try {
      win.webContents.session.flushStorageData();
    } catch {
      /* ignore */
    }
  }
  if (viteProc && !viteProc.killed) viteProc.kill();
  apiServer?.server.close();
  destroyAppTray();
});

app.on('will-quit', () => {
  stopMainHeartbeat?.();
  stopMainHeartbeat = null;
  stopMainBlockedDetector?.();
  stopMainBlockedDetector = null;
  logMainLifecycle('will-quit', {});
});

app.on('quit', (_event, exitCode) => {
  logMainLifecycle('quit', { exitCode, source: mainQuitSource ?? 'unknown' });
  if (ordinaryMainLifecycle) writeMainAlive(mainQuitSource);
});

app.on('child-process-gone', (_event, details) => {
  logMainLifecycle('child-process-gone', {
    type: truncateLifecycleText(details.type),
    reason: truncateLifecycleText(details.reason),
    exitCode: details.exitCode,
    name: truncateLifecycleText(details.name),
    serviceName: truncateLifecycleText(details.serviceName),
  });
});

app.whenReady().then(() => {
  const instanceOutcome = resolveSingleInstanceOutcome(gotLock);
  if (instanceOutcome.action === 'exit') {
    logMainLifecycle(instanceOutcome.event, { exitCode: instanceOutcome.exitCode });
    app.exit(instanceOutcome.exitCode);
    return;
  }
  logMainLifecycle('ready', { ordinary: true });

  app.on('second-instance', () => {
    focusExistingInstance();
  });
  app.on('web-contents-created', (_event, contents) => {
    attachIndependentPopupHandler(contents);
    contents.on('render-process-gone', (_event, details) => {
      logMainLifecycle('render-process-gone', {
        reason: truncateLifecycleText(details.reason),
        exitCode: details.exitCode,
      });
    });

    contents.on('will-attach-webview', (event, webPreferences, params) => {
      if (!mainWindow || contents !== mainWindow.webContents) return;
      const guestPreloadPath = tryResolveHyperScanGuestPreloadPath();
      if (!guestPreloadPath) {
        logHyperScanPreloadMissing(HYPERSCAN_GUEST_PRELOAD);
        event.preventDefault();
        return;
      }
      const { allow } = sanitizeWebviewAttach(webPreferences, params, guestPreloadPath);
      if (!allow) event.preventDefault();
    });

    contents.on('did-attach-webview', (_event, guest) => {
      if (!mainWindow || contents !== mainWindow.webContents) return;
      const auth = ensureHyperScanAuthRegistered();
      auth.registerGuest(guest, mainWindow.webContents);
      applyHyperScanGuards(guest);
      guest.on('dom-ready', () => {
        void logHyperScanGuestCookies();
      });
      guest.on('focus', () => {
        auth.markGuestActive(guest);
      });
      guest.on('destroyed', () => {
        auth.unregisterGuest(guest);
      });
    });
  });

  app.on('browser-window-created', (_event, win) => {
    win.on('closed', () => {
      if (tradesWidget?.isWidget(win)) return;
      queueMicrotask(() => quitIfNoVisibleWindows());
    });
  });

  void bootDesktopApp().catch((err) => {
    console.error('[desktop] boot failed:', err);
    const message = err instanceof Error ? err.message : String(err);
    try {
      appendCrashLog('bootDesktopApp', err);
    } catch {
      /* ignore */
    }
    try {
      const failPath = path.join(getLogsDir(), 'boot-fail.txt');
      fs.mkdirSync(getLogsDir(), { recursive: true });
      fs.writeFileSync(
        failPath,
        `${new Date().toISOString()}\n${message}\n${err instanceof Error && err.stack ? err.stack : ''}\n`,
        'utf8',
      );
    } catch {
      /* ignore */
    }
    dialog
      .showErrorBox(
        'Trader Journal',
        message.includes('EADDRINUSE')
          ? isDev
            ? `Порт desktop:dev занят (API :${DESKTOP_DEV_API_PORT} / UI :${DESKTOP_DEV_UI_PORT}) — закройте другой desktop:dev.`
            : `Порт ${DESKTOP_FIXED_PORT} занят — закройте другую копию Trader Journal Lite и откройте снова. Не запускайте вторую копию, иначе профиль будет пустым.`
          : `Не удалось запустить desktop:\n${message}`,
      );
    logMainLifecycle('quit-requested', { source: 'boot-failed', detail: truncateLifecycleText(message) });
    if (ordinaryMainLifecycle) writeMainAlive('boot-failed');
    app.exit(1);
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && apiServer) {
      showOrCreateMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  logMainLifecycle('window-all-closed', {});
  requestAppQuit('window-all-closed');
});

for (const eventName of ['suspend', 'resume', 'lock-screen', 'unlock-screen', 'shutdown'] as const) {
  powerMonitor.on(eventName, () => {
    if (eventName === 'shutdown') {
      mainQuitSource = 'os-session-end';
    }
    logMainLifecycle('powerMonitor', { state: eventName });
  });
}

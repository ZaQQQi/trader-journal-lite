/**
 * Packaged-Desktop only auto-update (electron-updater → GitHub Releases).
 * Never auto-download / auto-install. Dev + WEB stay disabled.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { EventEmitter } from 'node:events';

export const DESKTOP_UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
/** Lite: auto-update feed is not wired to a private repo until a public releases host is configured. */
export const GITHUB_UPDATE_OWNER = 'trader-journal-lite';
export const GITHUB_UPDATE_REPO = 'desktop-releases';

export type DesktopUpdateStatus =
  | 'disabled'
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'error';

export type DesktopUpdateState = {
  status: DesktopUpdateStatus;
  currentVersion: string;
  availableVersion?: string;
  percent?: number;
  error?: string;
  checkEnabled: boolean;
  /** True only when packaged Electron runtime allows updater. */
  updaterActive: boolean;
  lastCheckedAt?: string;
  backupPath?: string;
};

export type DesktopUpdateSettings = {
  checkEnabled: boolean;
};

/** Minimal surface we need from electron-updater (for tests). */
export type AutoUpdaterLike = EventEmitter & {
  autoDownload: boolean;
  autoInstallOnAppQuit: boolean;
  allowPrerelease?: boolean;
  setFeedURL?: (options: Record<string, unknown>) => void;
  checkForUpdates: () => Promise<unknown>;
  downloadUpdate: () => Promise<unknown>;
  quitAndInstall: (isSilent?: boolean, isForceRunAfter?: boolean) => void;
};

export type DesktopUpdaterController = {
  getState: () => DesktopUpdateState;
  setCheckEnabled: (enabled: boolean) => void;
  checkNow: () => Promise<DesktopUpdateState>;
  download: () => Promise<DesktopUpdateState>;
  install: () => Promise<DesktopUpdateState>;
  start: () => void;
  stop: () => void;
};

export type CreateDesktopUpdaterOptions = {
  autoUpdater: AutoUpdaterLike;
  currentVersion: string;
  /** Packaged install only — false for WEB / desktop:dev / smoke unpackaged. */
  updaterAllowed: boolean;
  settingsPath: string;
  log?: (message: string, err?: unknown) => void;
  /** Called right before quitAndInstall; must not touch app-data journal JSON. */
  backupBeforeInstall: () => string | null;
  intervalMs?: number;
  now?: () => number;
};

export function defaultUpdateSettings(): DesktopUpdateSettings {
  return { checkEnabled: true };
}

export function readUpdateSettings(filePath: string): DesktopUpdateSettings {
  try {
    if (!fs.existsSync(filePath)) return defaultUpdateSettings();
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as { checkEnabled?: unknown };
    if (typeof parsed.checkEnabled === 'boolean') {
      return { checkEnabled: parsed.checkEnabled };
    }
  } catch {
    /* default */
  }
  return defaultUpdateSettings();
}

export function writeUpdateSettings(filePath: string, settings: DesktopUpdateSettings): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(
    filePath,
    `${JSON.stringify({ ...settings, updatedAt: new Date().toISOString() }, null, 2)}\n`,
    'utf8',
  );
}

function configureGithubFeed(autoUpdater: AutoUpdaterLike): void {
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  if (typeof autoUpdater.setFeedURL === 'function') {
    autoUpdater.setFeedURL({
      provider: 'github',
      owner: GITHUB_UPDATE_OWNER,
      repo: GITHUB_UPDATE_REPO,
    });
  }
}

/**
 * Pure-ish state machine around electron-updater events.
 * Network failures only update status + log — never throw to the main process.
 */
export function createDesktopUpdater(options: CreateDesktopUpdaterOptions): DesktopUpdaterController {
  const log = options.log ?? ((msg, err) => {
    if (err !== undefined) console.warn('[desktop-updates]', msg, err);
    else console.log('[desktop-updates]', msg);
  });
  const intervalMs = options.intervalMs ?? DESKTOP_UPDATE_CHECK_INTERVAL_MS;
  const now = options.now ?? Date.now;

  let settings = readUpdateSettings(options.settingsPath);
  let timer: ReturnType<typeof setInterval> | null = null;
  let state: DesktopUpdateState = {
    status: options.updaterAllowed ? 'idle' : 'disabled',
    currentVersion: options.currentVersion,
    checkEnabled: settings.checkEnabled,
    updaterActive: options.updaterAllowed,
  };

  const setState = (patch: Partial<DesktopUpdateState>) => {
    state = { ...state, ...patch, checkEnabled: settings.checkEnabled, updaterActive: options.updaterAllowed };
  };

  const quietFail = (message: string, err?: unknown) => {
    log(message, err);
    setState({
      status: 'error',
      error: err instanceof Error ? err.message : message,
    });
  };

  if (options.updaterAllowed) {
    try {
      configureGithubFeed(options.autoUpdater);
      options.autoUpdater.on('checking-for-update', () => {
        setState({ status: 'checking', error: undefined });
      });
      options.autoUpdater.on('update-available', (info: { version?: string }) => {
        setState({
          status: 'available',
          availableVersion: typeof info?.version === 'string' ? info.version : undefined,
          error: undefined,
          lastCheckedAt: new Date(now()).toISOString(),
        });
      });
      options.autoUpdater.on('update-not-available', () => {
        setState({
          status: 'not-available',
          availableVersion: undefined,
          error: undefined,
          lastCheckedAt: new Date(now()).toISOString(),
        });
      });
      options.autoUpdater.on('download-progress', (progress: { percent?: number }) => {
        setState({
          status: 'downloading',
          percent: typeof progress?.percent === 'number' ? progress.percent : undefined,
        });
      });
      options.autoUpdater.on('update-downloaded', (info: { version?: string }) => {
        setState({
          status: 'downloaded',
          availableVersion: typeof info?.version === 'string' ? info.version : state.availableVersion,
          percent: 100,
          error: undefined,
        });
      });
      options.autoUpdater.on('error', (err: Error) => {
        quietFail('updater error', err);
      });
    } catch (err) {
      quietFail('failed to wire updater events', err);
    }
  }

  async function checkNow(): Promise<DesktopUpdateState> {
    if (!options.updaterAllowed) {
      setState({ status: 'disabled' });
      return getState();
    }
    if (!settings.checkEnabled) {
      setState({ status: 'idle' });
      return getState();
    }
    try {
      setState({ status: 'checking', error: undefined });
      await options.autoUpdater.checkForUpdates();
    } catch (err) {
      quietFail('checkForUpdates failed', err);
    }
    return getState();
  }

  async function download(): Promise<DesktopUpdateState> {
    if (!options.updaterAllowed) {
      setState({ status: 'disabled' });
      return getState();
    }
    if (state.status !== 'available' && state.status !== 'downloading') {
      setState({ status: 'error', error: 'No update available to download' });
      return getState();
    }
    try {
      setState({ status: 'downloading', percent: 0, error: undefined });
      await options.autoUpdater.downloadUpdate();
    } catch (err) {
      quietFail('downloadUpdate failed', err);
    }
    return getState();
  }

  async function install(): Promise<DesktopUpdateState> {
    if (!options.updaterAllowed) {
      setState({ status: 'disabled' });
      return getState();
    }
    if (state.status !== 'downloaded') {
      setState({ status: 'error', error: 'Update is not downloaded yet' });
      return getState();
    }
    try {
      const backupPath = options.backupBeforeInstall();
      if (!backupPath) {
        setState({ status: 'error', error: 'Backup before install failed' });
        return getState();
      }
      setState({ backupPath });
      log(`backup before install: ${backupPath}`);
      // quitAndInstall never returns in real Electron.
      options.autoUpdater.quitAndInstall(false, true);
    } catch (err) {
      quietFail('quitAndInstall failed', err);
    }
    return getState();
  }

  function getState(): DesktopUpdateState {
    return {
      ...state,
      checkEnabled: settings.checkEnabled,
      updaterActive: options.updaterAllowed,
    };
  }

  function setCheckEnabled(enabled: boolean): void {
    settings = { checkEnabled: enabled };
    try {
      writeUpdateSettings(options.settingsPath, settings);
    } catch (err) {
      log('failed to save update settings', err);
    }
    setState({});
    if (enabled && options.updaterAllowed) {
      void checkNow();
    }
  }

  function start(): void {
    if (!options.updaterAllowed) return;
    if (timer) return;
    if (settings.checkEnabled) {
      void checkNow();
    }
    timer = setInterval(() => {
      if (!settings.checkEnabled) return;
      void checkNow();
    }, intervalMs);
    // Unref so the timer does not keep the process alive in tests / quit.
    if (typeof timer === 'object' && timer && 'unref' in timer) {
      try {
        (timer as NodeJS.Timeout).unref();
      } catch {
        /* ignore */
      }
    }
  }

  function stop(): void {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  return {
    getState,
    setCheckEnabled,
    checkNow,
    download,
    install,
    start,
    stop,
  };
}

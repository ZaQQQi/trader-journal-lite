import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { ObservationBackupMode, ObservationBackupRequest } from './observationBackupArgs.ts';

const DEFAULT_TIMEOUT_MS = 2 * 60_000;

export function resolveObservationBackupScriptsDirForCli(options?: {
  resourcesPath?: string | null;
  cwd?: string;
}): string {
  const resourcesPath =
    options?.resourcesPath !== undefined
      ? options.resourcesPath
      : typeof (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath === 'string'
        ? (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath!
        : null;
  const candidates: string[] = [];
  if (resourcesPath) {
    candidates.push(path.join(resourcesPath, 'observation-backup'));
  }
  const cwd = options?.cwd ?? process.cwd();
  candidates.push(path.resolve(cwd, 'scripts/observation-backup'));
  candidates.push(path.resolve(cwd, '../scripts/observation-backup'));
  // Packaged soft-deploy / runtime copy
  const appDir = process.env.TJ_APP_DIR?.trim();
  if (appDir) {
    candidates.push(path.join(appDir, 'observation', 'backup', 'runtime'));
  }
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, 'lib', 'youtubeCore.mjs'))) return c;
  }
  return candidates[0] ?? '';
}

async function importBackupLib<T>(scriptsDir: string, file: string): Promise<T> {
  const full = path.join(scriptsDir, 'lib', file);
  if (!fs.existsSync(full)) {
    throw new Error(`observation-backup lib missing: ${full}`);
  }
  return (await import(pathToFileURL(full).href)) as T;
}

/**
 * Run youtube / watchdog backup once. No BrowserWindow, no tray, no :5175 server.
 * Caller must not take single-instance lock.
 */
export async function runObservationBackupCli(
  request: ObservationBackupRequest,
  options?: {
    scriptsDir?: string;
    timeoutMs?: number;
    now?: Date;
  },
): Promise<number> {
  const timeoutMs =
    options?.timeoutMs ??
    (request.mode === 'watchdog' ? 240_000 : DEFAULT_TIMEOUT_MS);
  const scriptsDir =
    options?.scriptsDir ?? resolveObservationBackupScriptsDirForCli();

  const run = async (): Promise<number> => {
    if (request.appDir?.trim()) {
      process.env.TJ_APP_DIR = path.resolve(request.appDir.trim());
    }

    if (request.mode === 'telegram') {
      const { runTelegramBackupOnce } = await import(
        '../../server/observation/backup/telegramBackupRunner.ts'
      );
      const logDir = path.join(
        process.env.TJ_APP_DIR?.trim() || '',
        'observation',
        'backup',
        'logs',
      );
      if (process.env.TJ_APP_DIR?.trim()) {
        fs.mkdirSync(logDir, { recursive: true });
      }
      const append = (level: string, m: string) => {
        const line = `${new Date().toISOString()} [${level}] ${m}\n`;
        try {
          if (process.env.TJ_APP_DIR?.trim()) {
            fs.appendFileSync(path.join(logDir, 'telegram-backup.log'), line, 'utf8');
          }
        } catch {
          /* ignore */
        }
      };
      append('INFO', 'cli start --observation-backup=telegram');
      const result = await runTelegramBackupOnce({ now: options?.now });
      const code = result.ok ? 0 : 1;
      append('INFO', `cli done exit=${code}${result.reason ? ` reason=${result.reason}` : ''}`);
      return code;
    }

    if (request.mode === 'youtube') {
      const core = await importBackupLib<{
        runYoutubeBackupOnce: (opts: Record<string, unknown>) => Promise<{ ok: boolean }>;
      }>(scriptsDir, 'youtubeCore.mjs');
      const logMod = await importBackupLib<{
        createLogger: (name: string, opts?: { appDir?: string }) => {
          info: (m: string) => void;
          warn: (m: string) => void;
          error: (m: string) => void;
        };
      }>(scriptsDir, 'log.mjs');
      const dpapi = await importBackupLib<{
        loadWebhookDpapiFile: (p: string) => { url: string; key: string } | null;
      }>(scriptsDir, 'dpapi.mjs');
      const paths = await importBackupLib<{
        resolveAppDir: () => string;
        ensureBackupDirs: (appDir?: string) => string;
        webhookDpapiPath: (appDir?: string) => string;
      }>(scriptsDir, 'paths.mjs');

      const appDir = paths.resolveAppDir();
      paths.ensureBackupDirs(appDir);
      const log = logMod.createLogger('youtube-backup', { appDir });
      log.info('cli start --observation-backup=youtube');
      const loadSecrets = () => {
        const fromEnvUrl = process.env.TJ_BACKUP_WEBHOOK_URL?.trim();
        const fromEnvKey = process.env.TJ_BACKUP_WEBHOOK_KEY?.trim();
        if (fromEnvUrl && fromEnvKey) return { url: fromEnvUrl, key: fromEnvKey };
        return dpapi.loadWebhookDpapiFile(paths.webhookDpapiPath(appDir));
      };
      const result = await core.runYoutubeBackupOnce({
        appDir,
        loadSecrets,
        log,
        now: options?.now,
      });
      const code = result.ok ? 0 : 1;
      log.info(`cli done exit=${code}`);
      return code;
    }

    // watchdog
    const core = await importBackupLib<{
      runWatchdogOnce: (opts: Record<string, unknown>) => Promise<{ ok: boolean }>;
    }>(scriptsDir, 'watchdogCore.mjs');
    const logMod = await importBackupLib<{
      createLogger: (name: string, opts?: { appDir?: string }) => {
        info: (m: string) => void;
        warn: (m: string) => void;
        error: (m: string) => void;
      };
    }>(scriptsDir, 'log.mjs');
    const paths = await importBackupLib<{
      resolveAppDir: () => string;
      ensureBackupDirs: (appDir?: string) => string;
      installedExePath: () => string;
    }>(scriptsDir, 'paths.mjs');

    const appDir = paths.resolveAppDir();
    paths.ensureBackupDirs(appDir);
    const log = logMod.createLogger('journal-watchdog', { appDir });
    log.info('cli start --observation-backup=watchdog');
    const exePath = process.env.TJ_WATCHDOG_EXE?.trim() || paths.installedExePath();
    const result = await core.runWatchdogOnce({
      appDir,
      exePath,
      log,
      softWaitMs: process.env.TJ_WATCHDOG_SOFT_WAIT_MS
        ? Number(process.env.TJ_WATCHDOG_SOFT_WAIT_MS)
        : undefined,
      skipWait: process.env.TJ_WATCHDOG_SKIP_WAIT === '1',
      now: options?.now,
    });
    const code = result.ok ? 0 : 1;
    log.info(`cli done exit=${code}`);
    return code;
  };

  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const timed = new Promise<number>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`observation-backup timeout after ${timeoutMs}ms`));
      }, timeoutMs);
    });
    return await Promise.race([run(), timed]);
  } catch (err) {
    try {
      const appDir = process.env.TJ_APP_DIR?.trim();
      if (appDir) {
        const logDir = path.join(appDir, 'observation', 'backup', 'logs');
        fs.mkdirSync(logDir, { recursive: true });
        const line = `${new Date().toISOString()} [ERROR] ${err instanceof Error ? err.message : String(err)}\n`;
        const logName =
          request.mode === 'youtube'
            ? 'youtube-backup'
            : request.mode === 'telegram'
              ? 'telegram-backup'
              : 'journal-watchdog';
        fs.appendFileSync(path.join(logDir, `${logName}.log`), line, 'utf8');
      }
    } catch {
      /* ignore */
    }
    return 1;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export type ObservationBackupCliHooks = {
  createWindow?: () => void;
  requestSingleInstanceLock?: () => boolean;
};

/** Test helper: backup mode must not create windows or take the single-instance lock. */
export function observationBackupModeSideEffects(
  mode: ObservationBackupMode | null,
  hooks: ObservationBackupCliHooks,
): { tookLock: boolean; createdWindow: boolean } {
  if (!mode) {
    const tookLock = hooks.requestSingleInstanceLock?.() ?? false;
    hooks.createWindow?.();
    return { tookLock, createdWindow: true };
  }
  return { tookLock: false, createdWindow: false };
}

import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildObservationWorkerChildEnv,
  classifyObservationWorkerSpawnError,
  observationWorkerErrorMessageRu,
} from './observationWorkerEnv.ts';

export type ObservationWorkerSupervisor = {
  stop: () => void;
  pid: () => number | null;
  /** Last classified error code, if any. */
  lastErrorType: () => string | null;
};

export type StartObservationWorkerOptions = {
  /** Repo root that contains server/observationWorker.mjs */
  repoRoot: string;
  appDir: string;
  tokenFile?: string;
  /** Base restart delay (ms); doubles each failure until max. */
  restartDelayMs?: number;
  /** Stop restarting after this many unexpected exits. */
  maxRestarts?: number;
  log?: (line: string) => void;
  /** Override node binary (tests). */
  nodeExecutable?: string;
  /** Injected for tests — write supervisor status under TJ_APP_DIR. */
  writeStatus?: (status: {
    running: boolean;
    gaveUp: boolean;
    restarts: number;
    lastExitCode: number | null;
    lastErrorType: string | null;
    lastErrorMessageRu: string | null;
    updatedAt: string;
  }) => void;
};

/**
 * Resolve a real Node.js binary. Inside Electron, `process.execPath` is electron.exe
 * and cannot run observationWorker.mjs with --experimental-strip-types.
 */
export function resolveNodeExecutableForWorker(
  env: NodeJS.ProcessEnv = process.env,
  execPath: string = process.execPath,
): string {
  const candidates = [
    env.TJ_NODE_BINARY?.trim(),
    env.npm_node_execpath?.trim(),
    env.NODE_BINARY?.trim(),
  ].filter((v): v is string => Boolean(v));
  for (const c of candidates) {
    try {
      if (fs.existsSync(c)) return c;
    } catch {
      /* ignore */
    }
  }
  // Electron binary is OK when child env sets ELECTRON_RUN_AS_NODE=1 (see buildObservationWorkerChildEnv).
  // Prefer TJ_NODE_BINARY / npm_node_execpath above when available (desktop:dev).
  return execPath;
}

/**
 * Resolve journal tree that contains server/observationWorker.mjs.
 * Dev: repo root above desktop/. Packaged: vendor under resources.
 */
export function resolveObservationWorkerRepoRoot(options: {
  desktopRoot: string;
  vendorRoot?: string;
  packaged?: boolean;
}): string {
  if (options.packaged && options.vendorRoot) {
    const packagedWorker = path.join(options.vendorRoot, 'server', 'observationWorker.mjs');
    if (fs.existsSync(packagedWorker)) return options.vendorRoot;
  }
  return resolveRepoRootFromDesktopRoot(options.desktopRoot);
}

function defaultWriteStatus(
  appDir: string,
  status: {
    running: boolean;
    gaveUp: boolean;
    restarts: number;
    lastExitCode: number | null;
    lastErrorType: string | null;
    lastErrorMessageRu: string | null;
    updatedAt: string;
  },
): void {
  const dir = path.join(appDir, 'observation');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'worker-supervisor.json');
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(status, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, file);
}

/**
 * Spawn the sole observationWorker for desktop:dev (same TJ_APP_DIR as Electron).
 * Does not inherit desktop:dev NODE_OPTIONS=--import tsx.
 * Caps restart loops with exponential backoff.
 */
export function startObservationWorkerSupervisor(
  options: StartObservationWorkerOptions,
): ObservationWorkerSupervisor {
  const workerJs = path.join(options.repoRoot, 'server', 'observationWorker.mjs');
  if (!fs.existsSync(workerJs)) {
    throw new Error(`observationWorker not found: ${workerJs}`);
  }
  const baseDelayMs = Math.max(500, options.restartDelayMs ?? 2_000);
  const maxRestarts = Math.max(1, options.maxRestarts ?? 5);
  const log = options.log ?? ((line: string) => console.log(line));
  const nodeBin = options.nodeExecutable ?? resolveNodeExecutableForWorker();
  const writeStatus =
    options.writeStatus ?? ((s) => defaultWriteStatus(options.appDir, s));

  let child: ChildProcess | null = null;
  let stopping = false;
  let restartTimer: ReturnType<typeof setTimeout> | null = null;
  let restarts = 0;
  let lastErrorType: string | null = null;
  let stderrBuf = '';

  const persist = (partial: {
    running: boolean;
    gaveUp: boolean;
    lastExitCode?: number | null;
  }) => {
    writeStatus({
      running: partial.running,
      gaveUp: partial.gaveUp,
      restarts,
      lastExitCode: partial.lastExitCode ?? null,
      lastErrorType,
      lastErrorMessageRu: lastErrorType ? observationWorkerErrorMessageRu(lastErrorType) : null,
      updatedAt: new Date().toISOString(),
    });
  };

  const spawnOnce = () => {
    if (stopping) return;
    stderrBuf = '';
    const env = buildObservationWorkerChildEnv(process.env, {
      appDir: options.appDir,
      tokenFile: options.tokenFile,
    });
    child = spawn(nodeBin, ['--experimental-strip-types', workerJs], {
      cwd: options.repoRoot,
      stdio: ['ignore', 'pipe', 'pipe'],
      env,
      windowsHide: true,
      shell: false,
    });
    const pid = child.pid ?? null;
    log(
      `[observation-worker] started pid=${pid ?? '?'} node=${nodeBin} TJ_APP_DIR=${options.appDir}`,
    );
    persist({ running: true, gaveUp: false, lastExitCode: null });

    child.stdout?.on('data', (buf: Buffer) => {
      const text = buf.toString('utf8').trim();
      if (text) log(`[observation-worker] ${text}`);
    });
    child.stderr?.on('data', (buf: Buffer) => {
      const text = buf.toString('utf8');
      stderrBuf = `${stderrBuf}${text}`.slice(-4000);
      const line = text.trim();
      if (line) log(`[observation-worker:err] ${line}`);
      lastErrorType = classifyObservationWorkerSpawnError(stderrBuf);
    });
    child.on('error', (err) => {
      lastErrorType = classifyObservationWorkerSpawnError(`spawn_failed:${err.message}`);
      log(`[observation-worker:err] spawn_failed:${err.message}`);
      persist({ running: false, gaveUp: false, lastExitCode: null });
    });
    child.on('exit', (code, signal) => {
      const exitedPid = pid;
      child = null;
      const exitCode = typeof code === 'number' ? code : null;
      if (!lastErrorType && stderrBuf) {
        lastErrorType = classifyObservationWorkerSpawnError(stderrBuf);
      }
      if (!lastErrorType && exitCode && exitCode !== 0) {
        lastErrorType = 'worker_exit';
      }
      log(
        `[observation-worker] exit pid=${exitedPid ?? '?'} code=${code ?? 'null'} signal=${signal ?? 'null'}`,
      );
      if (stopping) {
        persist({ running: false, gaveUp: false, lastExitCode: exitCode });
        return;
      }

      restarts += 1;
      if (restarts >= maxRestarts) {
        if (!lastErrorType || lastErrorType === 'worker_exit') {
          lastErrorType = 'restart_limit';
        }
        log(
          `[observation-worker] gave up after ${restarts} exits (maxRestarts=${maxRestarts}) error=${lastErrorType}`,
        );
        persist({ running: false, gaveUp: true, lastExitCode: exitCode });
        return;
      }

      const delay = Math.min(30_000, baseDelayMs * 2 ** Math.max(0, restarts - 1));
      persist({ running: false, gaveUp: false, lastExitCode: exitCode });
      if (restartTimer) clearTimeout(restartTimer);
      restartTimer = setTimeout(() => {
        restartTimer = null;
        log(`[observation-worker] restarting (${restarts}/${maxRestarts}) in ${delay}ms`);
        spawnOnce();
      }, delay);
    });
  };

  spawnOnce();

  return {
    pid: () => child?.pid ?? null,
    lastErrorType: () => lastErrorType,
    stop: () => {
      stopping = true;
      if (restartTimer) {
        clearTimeout(restartTimer);
        restartTimer = null;
      }
      if (child && !child.killed) {
        try {
          child.kill();
        } catch {
          /* ignore */
        }
      }
      child = null;
      persist({ running: false, gaveUp: false });
    },
  };
}

/** Resolve journal repo root from desktop/ folder. */
export function resolveRepoRootFromDesktopRoot(desktopRoot: string): string {
  const candidate = path.resolve(desktopRoot, '..');
  if (fs.existsSync(path.join(candidate, 'server', 'observationWorker.mjs'))) {
    return candidate;
  }
  throw new Error(`repo root not found above desktopRoot=${desktopRoot}`);
}

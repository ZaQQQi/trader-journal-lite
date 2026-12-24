import fs from 'node:fs';
import {
  appendObservationWatchdogLog,
} from '../../../server/observation/watchdogLog.ts';
import {
  canWatchdogRestart,
  formatStallRestartLimitMessageRu,
  formatStallRestartMessageRu,
  isObservationWorkerStalled,
  observationStallThresholdMs,
  observationTickAgeMs,
} from '../../../server/observation/stallPolicy.ts';
import {
  getObservationStatusPath,
  ensureObservationDirs,
} from '../../../server/observation/paths.ts';
import { loadObservationConfig } from '../../../server/observation/config.ts';
import { setObservationSupervisorErrorRu } from '../../../server/observation/statusStore.ts';
import type { ObservationStatusSnapshot } from '../../../src/observationTypes.ts';

export type ObservationMainWatchdogHooks = {
  /** Stop worker (in-process loop or detached child), release lock. */
  stopWorker: () => void;
  /** Start worker again (catch-up tick runs inside startObservationWorkerLoop). */
  startWorker: () => void;
  /** Optional: force-clear in-process ticking flag / generation. */
  resetTickGate?: () => void;
  resetTelegram?: () => void;
  nowMs?: () => number;
  log?: (line: string) => void;
};

export type ObservationMainWatchdog = {
  stop: () => void;
  /** Test helper — run one check immediately. */
  checkOnce: () => Promise<void>;
  restartCountInWindow: () => number;
};

function readLastTickAt(): string | null {
  try {
    const file = getObservationStatusPath();
    if (!fs.existsSync(file)) return null;
    const snap = JSON.parse(fs.readFileSync(file, 'utf8')) as ObservationStatusSnapshot;
    return snap?.worker?.lastTickCompletedAt ??
      snap?.worker?.lastTickAt ??
      null;
  } catch {
    return null;
  }
}

function patchSupervisorErrorRu(message: string): void {
  try {
    setObservationSupervisorErrorRu(message);
  } catch {
    /* ignore */
  }
  try {
    ensureObservationDirs();
    const file = getObservationStatusPath();
    let snap: ObservationStatusSnapshot | null = null;
    if (fs.existsSync(file)) {
      snap = JSON.parse(fs.readFileSync(file, 'utf8')) as ObservationStatusSnapshot;
    }
    if (!snap || typeof snap !== 'object') return;
    snap.worker = {
      ...snap.worker,
      supervisorErrorRu: message,
    };
    snap.updatedAt = new Date().toISOString();
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(snap, null, 2)}\n`, 'utf8');
    fs.renameSync(tmp, file);
  } catch {
    /* ignore */
  }
}

/**
 * Electron main-process watchdog: if lastTickAt is older than max(3*tickMs, 5min),
 * restart the observation worker (≤5 times/hour).
 */
export function startObservationMainWatchdog(
  hooks: ObservationMainWatchdogHooks,
): ObservationMainWatchdog {
  const log = hooks.log ?? ((line: string) => console.log(line));
  const nowFn = hooks.nowMs ?? (() => Date.now());
  let recentRestarts: number[] = [];
  let stopped = false;
  let checking = false;

  const checkOnce = async (): Promise<void> => {
    if (stopped || checking) return;
    checking = true;
    try {
      const config = loadObservationConfig();
      if (config.mode === 'off' && config.youtube.mode === 'off' && config.telegramChannels.mode === 'off') {
        return;
      }
      const tickMs = Math.max(5_000, config.tickMs);
      const lastTickAt = readLastTickAt();
      const nowMs = nowFn();
      if (
        !isObservationWorkerStalled({
          lastTickAt,
          tickMs,
          nowMs,
        })
      ) {
        return;
      }
      const ageMs = observationTickAgeMs(lastTickAt, nowMs) ?? 0;
      const stalledMin = Math.max(1, Math.round(ageMs / 60_000));
      const gate = canWatchdogRestart(recentRestarts, nowMs);
      recentRestarts = gate.next;
      if (!gate.ok) {
        const msg = formatStallRestartLimitMessageRu();
        patchSupervisorErrorRu(msg);
        appendObservationWatchdogLog(
          `restart_limit ageMin=${stalledMin} thresholdMs=${observationStallThresholdMs(tickMs)}`,
        );
        log(`[observation-watchdog] ${msg}`);
        return;
      }
      const msg = formatStallRestartMessageRu(stalledMin);
      patchSupervisorErrorRu(msg);
      appendObservationWatchdogLog(
        `restart ageMin=${stalledMin} lastTickAt=${lastTickAt ?? 'null'} restartsInHour=${recentRestarts.length}`,
      );
      log(`[observation-watchdog] ${msg}`);
      try {
        hooks.resetTickGate?.();
        hooks.resetTelegram?.();
        hooks.stopWorker();
      } catch (err) {
        appendObservationWatchdogLog(
          `stop_error ${err instanceof Error ? err.message : String(err)}`,
        );
      }
      try {
        hooks.startWorker();
      } catch (err) {
        appendObservationWatchdogLog(
          `start_error ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    } finally {
      checking = false;
    }
  };

  // Poll every 30s — cheap disk read.
  const timer = setInterval(() => {
    void checkOnce();
  }, 30_000);

  return {
    stop: () => {
      stopped = true;
      clearInterval(timer);
    },
    checkOnce,
    restartCountInWindow: () => recentRestarts.length,
  };
}

import fs from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { getLogsDir, getTraderJournalAppDir } from './desktopStorage.ts';
import { logMainLifecycle } from './mainLifecycleLog.ts';

type StackFrame = {
  functionName?: string;
  url?: string;
  lineNumber?: number;
  columnNumber?: number;
};

export function isStale(nowMs: number, heartbeatMs: number, thresholdMs: number): boolean {
  return nowMs - heartbeatMs >= thresholdMs;
}

export function formatStackFrames(frames: StackFrame[]) {
  return frames.slice(0, 40).map((frame) => ({
    functionName: String(frame.functionName ?? ''),
    url: String(frame.url ?? ''),
    lineNumber: Number(frame.lineNumber ?? 0) + 1,
    columnNumber: Number(frame.columnNumber ?? 0) + 1,
  }));
}

export function rotateStackFiles(dir: string): void {
  try {
    const files = fs.readdirSync(dir).filter((name) => name.startsWith('main-stack-')).sort().reverse();
    for (const name of files.slice(10)) fs.unlinkSync(path.join(dir, name));
  } catch {
    /* best effort */
  }
}

export function buildMainBlockedWorkerCode(): string {
  return `
    const fs = require('node:fs');
    const path = require('node:path');
    const inspector = require('node:inspector');
    const { parentPort, workerData } = require('node:worker_threads');
    const heartbeat = new BigInt64Array(workerData.sab);
    let episodeSince = 0;
    let stackCaptured = false;

    function rotateStackFiles() {
      try {
        const files = fs.readdirSync(workerData.diagDir)
          .filter((name) => name.startsWith('main-stack-')).sort().reverse();
        for (const name of files.slice(10)) fs.unlinkSync(path.join(workerData.diagDir, name));
      } catch {}
    }

    function writeStack(value) {
      fs.mkdirSync(workerData.diagDir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const file = path.join(workerData.diagDir, 'main-stack-' + stamp + '.json');
      fs.writeFileSync(file, JSON.stringify(value, null, 2));
      rotateStackFiles();
    }

    async function captureStack(staleSec) {
      const session = new inspector.Session();
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const writeTimeout = () => writeStack({
        pid: workerData.pid, ts: new Date().toISOString(), staleSec, captureTimeout: true
      });
      let timeout;
      try {
        session.connectToMainThread();
        await new Promise((resolve, reject) => {
          timeout = setTimeout(() => reject(new Error('capture_timeout')), workerData.captureTimeoutMs);
          session.once('Debugger.paused', (event) => {
            const frames = (event.params.callFrames || []).slice(0, 40).map((frame) => ({
              functionName: String(frame.functionName || ''),
              url: String(frame.url || ''),
              lineNumber: Number(frame.location && frame.location.lineNumber || 0) + 1,
              columnNumber: Number(frame.location && frame.location.columnNumber || 0) + 1
            }));
            writeStack({ pid: workerData.pid, ts: new Date().toISOString(), staleSec, callFrames: frames });
            session.post('Debugger.resume', () => {
              session.post('Debugger.disable', () => resolve());
            });
          });
          session.post('Debugger.enable', (error) => {
            if (error) reject(error);
            else session.post('Debugger.pause', (pauseError) => pauseError && reject(pauseError));
          });
        });
      } catch {
        writeTimeout();
        try { session.post('Debugger.resume', () => {}); } catch {}
        try { session.post('Debugger.disable', () => {}); } catch {}
      } finally {
        if (timeout) clearTimeout(timeout);
        try { session.disconnect(); } catch {}
      }
    }

    fs.mkdirSync(workerData.logsDir, { recursive: true });
    const interval = setInterval(() => {
      const heartbeatMs = Number(Atomics.load(heartbeat, 0));
      const nowMs = Date.now();
      const staleMs = nowMs - heartbeatMs;
      if (staleMs >= workerData.staleThresholdMs) {
        if (!episodeSince) episodeSince = heartbeatMs;
        const staleSec = Math.max(0, Math.floor(staleMs / 1000));
        try {
          fs.writeFileSync(path.join(workerData.logsDir, 'main-blocked.json'), JSON.stringify({
            pid: workerData.pid, since: new Date(episodeSince).toISOString(), staleSec
          }));
        } catch {}
        if (!stackCaptured && workerData.captureStack !== false && staleMs >= workerData.stackThresholdMs) {
          stackCaptured = true;
          void captureStack(staleSec);
        }
      } else if (episodeSince) {
        const durationSec = Math.max(0, Math.round((nowMs - episodeSince) / 1000));
        try { fs.rmSync(path.join(workerData.logsDir, 'main-blocked.json'), { force: true }); } catch {}
        episodeSince = 0;
        stackCaptured = false;
        parentPort.postMessage({ type: 'recovered', durationSec });
      }
    }, workerData.pollMs);
  `;
}

export function startMainBlockedWorker(options: {
  sab: SharedArrayBuffer;
  logsDir: string;
  diagDir: string;
  pid: number;
  staleThresholdMs?: number;
  stackThresholdMs?: number;
  pollMs?: number;
  captureTimeoutMs?: number;
  captureStack?: boolean;
}): Worker {
  return new Worker(buildMainBlockedWorkerCode(), {
    eval: true,
    workerData: {
      ...options,
      staleThresholdMs: options.staleThresholdMs ?? 45_000,
      stackThresholdMs: options.stackThresholdMs ?? 60_000,
      pollMs: options.pollMs ?? 5_000,
      captureTimeoutMs: options.captureTimeoutMs ?? 15_000,
      captureStack: options.captureStack !== false,
    },
  });
}

export function startMainBlockedDetector(): () => void {
  const sab = new SharedArrayBuffer(8);
  const heartbeat = new BigInt64Array(sab);
  Atomics.store(heartbeat, 0, BigInt(Date.now()));
  const logsDir = getLogsDir();
  const diagDir = path.join(getTraderJournalAppDir(), 'observation', 'backup', 'diag');
  const update = setInterval(() => Atomics.store(heartbeat, 0, BigInt(Date.now())), 1000);
  update.unref?.();

  let stopping = false;
  let worker: Worker;
  try {
    worker = startMainBlockedWorker({
      sab,
      logsDir,
      diagDir,
      pid: process.pid,
      captureStack: process.env.TJ_HANG_STACK_CAPTURE !== '0',
    });
  } catch {
    clearInterval(update);
    return () => {};
  }
  worker.on('message', (message: { type: string; durationSec?: number }) => {
    if (!stopping && message.type === 'recovered') {
      logMainLifecycle('main-blocked-recovered', { durationSec: message.durationSec ?? 0 });
    }
  });
  worker.on('error', () => {
    /* diagnostics must not affect the application */
  });

  return () => {
    stopping = true;
    clearInterval(update);
    void worker.terminate();
  };
}

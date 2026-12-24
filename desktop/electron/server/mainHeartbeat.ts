import fs from 'node:fs';
import path from 'node:path';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { app } from 'electron';
import { getLogsDir } from './desktopStorage.ts';
import { logMainLifecycle } from './mainLifecycleLog.ts';

export function shouldStartMainHeartbeat(ordinaryMainLifecycle: boolean, gotSingleInstanceLock: boolean): boolean {
  return ordinaryMainLifecycle && gotSingleInstanceLock;
}

export function buildMainHeartbeatPayload(
  nowMs = Date.now(),
  startedAtMs = performance.timeOrigin,
  pid = process.pid,
  version = app.getVersion(),
) {
  return {
    schema: 1,
    pid,
    version,
    startedAt: new Date(startedAtMs).toISOString(),
    ts: new Date(nowMs).toISOString(),
    uptimeSec: Math.max(0, Math.round((nowMs - startedAtMs) / 1000)),
    eventLoopLagMs: { p50: 0, p99: 0, max: 0 },
  };
}

export function startMainHeartbeat() {
  const histogram = monitorEventLoopDelay({ resolution: 20 });
  histogram.enable();
  let lastLagLog = 0;
  const startedAtMs = performance.timeOrigin;
  const write = () => {
    const nowMs = Date.now();
    const p50 = Number(histogram.percentile(50) / 1_000_000);
    const p99 = Number(histogram.percentile(99) / 1_000_000);
    const max = Number(histogram.max / 1_000_000);
    const payload = {
      ...buildMainHeartbeatPayload(nowMs, startedAtMs),
      eventLoopLagMs: { p50: Math.round(p50), p99: Math.round(p99), max: Math.round(max) },
    };
    try {
      const logsDir = getLogsDir();
      fs.mkdirSync(logsDir, { recursive: true });
      const file = path.join(logsDir, 'main-heartbeat.json');
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, `${JSON.stringify(payload)}\n`, 'utf8');
      fs.renameSync(tmp, file);
    } catch {
      /* heartbeat must never affect app lifecycle */
    }
    if (max > 2000 && nowMs - lastLagLog > 300_000) {
      lastLagLog = nowMs;
      logMainLifecycle('event-loop-lag', { maxMs: Math.round(max), p99Ms: Math.round(p99) });
    }
    histogram.reset();
  };
  write();
  const timer = setInterval(write, 15_000);
  timer.unref?.();
  return () => {
    clearInterval(timer);
    histogram.disable();
  };
}

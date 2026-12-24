import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ app: { getVersion: () => 'test' } }));

import {
  formatStackFrames,
  isStale,
  rotateStackFiles,
  startMainBlockedWorker,
} from './mainBlockedDetector.ts';

describe('main blocked detector worker', () => {
  let tmp = '';

  afterEach(() => {
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
    tmp = '';
  });

  it('detects stale heartbeats and formats at most 40 stack frames', () => {
    expect(isStale(2000, 1000, 1000)).toBe(true);
    expect(isStale(1999, 1000, 1000)).toBe(false);
    const frames = Array.from({ length: 42 }, (_, lineNumber) => ({ lineNumber }));
    expect(formatStackFrames(frames)).toHaveLength(40);
    expect(formatStackFrames([{ lineNumber: 3, columnNumber: 4 }])[0]).toMatchObject({
      lineNumber: 4,
      columnNumber: 5,
    });
  });

  it('rotates stack snapshots to the latest ten', () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-stack-'));
    for (let i = 0; i < 12; i += 1) {
      fs.writeFileSync(path.join(tmp, `main-stack-${String(i).padStart(2, '0')}.json`), '{}');
    }
    rotateStackFiles(tmp);
    expect(fs.readdirSync(tmp)).toHaveLength(10);
    expect(fs.existsSync(path.join(tmp, 'main-stack-11.json'))).toBe(true);
  });

  it('writes main-blocked.json from the worker after a stale heartbeat', async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-blocked-'));
    const logsDir = path.join(tmp, 'logs');
    const diagDir = path.join(tmp, 'diag');
    const sab = new SharedArrayBuffer(8);
    Atomics.store(new BigInt64Array(sab), 0, BigInt(Date.now()));
    const worker = startMainBlockedWorker({
      sab,
      logsDir,
      diagDir,
      pid: 1234,
      staleThresholdMs: 200,
      stackThresholdMs: 60_000,
      pollMs: 50,
    });
    try {
      const deadline = Date.now() + 3000;
      while (!fs.existsSync(path.join(logsDir, 'main-blocked.json')) && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      const blocked = JSON.parse(fs.readFileSync(path.join(logsDir, 'main-blocked.json'), 'utf8'));
      expect(blocked).toMatchObject({ pid: 1234 });
      expect(blocked.staleSec).toBeGreaterThanOrEqual(0);
    } finally {
      await worker.terminate();
    }
  });
});

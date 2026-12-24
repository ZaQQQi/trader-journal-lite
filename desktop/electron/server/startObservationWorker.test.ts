import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  resolveNodeExecutableForWorker,
  resolveObservationWorkerRepoRoot,
  startObservationWorkerSupervisor,
} from './startObservationWorker.ts';

describe('resolveNodeExecutableForWorker', () => {
  it('falls back to electron.exe when no TJ_NODE_BINARY (child uses ELECTRON_RUN_AS_NODE)', () => {
    const electronPath = path.join('C:', 'Programs', 'electron.exe');
    const resolved = resolveNodeExecutableForWorker({}, electronPath);
    expect(resolved).toBe(electronPath);
  });

  it('resolves packaged vendor root when observationWorker.mjs is there', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-obs-root-'));
    const vendor = path.join(tmp, 'vendor');
    fs.mkdirSync(path.join(vendor, 'server'), { recursive: true });
    fs.writeFileSync(path.join(vendor, 'server', 'observationWorker.mjs'), '//\n');
    expect(
      resolveObservationWorkerRepoRoot({
        desktopRoot: tmp,
        vendorRoot: vendor,
        packaged: true,
      }),
    ).toBe(vendor);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('prefers TJ_NODE_BINARY when present', () => {
    const fake = path.join(process.cwd(), 'package.json'); // exists
    const resolved = resolveNodeExecutableForWorker(
      { TJ_NODE_BINARY: fake },
      path.join('C:', 'Programs', 'electron.exe'),
    );
    expect(resolved).toBe(fake);
  });

  it('keeps non-electron execPath when not Electron', () => {
    const nodePath = process.execPath;
    expect(resolveNodeExecutableForWorker({}, nodePath)).toBe(nodePath);
  });
});

describe('startObservationWorkerSupervisor restart limit', () => {
  let tmp = '';

  afterEach(() => {
    if (tmp && fs.existsSync(tmp)) {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('stops restarting after maxRestarts and sets gaveUp', async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-obs-sup-'));
    const workerJs = path.join(tmp, 'server', 'observationWorker.mjs');
    fs.mkdirSync(path.dirname(workerJs), { recursive: true });
    fs.writeFileSync(workerJs, 'process.exit(1);\n');

    const statuses: Array<{ gaveUp: boolean; restarts: number }> = [];
    const prevNodeOptions = process.env.NODE_OPTIONS;
    process.env.NODE_OPTIONS = '--import tsx'; // would break child if inherited raw

    const sup = startObservationWorkerSupervisor({
      repoRoot: tmp,
      appDir: tmp,
      nodeExecutable: process.execPath,
      restartDelayMs: 80,
      maxRestarts: 2,
      writeStatus: (s) => {
        statuses.push({ gaveUp: s.gaveUp, restarts: s.restarts });
      },
    });

    const deadline = Date.now() + 12_000;
    while (!statuses.some((s) => s.gaveUp) && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 100));
    }
    if (prevNodeOptions === undefined) delete process.env.NODE_OPTIONS;
    else process.env.NODE_OPTIONS = prevNodeOptions;

    expect(statuses.some((s) => s.gaveUp)).toBe(true);
    const last = statuses[statuses.length - 1]!;
    expect(last.restarts).toBeGreaterThanOrEqual(2);
    sup.stop();
  }, 20_000);
});

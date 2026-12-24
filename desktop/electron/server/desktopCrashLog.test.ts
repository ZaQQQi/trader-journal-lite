import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CRASH_LOG_BASENAME,
  appendCrashLog,
  rotateCrashLogsIfNeeded,
} from './desktopCrashLog.ts';

const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('desktopCrashLog', () => {
  it('writes crash lines under the logs dir', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-crash-log-'));
    dirs.push(dir);
    const file = appendCrashLog('uncaughtException', new Error('boom'), dir);
    expect(file).toBe(path.join(dir, CRASH_LOG_BASENAME));
    const text = fs.readFileSync(file, 'utf8');
    expect(text).toContain('uncaughtException');
    expect(text).toContain('boom');
  });

  it('rotates when the live log exceeds max bytes', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-crash-rot-'));
    dirs.push(dir);
    const live = path.join(dir, CRASH_LOG_BASENAME);
    fs.writeFileSync(live, 'x'.repeat(2048), 'utf8');
    rotateCrashLogsIfNeeded(dir, 1024);
    expect(fs.existsSync(live)).toBe(false);
    expect(fs.existsSync(path.join(dir, `${CRASH_LOG_BASENAME}.1`))).toBe(true);

    fs.writeFileSync(live, 'y'.repeat(2048), 'utf8');
    rotateCrashLogsIfNeeded(dir, 1024);
    expect(fs.existsSync(path.join(dir, `${CRASH_LOG_BASENAME}.1`))).toBe(true);
    expect(fs.existsSync(path.join(dir, `${CRASH_LOG_BASENAME}.2`))).toBe(true);
  });
});

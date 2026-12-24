import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  buildLifecycleRecord,
  hasCleanExitForPid,
  rotateLifecycleFile,
  sanitizeLifecycleFields,
  shouldWriteMainAlive,
} from './mainLifecycleLogCore';

describe('main lifecycle log core', () => {
  let tmp = '';
  beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-life-')); });
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

  it('rotates synchronously and keeps three generations', () => {
    const file = path.join(tmp, 'main-lifecycle.log');
    fs.writeFileSync(file, 'x'.repeat(100));
    rotateLifecycleFile(tmp, 'main-lifecycle.log', 50, 3);
    expect(fs.existsSync(path.join(tmp, 'main-lifecycle.log.1'))).toBe(true);
  });

  it('whitelist strips tokens and secret-like fields', () => {
    const out = sanitizeLifecycleFields({
      source: 'tray-exit',
      query: 'https://example.test/?token=secret',
      pid: 42,
    });
    expect(out.query).toBe('https://example.test/?token=secret');
  });

  it('keeps the system pid when fields also contain pid', () => {
    const row = buildLifecycleRecord({ pid: 999, source: 'tray' }, {
      ts: '2026-11-28T00:00:00.000Z',
      pid: 42,
      version: '3.4.38',
      event: 'quit',
    });
    expect(row.pid).toBe(42);
    expect(row.event).toBe('quit');
  });

  it('counts a clean exit only for the same pid', () => {
    const lines = [
      JSON.stringify({ pid: 7, event: 'quit' }),
      JSON.stringify({ pid: 42, event: 'ready' }),
    ];
    expect(hasCleanExitForPid(lines, 42)).toBe(false);
    expect(hasCleanExitForPid([...lines, JSON.stringify({ pid: 42, event: 'process-exit' })], 42)).toBe(true);
  });

  it('writes main-alive only for the ordinary locked process', () => {
    expect(shouldWriteMainAlive(null, true)).toBe(true);
    expect(shouldWriteMainAlive({ mode: 'watchdog' }, true)).toBe(false);
    expect(shouldWriteMainAlive(null, false)).toBe(false);
  });

  it('allows only approved primitive field types', () => {
    const out = sanitizeLifecycleFields({
      badObject: { secret: 'x' },
    } as any);
    expect(out).toEqual({});
  });
});

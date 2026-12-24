import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  clearUserQuitMarkerForOrdinaryStartup,
  userQuitMarkerPath,
  writeUserQuitMarker,
} from './userQuitMarker.ts';

describe('user quit marker', () => {
  let appDir = '';

  afterEach(() => {
    if (appDir) fs.rmSync(appDir, { recursive: true, force: true });
    appDir = '';
  });

  it('writes a UTC tray-exit marker and preserves it for watchdog startup', () => {
    appDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-user-quit-'));
    const at = new Date('2026-11-28T00:00:00.000Z');
    const markerPath = writeUserQuitMarker(appDir, 'tray-exit', '3.4.36', at);

    expect(markerPath).toBe(userQuitMarkerPath(appDir));
    expect(JSON.parse(fs.readFileSync(markerPath, 'utf8'))).toEqual({
      at: '2026-11-28T00:00:00.000Z',
      source: 'tray-exit',
      version: '3.4.36',
    });

    clearUserQuitMarkerForOrdinaryStartup(appDir, false);
    expect(fs.existsSync(markerPath)).toBe(true);
  });

  it('clears the marker only on ordinary journal startup', () => {
    appDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-user-quit-'));
    const markerPath = writeUserQuitMarker(appDir, 'close-dialog-quit', '3.4.36');

    clearUserQuitMarkerForOrdinaryStartup(appDir, true);

    expect(fs.existsSync(markerPath)).toBe(false);
  });
});

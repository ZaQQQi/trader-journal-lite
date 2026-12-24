/** @vitest-environment node */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { REPACK_DIST_ELECTRON_FILES, stageDistElectronBundle } from './repackAppAsarLib.mjs';

const tmpRoots: string[] = [];

afterEach(() => {
  for (const root of tmpRoots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

describe('stageDistElectronBundle', () => {
  it('copies main and both HyperScan preloads into staging', () => {
    const desktopRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-desktop-'));
    const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-stage-'));
    tmpRoots.push(desktopRoot, stage);
    const dist = path.join(desktopRoot, 'dist-electron');
    fs.mkdirSync(dist, { recursive: true });
    for (const name of REPACK_DIST_ELECTRON_FILES) {
      fs.writeFileSync(path.join(dist, name), `// ${name}\n`);
    }
    const copied = stageDistElectronBundle(desktopRoot, stage);
    expect(copied).toEqual(REPACK_DIST_ELECTRON_FILES);
    for (const name of REPACK_DIST_ELECTRON_FILES) {
      expect(fs.existsSync(path.join(stage, 'dist-electron', name))).toBe(true);
    }
  });

  it('throws when a preload is missing', () => {
    const desktopRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-desktop2-'));
    const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-stage2-'));
    tmpRoots.push(desktopRoot, stage);
    const dist = path.join(desktopRoot, 'dist-electron');
    fs.mkdirSync(dist, { recursive: true });
    fs.writeFileSync(path.join(dist, 'main.cjs'), '// main\n');
    expect(() => stageDistElectronBundle(desktopRoot, stage)).toThrow(/journal-bridge-preload/);
  });
});
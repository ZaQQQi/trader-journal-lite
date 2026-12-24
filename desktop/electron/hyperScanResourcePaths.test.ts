/** @vitest-environment node */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  HYPERSCAN_GUEST_PRELOAD,
  JOURNAL_BRIDGE_PRELOAD,
  resolveDistElectronDir,
  tryResolveDistElectronPreload,
} from './hyperScanResourcePaths.ts';

const tmpRoots: string[] = [];

afterEach(() => {
  for (const root of tmpRoots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

function mkAsarLayout() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-asar-'));
  tmpRoots.push(root);
  const dist = path.join(root, 'app.asar', 'dist-electron');
  fs.mkdirSync(dist, { recursive: true });
  fs.writeFileSync(path.join(dist, 'main.cjs'), '// main\n');
  fs.writeFileSync(path.join(dist, JOURNAL_BRIDGE_PRELOAD), '// bridge\n');
  fs.writeFileSync(path.join(dist, HYPERSCAN_GUEST_PRELOAD), '// guest\n');
  return { root, dist, appPath: path.join(root, 'app.asar') };
}

describe('hyperScanResourcePaths', () => {
  it('resolves preloads from app.asar/dist-electron, not beside exe', () => {
    const { appPath, dist } = mkAsarLayout();
    const programs = path.join(path.dirname(appPath), 'Programs', 'Trader Journal');
    fs.mkdirSync(programs, { recursive: true });

    const resolved = resolveDistElectronDir(
      {
        mainDirname: programs,
        packagedAppPath: appPath,
        devDistElectronDir: null,
      },
      fs,
    );
    expect(resolved).toBe(dist);
    expect(tryResolveDistElectronPreload(resolved, JOURNAL_BRIDGE_PRELOAD)).toContain(
      JOURNAL_BRIDGE_PRELOAD,
    );
  });

  it('returns null when preload file is missing (no throw)', () => {
    const { dist } = mkAsarLayout();
    fs.unlinkSync(path.join(dist, HYPERSCAN_GUEST_PRELOAD));
    expect(tryResolveDistElectronPreload(dist, HYPERSCAN_GUEST_PRELOAD)).toBeNull();
  });

  it('uses directory beside main.cjs when bundled', () => {
    const { dist } = mkAsarLayout();
    const resolved = resolveDistElectronDir({ mainDirname: dist, packagedAppPath: null }, fs);
    expect(resolved).toBe(dist);
  });
});
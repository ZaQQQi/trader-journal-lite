import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createDeployBackup,
  formatDeployBackupName,
  hashFile,
  hashDeployAsarBundle,
  shouldRepackInstalledAsar,
  latestDeployBackup,
  listDeployBackupDirs,
  parseDeployBackupTimeMs,
  parseDeployBackupVersion,
  planDryRun,
  planPruneDeployBackups,
  pruneDeployBackups,
  rotatePreDeployBackups,
  replaceWithRollback,
  restoreDeployBackup,
  selectPidsByExePath,
  startInstalledApp,
} from './deploySafeLib.mjs';

const tmpRoots: string[] = [];

function mkTmp(label: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `tj-deploy-${label}-`));
  tmpRoots.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tmpRoots.splice(0)) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
});

describe('selectPidsByExePath', () => {
  const exe = String.raw`C:\Users\Example\AppData\Local\Programs\Trader Journal Lite\Trader Journal Lite.exe`;

  it('selects only the installed exe path (ignores foreign processes)', () => {
    const pids = selectPidsByExePath(exe, [
      { pid: 100, executablePath: String.raw`C:\Windows\System32\node.exe` },
      { pid: 200, executablePath: String.raw`C:\Other\Trader Journal.exe` },
      { pid: 300, executablePath: exe },
      { pid: 301, executablePath: exe.toLowerCase() },
      { pid: 400, executablePath: String.raw`C:\Users\Example\AppData\Local\Programs\Trader Journal Lite\Uninstall.exe` },
    ]);
    expect(pids.sort()).toEqual([300, 301]);
  });

  it('returns empty when nothing matches', () => {
    expect(
      selectPidsByExePath(exe, [{ pid: 1, executablePath: String.raw`D:\dev\electron.exe` }]),
    ).toEqual([]);
  });
});

describe('deploy backup naming / time sort', () => {
  it('formatDeployBackupName uses pre-deploy-<ver>-YYYYMMDD-HHMMSS', () => {
    const name = formatDeployBackupName('3.4.3', new Date(2026, 9, 31, 3, 14, 5));
    expect(name).toBe('pre-deploy-3.4.3-20261031-031405');
  });

  it('parses version from pre-deploy and z-rollback names', () => {
    expect(parseDeployBackupVersion('pre-deploy-3.4.2-20261029-212124')).toBe('3.4.2');
    expect(parseDeployBackupVersion('z-rollback-3.4.0-F2B59507')).toBe('3.4.0');
    expect(parseDeployBackupVersion('2026-10-31T03-09-36')).toBeNull();
  });

  it('sorts ISO / pre-deploy / z-rollback by time, not alphabet', () => {
    const root = mkTmp('sort');
    const backups = path.join(root, 'deploy-backups');
    // Lexicographic order would put ISO first, then pre-deploy, then z-rollback.
    // Time order (oldest → newest): z-rollback (mtime old), ISO mid, pre-deploy newest.
    const zName = 'z-rollback-3.4.0-F2B59507';
    const isoName = '2026-10-30T12-00-00';
    const preName = 'pre-deploy-3.4.3-20261031-031000';
    for (const name of [preName, isoName, zName]) {
      fs.mkdirSync(path.join(backups, name), { recursive: true });
    }
    const zPath = path.join(backups, zName);
    const old = new Date('2026-10-01T10:00:00').getTime();
    fs.utimesSync(zPath, old / 1000, old / 1000);

    expect(parseDeployBackupTimeMs(isoName, { backupsRoot: backups })).toBe(
      new Date(2026, 9, 30, 12, 0, 0).getTime(),
    );
    expect(parseDeployBackupTimeMs(preName, { backupsRoot: backups })).toBe(
      new Date(2026, 9, 31, 3, 10, 0).getTime(),
    );

    const ordered = listDeployBackupDirs(backups).map((p) => path.basename(p));
    expect(ordered).toEqual([zName, isoName, preName]);
    expect(path.basename(latestDeployBackup(backups)!)).toBe(preName);
  });
});

describe('deploy backup / rollback', () => {
  it('rolls back when apply() fails after backup', () => {
    const root = mkTmp('rb');
    const resources = path.join(root, 'resources');
    const backups = path.join(root, 'deploy-backups');
    fs.mkdirSync(resources, { recursive: true });
    fs.writeFileSync(path.join(resources, 'app.asar'), 'ORIGINAL-ASAR');
    fs.writeFileSync(path.join(resources, '.deploy-main.sha256'), 'abc\n');
    fs.mkdirSync(path.join(resources, 'app.asar.unpacked'), { recursive: true });
    fs.writeFileSync(path.join(resources, 'app.asar.unpacked', 'x.node'), 'native');

    const backupDir = createDeployBackup(resources, backups, {
      version: '3.4.3',
      stamp: '20260101-000000',
      localAppData: path.join(root, 'LocalApp'),
    });
    expect(path.basename(backupDir)).toBe('pre-deploy-3.4.3-20260101-000000');
    expect(fs.existsSync(path.join(backupDir, 'app.asar'))).toBe(true);

    expect(() =>
      replaceWithRollback({
        resourcesDir: resources,
        backupDir,
        apply: () => {
          fs.writeFileSync(path.join(resources, 'app.asar'), 'PARTIAL');
          throw new Error('simulated copy failure');
        },
      }),
    ).toThrow(/Restored previous install/);

    expect(fs.readFileSync(path.join(resources, 'app.asar'), 'utf8')).toBe('ORIGINAL-ASAR');
    expect(fs.readFileSync(path.join(resources, '.deploy-main.sha256'), 'utf8')).toBe('abc\n');
    expect(fs.readFileSync(path.join(resources, 'app.asar.unpacked', 'x.node'), 'utf8')).toBe(
      'native',
    );
  });

  it('createDeployBackup never deletes existing backups (no auto-prune)', () => {
    const root = mkTmp('noprune');
    const resources = path.join(root, 'resources');
    const backups = path.join(root, 'deploy-backups');
    fs.mkdirSync(resources, { recursive: true });
    fs.writeFileSync(path.join(resources, 'app.asar'), 'ASAR');

    // Seed more than the old keep=3, including names that used to sort/prune badly.
    const seeded = [
      'z-rollback-3.4.0-F2B59507',
      'pre-deploy-3.4.1-20261029-212124',
      'pre-deploy-3.4.0-20261029-205107',
      '2026-10-28T10-00-00',
      'pre-deploy-3.4.2-20261030-200000',
    ];
    for (const name of seeded) {
      fs.mkdirSync(path.join(backups, name), { recursive: true });
      fs.writeFileSync(path.join(backups, name, 'marker.txt'), name);
    }

    createDeployBackup(resources, backups, {
      version: '3.4.3',
      stamp: '20261031-031500',
      localAppData: path.join(root, 'LocalApp'),
    });

    const names = fs.readdirSync(backups).sort();
    expect(names).toEqual(
      expect.arrayContaining([...seeded, 'pre-deploy-3.4.3-20261031-031500']),
    );
    expect(names).toHaveLength(seeded.length + 1);
    for (const name of seeded) {
      expect(fs.readFileSync(path.join(backups, name, 'marker.txt'), 'utf8')).toBe(name);
    }
  });

  it('dry-run plan does not mutate files (hashes unchanged)', () => {
    const root = mkTmp('dry');
    const resources = path.join(root, 'resources');
    const backups = path.join(root, 'deploy-backups');
    const localApp = path.join(root, 'Local');
    fs.mkdirSync(resources, { recursive: true });
    fs.writeFileSync(path.join(resources, 'app.asar'), 'ASAR-BYTES');
    const before = hashFile(path.join(resources, 'app.asar'));

    const exe = path.join(localApp, 'Programs', 'Trader Journal Lite', 'Trader Journal Lite.exe');
    const plan = planDryRun({
      exePath: exe,
      resourcesDir: resources,
      backupsRoot: backups,
      tokenFile: path.join(root, '.api-token'),
      listProcesses: () => [
        { pid: 9, executablePath: String.raw`C:\Windows\notepad.exe` },
        { pid: 42, executablePath: exe },
      ],
    });

    expect(plan.dryRun).toBe(true);
    expect(plan.softStop.pids).toEqual([42]);
    expect(plan.backup.artifacts).toContain('app.asar');
    expect(plan.backup.prune).toBe(false);
    expect(plan.backup.wouldCopyInto).toMatch(/pre-deploy-/);
    expect(hashFile(path.join(resources, 'app.asar'))).toBe(before);
    expect(fs.existsSync(backups)).toBe(false);
    expect(fs.readdirSync(resources)).toEqual(['app.asar']);
  });

  it('restoreDeployBackup restores asar from latest copy', () => {
    const root = mkTmp('restore');
    const resources = path.join(root, 'resources');
    const backups = path.join(root, 'deploy-backups');
    fs.mkdirSync(resources, { recursive: true });
    fs.writeFileSync(path.join(resources, 'app.asar'), 'V1');
    const backupDir = createDeployBackup(resources, backups, {
      version: '3.4.3',
      stamp: '20260202-120000',
      localAppData: path.join(root, 'LocalApp'),
    });
    fs.writeFileSync(path.join(resources, 'app.asar'), 'V2-BROKEN');
    restoreDeployBackup(backupDir, resources, { localAppData: path.join(root, 'LocalApp') });
    expect(fs.readFileSync(path.join(resources, 'app.asar'), 'utf8')).toBe('V1');
  });

  it('create/restore backup includes vendor-dist and profiles-Partitions', () => {
    const root = mkTmp('extra');
    const resources = path.join(root, 'resources');
    const backups = path.join(root, 'deploy-backups');
    const localApp = path.join(root, 'LocalApp');
    const partitions = path.join(localApp, 'TraderJournal', 'profiles', 'Partitions', 'trader-journal');
    const vendorDist = path.join(resources, 'vendor', 'dist');
    fs.mkdirSync(partitions, { recursive: true });
    fs.mkdirSync(vendorDist, { recursive: true });
    fs.writeFileSync(path.join(resources, 'app.asar'), 'ASAR1');
    fs.writeFileSync(path.join(vendorDist, 'index.html'), 'UI-V1');
    fs.writeFileSync(path.join(partitions, 'CURRENT'), 'LEVEL-V1');

    const backupDir = createDeployBackup(resources, backups, {
      version: '3.4.3',
      stamp: '20260303-000000',
      localAppData: localApp,
    });
    expect(fs.existsSync(path.join(backupDir, 'vendor-dist', 'index.html'))).toBe(true);
    expect(fs.existsSync(path.join(backupDir, 'profiles-Partitions', 'trader-journal', 'CURRENT'))).toBe(
      true,
    );

    fs.writeFileSync(path.join(vendorDist, 'index.html'), 'UI-BROKEN');
    fs.writeFileSync(path.join(partitions, 'CURRENT'), 'LEVEL-BROKEN');
    restoreDeployBackup(backupDir, resources, { localAppData: localApp });
    expect(fs.readFileSync(path.join(vendorDist, 'index.html'), 'utf8')).toBe('UI-V1');
    expect(fs.readFileSync(path.join(partitions, 'CURRENT'), 'utf8')).toBe('LEVEL-V1');
  });
});

describe('rotatePreDeployBackups', () => {
  function seed(backups: string, names: string[]) {
    for (const name of names) {
      fs.mkdirSync(path.join(backups, name), { recursive: true });
    }
  }

  it('keeps 3 newest pre-deploy folders and ignores other directories', () => {
    const root = mkTmp('rotate-pre');
    const backups = path.join(root, 'deploy-backups');
    seed(backups, [
      'pre-deploy-3.4.0-20260101-000000',
      'pre-deploy-3.4.1-20260201-000000',
      'pre-deploy-3.4.2-20260301-000000',
      'pre-deploy-3.4.3-20260401-000000',
      'pre-deploy-3.4.4-20260501-000000',
      'z-rollback-3.4.0-legacy',
    ]);
    const result = rotatePreDeployBackups(backups, { keep: 3 });
    expect(result.deleted).toHaveLength(2);
    expect(result.kept.map((p) => path.basename(p))).toEqual([
      'pre-deploy-3.4.4-20260501-000000',
      'pre-deploy-3.4.3-20260401-000000',
      'pre-deploy-3.4.2-20260301-000000',
    ]);
    expect(fs.readdirSync(backups).sort()).toEqual([
      'pre-deploy-3.4.2-20260301-000000',
      'pre-deploy-3.4.3-20260401-000000',
      'pre-deploy-3.4.4-20260501-000000',
      'z-rollback-3.4.0-legacy',
    ]);
  });
});

describe('desktop:backups:prune planning', () => {
  function seed(backups: string, names: string[]) {
    for (const name of names) {
      fs.mkdirSync(path.join(backups, name), { recursive: true });
    }
  }

  it('without confirm deletes nothing', () => {
    const root = mkTmp('prune-dry');
    const backups = path.join(root, 'deploy-backups');
    seed(backups, [
      'pre-deploy-3.4.0-20260101-000000',
      'pre-deploy-3.4.1-20260201-000000',
      'pre-deploy-3.4.2-20260301-000000',
      'pre-deploy-3.4.3-20260401-000000',
    ]);
    const result = pruneDeployBackups(backups, {
      keep: 1,
      currentVersion: '9.9.9',
      confirm: false,
    });
    expect(result.dryRun).toBe(true);
    expect(result.deleted).toEqual([]);
    expect(fs.readdirSync(backups)).toHaveLength(4);
    expect(result.plan.toDelete.map((p) => path.basename(p))).toEqual([
      'pre-deploy-3.4.0-20260101-000000',
      'pre-deploy-3.4.1-20260201-000000',
      'pre-deploy-3.4.2-20260301-000000',
    ]);
  });

  it('never deletes newest or current-version backups', () => {
    const root = mkTmp('prune-protect');
    const backups = path.join(root, 'deploy-backups');
    seed(backups, [
      'pre-deploy-3.4.0-20260101-000000',
      'pre-deploy-3.4.3-20260201-000000', // current version, older
      'pre-deploy-3.4.1-20260301-000000',
      'pre-deploy-3.4.3-20260401-000000', // newest + current
    ]);
    const plan = planPruneDeployBackups(backups, { keep: 1, currentVersion: '3.4.3' });
    const deleteNames = plan.toDelete.map((p) => path.basename(p)).sort();
    expect(deleteNames).toEqual([
      'pre-deploy-3.4.0-20260101-000000',
      'pre-deploy-3.4.1-20260301-000000',
    ]);
    expect(plan.protected.map((p) => path.basename(p)).sort()).toEqual([
      'pre-deploy-3.4.3-20260201-000000',
      'pre-deploy-3.4.3-20260401-000000',
    ]);
    expect(plan.remaining).toHaveLength(2);

    const result = pruneDeployBackups(backups, {
      keep: 1,
      currentVersion: '3.4.3',
      confirm: true,
    });
    expect(result.dryRun).toBe(false);
    expect(result.deleted).toHaveLength(2);
    expect(fs.readdirSync(backups).sort()).toEqual([
      'pre-deploy-3.4.3-20260201-000000',
      'pre-deploy-3.4.3-20260401-000000',
    ]);
  });
});

describe('hashDeployAsarBundle', () => {
  it('changes when only a preload file changes', () => {
    const root = mkTmp('asar-hash');
    const dist = path.join(root, 'dist-electron');
    fs.mkdirSync(dist, { recursive: true });
  const writeAll = (guestBody: string) => {
      fs.writeFileSync(path.join(dist, 'main.cjs'), 'main-v1\n');
      fs.writeFileSync(path.join(dist, 'journal-bridge-preload.cjs'), 'bridge\n');
      fs.writeFileSync(path.join(dist, 'hyperscan-guest-preload.cjs'), guestBody);
    };
    writeAll('guest-a\n');
    const before = hashDeployAsarBundle(root);
    writeAll('guest-b\n');
    const after = hashDeployAsarBundle(root);
    expect(before).not.toBe(after);
  });
});

describe('shouldRepackInstalledAsar', () => {
  it('repacks when stamp differs or only preload hash would change', () => {
    expect(
      shouldRepackInstalledAsar({
        skipAsar: false,
        nextBundleHash: 'abc',
        installedStamp: 'abc',
      }),
    ).toBe(false);
    expect(
      shouldRepackInstalledAsar({
        skipAsar: false,
        nextBundleHash: 'abc',
        installedStamp: 'old-main-only-hash',
      }),
    ).toBe(true);
    expect(
      shouldRepackInstalledAsar({
        skipAsar: true,
        nextBundleHash: 'abc',
        installedStamp: '',
      }),
    ).toBe(false);
  });
});

describe('startInstalledApp', () => {
  it('does not directly spawn exe when explorer.exe succeeds on Windows', () => {
    const root = mkTmp('start-explorer-success');
    const exe = path.join(root, 'Trader Journal.exe');
    fs.writeFileSync(exe, 'fake');
    const calls: Array<{ command: string; args: string[] }> = [];
    startInstalledApp(exe, {
      platform: 'win32',
      mode: 'explorer',
      spawnImpl: (command: string, args: string[]) => {
        calls.push({ command, args });
        return { unref: () => undefined };
      },
    });
    expect(calls).toEqual([{ command: 'explorer.exe', args: [exe] }]);
  });
  it('uses explorer.exe on Windows and falls back to direct spawn', () => {
    const root = mkTmp('start');
    const exe = path.join(root, 'Trader Journal.exe');
    fs.writeFileSync(exe, 'fake');
    const calls: Array<{ command: string; args: string[]; options: object }> = [];
    const spawnImpl = (command: string, args: string[], options: object) => {
      calls.push({ command, args, options });
      if (command === 'explorer.exe') throw new Error('explorer failed');
      return { unref: () => undefined };
    };

    startInstalledApp(exe, { spawnImpl, platform: 'win32', mode: 'explorer' });
    expect(calls[0]).toMatchObject({
      command: 'explorer.exe',
      args: [exe],
      options: expect.objectContaining({ detached: true }),
    });
    expect(calls[1]?.command).toBe(exe);

    calls.length = 0;
    startInstalledApp(exe, { spawnImpl: (command, args, options) => {
      calls.push({ command, args, options });
      return { unref: () => undefined };
    }, platform: 'linux', mode: 'explorer' });
    expect(calls[0]?.command).toBe(exe);
  });

  it('uses direct spawn for mode spawn and rejects missing exe', () => {
    const root = mkTmp('start-direct');
    const exe = path.join(root, 'missing.exe');
    expect(() => startInstalledApp(exe, { spawnImpl: () => ({}), platform: 'win32', mode: 'spawn' }))
      .toThrow(/cannot start — missing/);
  });
});

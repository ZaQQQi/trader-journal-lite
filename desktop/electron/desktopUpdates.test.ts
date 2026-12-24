import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createDesktopUpdater,
  readUpdateSettings,
  writeUpdateSettings,
  type AutoUpdaterLike,
} from './desktopUpdates.ts';

function mockUpdater(): AutoUpdaterLike {
  const ee = new EventEmitter() as AutoUpdaterLike;
  ee.autoDownload = true;
  ee.autoInstallOnAppQuit = true;
  ee.setFeedURL = vi.fn();
  ee.checkForUpdates = vi.fn(async () => {
    ee.emit('checking-for-update');
    ee.emit('update-available', { version: '3.4.0' });
    return { updateInfo: { version: '3.4.0' } };
  });
  ee.downloadUpdate = vi.fn(async () => {
    ee.emit('download-progress', { percent: 42 });
    ee.emit('update-downloaded', { version: '3.4.0' });
  });
  ee.quitAndInstall = vi.fn();
  return ee;
}

describe('desktopUpdates settings', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-upd-settings-'));

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('defaults checkEnabled to true', () => {
    expect(readUpdateSettings(path.join(tmp, 'missing.json')).checkEnabled).toBe(true);
  });

  it('persists checkEnabled', () => {
    const file = path.join(tmp, 'desktop-updates.json');
    writeUpdateSettings(file, { checkEnabled: false });
    expect(readUpdateSettings(file).checkEnabled).toBe(false);
  });
});

describe('createDesktopUpdater', () => {
  it('stays disabled when updaterAllowed is false', async () => {
    const autoUpdater = mockUpdater();
    const ctrl = createDesktopUpdater({
      autoUpdater,
      currentVersion: '3.3.0',
      updaterAllowed: false,
      settingsPath: path.join(os.tmpdir(), 'tj-upd-disabled.json'),
      backupBeforeInstall: () => null,
    });
    expect(ctrl.getState().status).toBe('disabled');
    expect(ctrl.getState().updaterActive).toBe(false);
    await ctrl.checkNow();
    expect(autoUpdater.checkForUpdates).not.toHaveBeenCalled();
  });

  it('checks → available → download → downloaded → install with backup', async () => {
    const autoUpdater = mockUpdater();
    const settingsPath = path.join(os.tmpdir(), `tj-upd-${Date.now()}.json`);
    writeUpdateSettings(settingsPath, { checkEnabled: true });
    const backup = vi.fn(() => 'C:\\tmp\\backup-stamp');
    const ctrl = createDesktopUpdater({
      autoUpdater,
      currentVersion: '3.3.0',
      updaterAllowed: true,
      settingsPath,
      backupBeforeInstall: backup,
      intervalMs: 60_000,
    });

    expect(autoUpdater.autoDownload).toBe(false);
    expect(autoUpdater.autoInstallOnAppQuit).toBe(false);
    expect(autoUpdater.setFeedURL).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'github',
        owner: 'trader-journal-lite',
        repo: 'desktop-releases',
      }),
    );

    const checked = await ctrl.checkNow();
    expect(checked.status).toBe('available');
    expect(checked.availableVersion).toBe('3.4.0');

    const downloaded = await ctrl.download();
    expect(downloaded.status).toBe('downloaded');
    expect(autoUpdater.downloadUpdate).toHaveBeenCalled();

    await ctrl.install();
    expect(backup).toHaveBeenCalledTimes(1);
    expect(autoUpdater.quitAndInstall).toHaveBeenCalled();
    expect(ctrl.getState().backupPath).toBe('C:\\tmp\\backup-stamp');

    ctrl.stop();
    try {
      fs.unlinkSync(settingsPath);
    } catch {
      /* ignore */
    }
  });

  it('skips check when setting is off', async () => {
    const autoUpdater = mockUpdater();
    const settingsPath = path.join(os.tmpdir(), `tj-upd-off-${Date.now()}.json`);
    writeUpdateSettings(settingsPath, { checkEnabled: false });
    const ctrl = createDesktopUpdater({
      autoUpdater,
      currentVersion: '3.3.0',
      updaterAllowed: true,
      settingsPath,
      backupBeforeInstall: () => 'x',
    });
    await ctrl.checkNow();
    expect(autoUpdater.checkForUpdates).not.toHaveBeenCalled();
    expect(ctrl.getState().checkEnabled).toBe(false);
    ctrl.stop();
    try {
      fs.unlinkSync(settingsPath);
    } catch {
      /* ignore */
    }
  });

  it('logs network errors without throwing', async () => {
    const autoUpdater = mockUpdater();
    autoUpdater.checkForUpdates = vi.fn(async () => {
      throw new Error('ENOTFOUND github.com');
    });
    const log = vi.fn();
    const settingsPath = path.join(os.tmpdir(), `tj-upd-err-${Date.now()}.json`);
    writeUpdateSettings(settingsPath, { checkEnabled: true });
    const ctrl = createDesktopUpdater({
      autoUpdater,
      currentVersion: '3.3.0',
      updaterAllowed: true,
      settingsPath,
      backupBeforeInstall: () => 'x',
      log,
    });
    await expect(ctrl.checkNow()).resolves.toMatchObject({ status: 'error' });
    expect(log).toHaveBeenCalled();
    ctrl.stop();
    try {
      fs.unlinkSync(settingsPath);
    } catch {
      /* ignore */
    }
  });

  it('refuses install without successful backup', async () => {
    const autoUpdater = mockUpdater();
    const settingsPath = path.join(os.tmpdir(), `tj-upd-bak-${Date.now()}.json`);
    writeUpdateSettings(settingsPath, { checkEnabled: true });
    const ctrl = createDesktopUpdater({
      autoUpdater,
      currentVersion: '3.3.0',
      updaterAllowed: true,
      settingsPath,
      backupBeforeInstall: () => null,
    });
    await ctrl.checkNow();
    await ctrl.download();
    const result = await ctrl.install();
    expect(result.status).toBe('error');
    expect(autoUpdater.quitAndInstall).not.toHaveBeenCalled();
    ctrl.stop();
    try {
      fs.unlinkSync(settingsPath);
    } catch {
      /* ignore */
    }
  });
});

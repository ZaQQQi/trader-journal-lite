/** @vitest-environment node */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  applyDesktopDataEnvDefaults,
  getApiTokenFilePath,
  getProfileVaultDir,
  getProjectDataDir,
  getProfilesDir,
  getTraderJournalAppDir,
  isDesktopAppDataMode,
} from './appDataPaths.ts';

const ORIGINAL_ENV = {
  TJ_APP_DIR: process.env.TJ_APP_DIR,
  TJ_TOKEN_FILE: process.env.TJ_TOKEN_FILE,
  LOCALAPPDATA: process.env.LOCALAPPDATA,
};

afterEach(() => {
  for (const [key, value] of Object.entries(ORIGINAL_ENV)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe('appDataPaths env (P1-3)', () => {
  it('defaults to repo data/ and LOCALAPPDATA TraderJournal without TJ_APP_DIR', () => {
    delete process.env.TJ_APP_DIR;
    delete process.env.TJ_TOKEN_FILE;

    expect(isDesktopAppDataMode()).toBe(false);
    expect(getProjectDataDir().replace(/\\/g, '/')).toMatch(/\/data$/);
    expect(getProfilesDir()).toBe(path.join(getProjectDataDir(), 'profiles'));
    expect(getProfileVaultDir()).toBe(getProfilesDir());
    expect(getApiTokenFilePath()).toBe(path.join(getProjectDataDir(), '.api-token'));

    const base = process.env.LOCALAPPDATA || process.env.APPDATA || os.homedir();
    expect(getTraderJournalAppDir()).toBe(path.join(base, 'TraderJournalLite'));
  });

  it('reads TJ_APP_DIR / TJ_TOKEN_FILE for desktop layout', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-appdata-'));
    const appDir = path.join(tmp, 'TraderJournal');
    const token = path.join(appDir, 'custom.token');
    process.env.TJ_APP_DIR = appDir;
    process.env.TJ_TOKEN_FILE = token;

    expect(isDesktopAppDataMode()).toBe(true);
    expect(getTraderJournalAppDir()).toBe(path.resolve(appDir));
    expect(getProjectDataDir()).toBe(path.join(path.resolve(appDir), 'app-data'));
    expect(getProfilesDir()).toBe(path.join(path.resolve(appDir), 'profiles'));
    expect(getProfileVaultDir()).toBe(getProfilesDir());
    expect(getApiTokenFilePath()).toBe(path.resolve(token));
  });

  it('applyDesktopDataEnvDefaults fills historical desktop paths', () => {
    delete process.env.TJ_APP_DIR;
    delete process.env.TJ_TOKEN_FILE;
    const base = path.join(os.tmpdir(), 'LocalAppDataFake');
    process.env.LOCALAPPDATA = base;

    applyDesktopDataEnvDefaults();

    expect(process.env.TJ_APP_DIR).toBe(path.join(base, 'TraderJournalLite'));
    expect(process.env.TJ_TOKEN_FILE).toBe(path.join(base, 'TraderJournalLite', '.api-token'));
    expect(getProjectDataDir()).toBe(path.join(base, 'TraderJournalLite', 'app-data'));
  });
});

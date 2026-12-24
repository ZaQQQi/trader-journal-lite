import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  assertSmokeRootNotLiveAppData,
  repairAppDataPrimaries,
  resolveLiveAppDataDir,
} from './smokeLivePathGuard.mjs';

const fixtures: string[] = [];

afterEach(() => {
  for (const dir of fixtures.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('smokeLivePathGuard', () => {
  it('rejects TJ_APP_DIR equal to live TraderJournal', () => {
    const fakeLocal = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-fake-local-'));
    fixtures.push(fakeLocal);
    const live = path.join(fakeLocal, 'TraderJournal');
    fs.mkdirSync(path.join(live, 'app-data'), { recursive: true });
    expect(() => assertSmokeRootNotLiveAppData(live, fakeLocal)).toThrow(/Refusing smoke/);
    expect(() =>
      assertSmokeRootNotLiveAppData(path.join(live, 'app-data'), fakeLocal),
    ).toThrow(/Refusing smoke/);
  });

  it('allows temp smoke roots', () => {
    const smoke = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-smoke-'));
    fixtures.push(smoke);
    const fakeLocal = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-fake-local-'));
    fixtures.push(fakeLocal);
    expect(assertSmokeRootNotLiveAppData(smoke, fakeLocal)).toBe(true);
    expect(resolveLiveAppDataDir(fakeLocal)).toContain('app-data');
  });

  it('repairs missing primary from .bak1', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-repair-'));
    fixtures.push(dir);
    fs.writeFileSync(path.join(dir, 'telegram-bots.json.bak1'), '[]\n');
    expect(fs.existsSync(path.join(dir, 'telegram-bots.json'))).toBe(false);
    const restored = repairAppDataPrimaries(dir);
    expect(restored).toContain('telegram-bots.json');
    expect(fs.readFileSync(path.join(dir, 'telegram-bots.json'), 'utf8')).toBe('[]\n');
  });
});

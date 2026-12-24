/** @vitest-environment node */
import path from 'node:path';
import os from 'node:os';
import { describe, expect, it } from 'vitest';
import { shouldSkipBackupEntry, shouldSkipBackupFile, SKIP_BACKUP_FILENAMES } from './emergencyBackup.ts';

describe('emergency ZIP skip rules', () => {
  it('skips nested emergency zips and installer files', () => {
    const root = path.join(os.tmpdir(), 'tj-skip-emergency');
    expect(shouldSkipBackupEntry('ChromeProfile')).toBe(true);
    expect(
      shouldSkipBackupFile(
        path.join(root, 'trader-journal-emergency-latest.zip'),
        'trader-journal-emergency-latest.zip',
        100,
        [],
      ),
    ).toBe(true);
    expect(
      shouldSkipBackupFile(
        path.join(root, 'trader-journal-emergency-latest.tjbak'),
        'trader-journal-emergency-latest.tjbak',
        100,
        [],
      ),
    ).toBe(true);
    expect(shouldSkipBackupFile(path.join(root, 'Setup.exe'), 'Setup.exe', 100, [])).toBe(true);
  });

  it('skips files already inside the destination backup folder', () => {
    const dest = path.join(os.tmpdir(), 'tj-skip-dest');
    const nested = path.join(dest, 'old.json');
    expect(shouldSkipBackupFile(nested, 'old.json', 10, [dest])).toBe(true);
  });

  it('skips hyperscan desktop credential file', () => {
    expect(SKIP_BACKUP_FILENAMES.has('hyperscan-credentials.enc')).toBe(true);
    expect(
      shouldSkipBackupFile(
        path.join(os.tmpdir(), 'profiles', 'hyperscan-credentials.enc'),
        'hyperscan-credentials.enc',
        200,
        [],
      ),
    ).toBe(true);
  });

  it('keeps ordinary JSON under the size cap', () => {
    expect(
      shouldSkipBackupFile(path.join(os.tmpdir(), 'tj-data', 'trades.json'), 'trades.json', 1024, []),
    ).toBe(false);
  });
});

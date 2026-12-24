/** @vitest-environment node */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-profile-vault-'));

vi.mock('./appDataPaths.ts', () => ({
  getProfileVaultDir: () => path.join(tmpRoot, 'profiles'),
  getProfileVaultFilePath: () => path.join(tmpRoot, 'profiles', 'profile-vault.json'),
  getProjectDataDir: () => path.join(tmpRoot, 'data'),
  getTraderJournalAppDir: () => tmpRoot,
  getApiTokenFilePath: () => path.join(tmpRoot, 'data', '.api-token'),
}));

import {
  emptyProfileVaultEnvelope,
  readProfileVaultFromDisk,
  wipeProfileVaultFiles,
  writeProfileVaultToDisk,
} from './profileVaultDisk.ts';
import { generationBackupPath } from './atomicFile.ts';

describe('profileVaultDisk', () => {
  beforeEach(() => {
    wipeProfileVaultFiles();
  });

  afterEach(() => {
    wipeProfileVaultFiles();
  });

  it('writes and reads envelope atomically', () => {
    const envelope = emptyProfileVaultEnvelope('2026-01-01T00:00:00.000Z');
    envelope.index.profiles = [
      { id: 'p1', username: 'di', email: 'a@b.c', createdAt: '2026-01-01T00:00:00.000Z' },
    ];
    envelope.records.p1 = {
      schema: 2,
      id: 'p1',
      vault: { iv: 'aa', data: 'bb' },
    };
    writeProfileVaultToDisk(envelope);
    const { envelope: loaded, source } = readProfileVaultFromDisk();
    expect(source).toBe('primary');
    expect(loaded.index.profiles[0]?.username).toBe('di');
    expect((loaded.records.p1 as { vault: { data: string } }).vault.data).toBe('bb');
  });

  it('falls back to .bak1 when primary JSON is corrupt', () => {
    const envelope = emptyProfileVaultEnvelope('2026-02-01T00:00:00.000Z');
    envelope.index.profiles = [
      { id: 'p2', username: 'ok', email: '', createdAt: '2026-02-01T00:00:00.000Z' },
    ];
    envelope.records.p2 = { schema: 2, id: 'p2', vault: { iv: '1', data: 'cipher' } };
    writeProfileVaultToDisk(envelope);

    const filePath = path.join(tmpRoot, 'profiles', 'profile-vault.json');
    // Second write creates .bak1 of the first; then corrupt primary.
    writeProfileVaultToDisk({
      ...envelope,
      updatedAt: '2026-02-02T00:00:00.000Z',
      index: {
        ...envelope.index,
        profiles: [{ id: 'p2', username: 'newer', email: '', createdAt: '2026-02-01T00:00:00.000Z' }],
      },
    });
    expect(fs.existsSync(generationBackupPath(filePath, 1))).toBe(true);
    fs.writeFileSync(filePath, '{not-json', 'utf8');

    const { envelope: loaded, source } = readProfileVaultFromDisk();
    expect(source).toBe('bak1');
    expect(loaded.index.profiles[0]?.username).toBe('ok');
  });
});

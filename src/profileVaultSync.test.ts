import { beforeEach, describe, expect, it } from 'vitest';
import {
  PROFILE_VAULT_DISK_META_KEY,
  applyEnvelopeToLocalStorage,
  collectEnvelopeFromLocalStorage,
  hydrateProfileVault,
  type ProfileVaultEnvelope,
} from '@/profileVaultSync';
import { LEGACY_PROFILE_STORAGE_KEY, PROFILES_INDEX_KEY } from '@/profileVaultKeys';

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return [...map.keys()][index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

function sampleEnvelope(updatedAt: string, username = 'di'): ProfileVaultEnvelope {
  return {
    schema: 1,
    updatedAt,
    index: {
      schema: 1,
      lastProfileId: 'pid-1',
      updatedAt,
      profiles: [
        { id: 'pid-1', username, email: 'a@b.c', createdAt: '2026-01-01T00:00:00.000Z' },
      ],
    },
    records: {
      'pid-1': {
        schema: 2,
        id: 'pid-1',
        username,
        email: 'a@b.c',
        createdAt: '2026-01-01T00:00:00.000Z',
        passwordSalt: 's',
        passwordVerifier: 'v',
        recoverySalt: 'rs',
        recoveryVerifier: 'rv',
        passwordWrap: { iv: 'i', data: 'd' },
        recoveryWrap: { iv: 'i2', data: 'd2' },
        vault: { iv: 'vi', data: 'encrypted-vault-blob' },
      },
    },
  };
}

describe('profileVaultSync hydrate', () => {
  let storage: Storage;

  beforeEach(() => {
    storage = memoryStorage();
  });

  it('migrates localStorage vault to disk on first run', async () => {
    const local = sampleEnvelope('2026-03-01T00:00:00.000Z');
    applyEnvelopeToLocalStorage(local, storage);
    storage.removeItem(PROFILE_VAULT_DISK_META_KEY);

    let written: ProfileVaultEnvelope | undefined;
    const result = await hydrateProfileVault({
      storage,
      fetchDisk: async () => written ?? null,
      writeDisk: async (env) => {
        written = env;
        return true;
      },
      log: () => {},
    });

    expect(result.action).toBe('migrated_ls_to_disk');
    expect(written?.records['pid-1']).toBeTruthy();
    expect(JSON.parse(storage.getItem(PROFILE_VAULT_DISK_META_KEY)!).migrated).toBe(true);
  });

  it('restores profiles from disk when localStorage was cleared', async () => {
    const disk = sampleEnvelope('2026-04-01T00:00:00.000Z', 'restored');
    storage.setItem(
      PROFILE_VAULT_DISK_META_KEY,
      JSON.stringify({ migrated: true, updatedAt: '2026-03-01T00:00:00.000Z' }),
    );

    const result = await hydrateProfileVault({
      storage,
      fetchDisk: async () => disk,
      writeDisk: async () => true,
      log: () => {},
    });

    expect(result.action).toBe('restored_disk_to_ls');
    const index = JSON.parse(storage.getItem(PROFILES_INDEX_KEY)!) as {
      profiles: { username: string }[];
    };
    expect(index.profiles[0]?.username).toBe('restored');
    expect(storage.getItem(`${LEGACY_PROFILE_STORAGE_KEY}:pid-1`)).toContain('encrypted-vault-blob');
  });

  it('prefers newer envelope when LS and disk diverge', async () => {
    applyEnvelopeToLocalStorage(sampleEnvelope('2026-05-01T10:00:00.000Z', 'local'), storage);
    storage.setItem(
      PROFILE_VAULT_DISK_META_KEY,
      JSON.stringify({ migrated: true, updatedAt: '2026-05-01T10:00:00.000Z' }),
    );
    const disk = sampleEnvelope('2026-05-01T12:00:00.000Z', 'disk-wins');

    const logs: string[] = [];
    const result = await hydrateProfileVault({
      storage,
      fetchDisk: async () => disk,
      writeDisk: async () => true,
      log: (m) => logs.push(m),
    });

    expect(result.action).toBe('prefer_disk');
    expect(logs.some((l) => l.includes('conflict'))).toBe(true);
    const index = JSON.parse(storage.getItem(PROFILES_INDEX_KEY)!) as {
      profiles: { username: string }[];
    };
    expect(index.profiles[0]?.username).toBe('disk-wins');
  });

  it('collectEnvelope keeps ciphertext vault blobs', () => {
    applyEnvelopeToLocalStorage(sampleEnvelope('2026-06-01T00:00:00.000Z'), storage);
    const collected = collectEnvelopeFromLocalStorage(storage, '2026-06-01T00:00:00.000Z');
    const rec = collected.records['pid-1'] as { vault: { data: string } };
    expect(rec.vault.data).toBe('encrypted-vault-blob');
  });
});

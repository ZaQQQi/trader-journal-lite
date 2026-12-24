/**
 * Sync encrypted profile vault between localStorage (cache) and disk via /api/profile-vault.
 * Decryption stays client-side after PIN/password (see profileVault.ts).
 */
import { apiGet, apiMutate } from '@/apiClient';
import {
  LEGACY_PROFILE_STORAGE_KEY,
  PROFILES_INDEX_KEY,
} from '@/profileVaultKeys';

export const PROFILE_VAULT_DISK_META_KEY = 'trade-journal:profile-vault-disk:v1';
export const PROFILE_VAULT_API_PATH = '/api/profile-vault';
export const PROFILE_VAULT_FILE_SCHEMA = 1;

export type ProfileVaultDiskMeta = {
  migrated: boolean;
  updatedAt: string;
};

export type ProfileVaultEnvelope = {
  schema: number;
  updatedAt: string;
  index: {
    schema: number;
    lastProfileId: string | null;
    profiles: Array<{
      id: string;
      username: string;
      email: string;
      createdAt: string;
    }>;
    updatedAt?: string;
  };
  records: Record<string, unknown>;
};

function profileStorageKey(id: string): string {
  return `${LEGACY_PROFILE_STORAGE_KEY}:${id}`;
}

export function isProfileVaultEnvelope(value: unknown): value is ProfileVaultEnvelope {
  if (!value || typeof value !== 'object') return false;
  const o = value as Record<string, unknown>;
  if (o.schema !== PROFILE_VAULT_FILE_SCHEMA) return false;
  if (typeof o.updatedAt !== 'string' || !o.updatedAt) return false;
  if (!o.index || typeof o.index !== 'object') return false;
  const index = o.index as Record<string, unknown>;
  if (!Array.isArray(index.profiles)) return false;
  if (!o.records || typeof o.records !== 'object' || Array.isArray(o.records)) return false;
  return true;
}

export function readProfileVaultDiskMeta(
  storage: Storage = localStorage,
): ProfileVaultDiskMeta | null {
  try {
    const raw = storage.getItem(PROFILE_VAULT_DISK_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ProfileVaultDiskMeta;
    if (typeof parsed.migrated !== 'boolean' || typeof parsed.updatedAt !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeProfileVaultDiskMeta(
  meta: ProfileVaultDiskMeta,
  storage: Storage = localStorage,
): void {
  storage.setItem(PROFILE_VAULT_DISK_META_KEY, JSON.stringify(meta));
}

export function collectEnvelopeFromLocalStorage(
  storage: Storage = localStorage,
  now = new Date().toISOString(),
): ProfileVaultEnvelope {
  let index: ProfileVaultEnvelope['index'] = {
    schema: 1,
    lastProfileId: null,
    profiles: [],
    updatedAt: now,
  };
  try {
    const raw = storage.getItem(PROFILES_INDEX_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ProfileVaultEnvelope['index'];
      if (Array.isArray(parsed.profiles)) {
        index = {
          schema: typeof parsed.schema === 'number' ? parsed.schema : 1,
          lastProfileId: parsed.lastProfileId ?? null,
          profiles: parsed.profiles,
          updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : now,
        };
      }
    }
  } catch {
    /* keep empty */
  }

  const records: Record<string, unknown> = {};
  for (const meta of index.profiles) {
    try {
      const raw = storage.getItem(profileStorageKey(meta.id));
      if (!raw) continue;
      records[meta.id] = JSON.parse(raw) as unknown;
    } catch {
      /* skip broken record */
    }
  }

  const meta = readProfileVaultDiskMeta(storage);
  const updatedAt =
    index.updatedAt && meta?.updatedAt
      ? index.updatedAt > meta.updatedAt
        ? index.updatedAt
        : meta.updatedAt
      : (index.updatedAt ?? meta?.updatedAt ?? now);

  return {
    schema: PROFILE_VAULT_FILE_SCHEMA,
    updatedAt,
    index: { ...index, updatedAt },
    records,
  };
}

export function applyEnvelopeToLocalStorage(
  envelope: ProfileVaultEnvelope,
  storage: Storage = localStorage,
): void {
  storage.setItem(PROFILES_INDEX_KEY, JSON.stringify(envelope.index));
  const keep = new Set(Object.keys(envelope.records));
  for (const meta of envelope.index.profiles) keep.add(meta.id);

  for (const [id, record] of Object.entries(envelope.records)) {
    storage.setItem(profileStorageKey(id), JSON.stringify(record));
  }

  // Drop orphan profile keys that are no longer in the envelope.
  const prefix = `${LEGACY_PROFILE_STORAGE_KEY}:`;
  for (let i = storage.length - 1; i >= 0; i -= 1) {
    const key = storage.key(i);
    if (!key || !key.startsWith(prefix)) continue;
    const id = key.slice(prefix.length);
    if (!keep.has(id)) storage.removeItem(key);
  }

  writeProfileVaultDiskMeta({ migrated: true, updatedAt: envelope.updatedAt }, storage);
}

export function envelopeHasProfiles(envelope: ProfileVaultEnvelope): boolean {
  return envelope.index.profiles.length > 0 || Object.keys(envelope.records).length > 0;
}

export type ProfileVaultSyncDeps = {
  storage?: Storage;
  fetchDisk: () => Promise<ProfileVaultEnvelope | null>;
  writeDisk: (envelope: ProfileVaultEnvelope) => Promise<boolean>;
  log?: (message: string) => void;
  now?: () => string;
};

export async function hydrateProfileVault(deps: ProfileVaultSyncDeps): Promise<{
  action: 'noop' | 'migrated_ls_to_disk' | 'restored_disk_to_ls' | 'prefer_disk' | 'prefer_ls' | 'empty';
}> {
  const storage = deps.storage ?? localStorage;
  const log = deps.log ?? ((msg) => console.info(`[profileVault] ${msg}`));
  const now = deps.now?.() ?? new Date().toISOString();

  const local = collectEnvelopeFromLocalStorage(storage, now);
  const disk = await deps.fetchDisk();
  const meta = readProfileVaultDiskMeta(storage);

  if (!meta?.migrated) {
    if (envelopeHasProfiles(local)) {
      const ok = await deps.writeDisk(local);
      if (!ok) {
        log('migration: disk write failed — staying on localStorage only');
        return { action: 'noop' };
      }
      const verify = await deps.fetchDisk();
      if (!verify || !envelopeHasProfiles(verify)) {
        log('migration: disk verify failed — staying on localStorage only');
        return { action: 'noop' };
      }
      writeProfileVaultDiskMeta({ migrated: true, updatedAt: local.updatedAt }, storage);
      log('migration: localStorage vault copied to disk');
      return { action: 'migrated_ls_to_disk' };
    }
    if (disk && envelopeHasProfiles(disk)) {
      applyEnvelopeToLocalStorage(disk, storage);
      log('migration: restored vault from disk (empty localStorage)');
      return { action: 'restored_disk_to_ls' };
    }
    writeProfileVaultDiskMeta({ migrated: true, updatedAt: now }, storage);
    return { action: 'empty' };
  }

  const localHas = envelopeHasProfiles(local);
  const diskHas = Boolean(disk && envelopeHasProfiles(disk));

  if (!localHas && diskHas && disk) {
    applyEnvelopeToLocalStorage(disk, storage);
    log('restored vault from disk after empty localStorage');
    return { action: 'restored_disk_to_ls' };
  }

  if (localHas && diskHas && disk) {
    if (disk.updatedAt > local.updatedAt) {
      applyEnvelopeToLocalStorage(disk, storage);
      log(
        `conflict: disk newer (${disk.updatedAt} > ${local.updatedAt}) — applied disk`,
      );
      return { action: 'prefer_disk' };
    }
    if (local.updatedAt > disk.updatedAt) {
      await deps.writeDisk(local);
      writeProfileVaultDiskMeta({ migrated: true, updatedAt: local.updatedAt }, storage);
      log(
        `conflict: localStorage newer (${local.updatedAt} > ${disk.updatedAt}) — wrote disk`,
      );
      return { action: 'prefer_ls' };
    }
    return { action: 'noop' };
  }

  if (localHas && !diskHas) {
    await deps.writeDisk(local);
    writeProfileVaultDiskMeta({ migrated: true, updatedAt: local.updatedAt }, storage);
    return { action: 'prefer_ls' };
  }

  return { action: 'noop' };
}

export async function fetchProfileVaultFromApi(): Promise<ProfileVaultEnvelope | null> {
  try {
    const res = await apiGet(PROFILE_VAULT_API_PATH);
    if (!res.ok) return null;
    const data = (await res.json()) as unknown;
    if (!isProfileVaultEnvelope(data)) return null;
    if (!envelopeHasProfiles(data)) return data;
    return data;
  } catch {
    return null;
  }
}

export async function postProfileVaultToApi(envelope: ProfileVaultEnvelope): Promise<boolean> {
  try {
    const res = await apiMutate(PROFILE_VAULT_API_PATH, JSON.stringify(envelope), 'POST');
    return res.ok;
  } catch {
    return false;
  }
}

let persistTimer: ReturnType<typeof setTimeout> | null = null;

export function scheduleProfileVaultDiskPersist(delayMs = 400): void {
  if (persistTimer != null) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    void flushProfileVaultDiskPersist();
  }, delayMs);
}

export async function flushProfileVaultDiskPersist(): Promise<void> {
  if (persistTimer != null) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  const meta = readProfileVaultDiskMeta();
  if (!meta?.migrated) return;
  const now = new Date().toISOString();
  const envelope = collectEnvelopeFromLocalStorage(localStorage, now);
  envelope.updatedAt = now;
  envelope.index = { ...envelope.index, updatedAt: now };
  const ok = await postProfileVaultToApi(envelope);
  if (ok) {
    writeProfileVaultDiskMeta({ migrated: true, updatedAt: now });
    localStorage.setItem(PROFILES_INDEX_KEY, JSON.stringify(envelope.index));
  }
}

export async function hydrateProfileVaultFromDisk(): Promise<void> {
  await hydrateProfileVault({
    fetchDisk: fetchProfileVaultFromApi,
    writeDisk: postProfileVaultToApi,
  });
}

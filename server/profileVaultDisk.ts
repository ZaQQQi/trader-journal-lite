/**
 * On-disk encrypted profile vault envelope (P1-1).
 * Contents stay ciphertext — server never decrypts.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  GENERATION_BACKUP_COUNT,
  generationBackupPath,
  readJsonFileWithBackup,
  writeFileAtomic,
} from './atomicFile.ts';
import { getProfileVaultDir, getProfileVaultFilePath } from './appDataPaths.ts';

export const PROFILE_VAULT_FILE_SCHEMA = 1;
export const PROFILE_VAULT_ZIP_ENTRY = 'profiles/profile-vault.json';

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

export function emptyProfileVaultEnvelope(now = new Date().toISOString()): ProfileVaultEnvelope {
  return {
    schema: PROFILE_VAULT_FILE_SCHEMA,
    updatedAt: now,
    index: { schema: 1, lastProfileId: null, profiles: [], updatedAt: now },
    records: {},
  };
}

export function readProfileVaultFromDisk(): {
  envelope: ProfileVaultEnvelope;
  source: 'primary' | 'bak1' | 'bak2' | 'bak3' | 'empty';
} {
  const filePath = getProfileVaultFilePath();
  const result = readJsonFileWithBackup(filePath);
  if (!result) {
    return { envelope: emptyProfileVaultEnvelope(), source: 'empty' };
  }
  if (!isProfileVaultEnvelope(result.value)) {
    if (result.source === 'primary') {
      // Corrupt primary — try bak generations only via readJsonFileWithBackup already did.
      // If we got here with invalid shape from bak, treat as empty.
      console.warn('[profileVault] invalid envelope shape from', result.source);
    }
    return { envelope: emptyProfileVaultEnvelope(), source: 'empty' };
  }
  return { envelope: result.value, source: result.source };
}

export function writeProfileVaultToDisk(envelope: ProfileVaultEnvelope): void {
  if (!isProfileVaultEnvelope(envelope)) {
    throw new Error('Invalid profile vault envelope');
  }
  const filePath = getProfileVaultFilePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileAtomic(filePath, `${JSON.stringify(envelope, null, 2)}\n`);
}

export function wipeProfileVaultFiles(): void {
  const filePath = getProfileVaultFilePath();
  const dir = getProfileVaultDir();
  for (const candidate of [
    filePath,
    ...Array.from({ length: GENERATION_BACKUP_COUNT }, (_, i) =>
      generationBackupPath(filePath, i + 1),
    ),
  ]) {
    try {
      if (fs.existsSync(candidate)) fs.unlinkSync(candidate);
    } catch {
      /* ignore */
    }
  }
  try {
    if (fs.existsSync(dir) && fs.readdirSync(dir).length === 0) {
      fs.rmdirSync(dir);
    }
  } catch {
    /* ignore */
  }
}

/** Copy live vault (+ bak) into auto-backup folder as sidecar. */
export function copyProfileVaultToAutoBackupDir(autoBackupDir: string): string | null {
  const src = getProfileVaultFilePath();
  if (!fs.existsSync(src)) return null;
  fs.mkdirSync(autoBackupDir, { recursive: true });
  const dest = path.join(autoBackupDir, 'profile-vault.json');
  writeFileAtomic(dest, fs.readFileSync(src));
  for (let gen = 1; gen <= GENERATION_BACKUP_COUNT; gen += 1) {
    const bak = generationBackupPath(src, gen);
    if (!fs.existsSync(bak)) continue;
    try {
      writeFileAtomic(generationBackupPath(dest, gen), fs.readFileSync(bak));
    } catch {
      /* ignore */
    }
  }
  return dest;
}

export function addProfileVaultToZip(
  zip: { addFile: (name: string, data: Buffer) => void },
  checksums: Record<string, string>,
  sha256Hex: (buf: Buffer) => string,
): void {
  const src = getProfileVaultFilePath();
  if (!fs.existsSync(src)) return;
  const buf = fs.readFileSync(src);
  zip.addFile(PROFILE_VAULT_ZIP_ENTRY, buf);
  checksums[PROFILE_VAULT_ZIP_ENTRY] = sha256Hex(buf);
}

export function restoreProfileVaultFromStaging(stagingRoot: string): void {
  const staged = path.join(stagingRoot, 'profiles', 'profile-vault.json');
  if (!fs.existsSync(staged)) return;
  const raw = fs.readFileSync(staged, 'utf8');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    console.warn('[profileVault] staged vault JSON invalid — skip');
    return;
  }
  if (!isProfileVaultEnvelope(parsed)) {
    console.warn('[profileVault] staged vault shape invalid — skip');
    return;
  }
  writeProfileVaultToDisk(parsed);
}

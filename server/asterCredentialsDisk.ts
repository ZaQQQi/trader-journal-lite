import fs from 'node:fs';
import path from 'node:path';
import { getProjectDataDir } from './appDataPaths.ts';
import { readJsonFileWithBackup, writeFileAtomic } from './atomicFile.ts';
import { openSecret, sealSecret } from './secretAtRest.ts';

const DATA_DIR = getProjectDataDir();
export const ASTER_CREDENTIALS_FILE = path.join(DATA_DIR, 'aster-credentials.enc.json');

export type AsterCredentialsDisk = {
  user: string;
  signer: string;
  privateKey: string;
};

type SealedFile = {
  user: string;
  signer: string;
  privateKeyEnc: string;
};

function normalize(creds: AsterCredentialsDisk): AsterCredentialsDisk {
  return {
    user: creds.user.trim().toLowerCase(),
    signer: creds.signer.trim().toLowerCase(),
    privateKey: creds.privateKey.trim(),
  };
}

export function loadAsterCredentialsFromDisk(): AsterCredentialsDisk | null {
  try {
    const recovered = readJsonFileWithBackup(ASTER_CREDENTIALS_FILE);
    if (!recovered || !recovered.value || typeof recovered.value !== 'object') return null;
    const raw = recovered.value as SealedFile;
    const user = typeof raw.user === 'string' ? raw.user : '';
    const signer = typeof raw.signer === 'string' ? raw.signer : '';
    const enc = typeof raw.privateKeyEnc === 'string' ? raw.privateKeyEnc : '';
    if (!user || !signer || !enc) return null;
    return normalize({ user, signer, privateKey: openSecret(enc) });
  } catch {
    return null;
  }
}

export function saveAsterCredentialsToDisk(creds: AsterCredentialsDisk): void {
  const normalized = normalize(creds);
  if (!normalized.user || !normalized.signer || !normalized.privateKey) {
    clearAsterCredentialsOnDisk();
    return;
  }
  const sealed: SealedFile = {
    user: normalized.user,
    signer: normalized.signer,
    privateKeyEnc: sealSecret(normalized.privateKey),
  };
  fs.mkdirSync(DATA_DIR, { recursive: true });
  writeFileAtomic(ASTER_CREDENTIALS_FILE, `${JSON.stringify(sealed, null, 2)}\n`);
}

export function clearAsterCredentialsOnDisk(): void {
  try {
    if (fs.existsSync(ASTER_CREDENTIALS_FILE)) fs.unlinkSync(ASTER_CREDENTIALS_FILE);
  } catch {
    /* ignore */
  }
}

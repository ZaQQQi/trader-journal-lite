import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getProjectDataDir } from './appDataPaths.ts';
import { writeFileAtomic } from './atomicFile.ts';
import { ensureApiToken } from './localApiSecurity.ts';

const PREFIX = 'enc:v1:';
const AES_TAG = 'aes:';
const ES_TAG = 'es:';
/** Marker for `.secret-key` when the raw key is wrapped with Electron safeStorage. */
const KEY_FILE_ES_PREFIX = 'es:';

export const SECRET_KEY_FILENAME = '.secret-key';
/** Portable hex export of the AES key for emergency/auto backups (machine-independent). */
export const SECRET_KEY_PORTABLE_FILENAME = '.secret-key.portable';
export const SECRET_PREFIX = PREFIX;
export const SECRET_AES_TAG = AES_TAG;

type ElectronSafeStorage = {
  isEncryptionAvailable: () => boolean;
  encryptString: (plain: string) => Buffer;
  decryptString: (buf: Buffer) => string;
};

let cachedAesKey: Buffer | null = null;

function tryElectronSafeStorage(): ElectronSafeStorage | null {
  try {
    // Available when journal API runs inside Electron main.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron') as { safeStorage?: ElectronSafeStorage };
    const ss = electron.safeStorage;
    if (ss?.isEncryptionAvailable?.()) return ss;
  } catch {
    /* vite / node-only API */
  }
  return null;
}

export function getSecretKeyFilePath(): string {
  return path.join(getProjectDataDir(), SECRET_KEY_FILENAME);
}

/** Legacy AES key derived from API token (pre P0-5). Used only for migration / open fallback. */
export function legacyTokenDerivedAesKey(apiToken: string = ensureApiToken()): Buffer {
  return crypto.createHash('sha256').update(`tj-secret-at-rest:${apiToken}`).digest();
}

function persistSecretKey(rawKey: Buffer): void {
  const filePath = getSecretKeyFilePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const ss = tryElectronSafeStorage();
  const payload = ss
    ? `${KEY_FILE_ES_PREFIX}${ss.encryptString(rawKey.toString('hex')).toString('base64')}`
    : rawKey.toString('hex');
  writeFileAtomic(filePath, `${payload}\n`);
  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    /* Windows may ignore mode bits */
  }
}

function loadSecretKeyFromFile(): Buffer | null {
  const filePath = getSecretKeyFilePath();
  if (!fs.existsSync(filePath)) return null;
  const text = fs.readFileSync(filePath, 'utf8').trim();
  if (!text) return null;
  if (text.startsWith(KEY_FILE_ES_PREFIX)) {
    const ss = tryElectronSafeStorage();
    if (!ss) throw new Error('safeStorage unavailable to open .secret-key');
    const hex = ss.decryptString(Buffer.from(text.slice(KEY_FILE_ES_PREFIX.length), 'base64'));
    const key = Buffer.from(hex, 'hex');
    if (key.length !== 32) throw new Error('Invalid .secret-key length');
    return key;
  }
  const key = Buffer.from(text, 'hex');
  if (key.length !== 32) throw new Error('Invalid .secret-key length');
  return key;
}

/**
 * Independent AES-256 key for at-rest secrets (not derived from API token).
 * Desktop wraps the key with safeStorage when available; WEB stores hex in data/.secret-key (0600).
 */
export function ensureSecretAesKey(): Buffer {
  if (cachedAesKey) return cachedAesKey;
  try {
    const existing = loadSecretKeyFromFile();
    if (existing) {
      cachedAesKey = existing;
      return existing;
    }
  } catch (err) {
    console.warn('[secretAtRest] failed to load .secret-key, creating a new one:', err);
  }
  const key = crypto.randomBytes(32);
  persistSecretKey(key);
  cachedAesKey = key;
  return key;
}

/** Test helper — clear in-memory key cache. */
export function resetSecretAesKeyCacheForTests(): void {
  cachedAesKey = null;
}

/** Hex form of the current AES key for inclusion in backups. */
export function exportSecretAesKeyPortableHex(): string {
  return ensureSecretAesKey().toString('hex');
}

/**
 * Install AES key from backup material.
 * Prefer portable hex (works on any machine). Falls back to on-disk `.secret-key` content
 * (hex or Desktop safeStorage wrap — wrap only opens for the same Windows user).
 */
export function installSecretAesKeyFromBackup(options: {
  portableHex?: string | null;
  secretKeyFileContents?: string | null;
}): void {
  const portable = options.portableHex?.trim();
  if (portable && /^[0-9a-fA-F]{64}$/.test(portable)) {
    const key = Buffer.from(portable, 'hex');
    persistSecretKey(key);
    cachedAesKey = key;
    return;
  }
  const raw = options.secretKeyFileContents?.trim();
  if (!raw) {
    throw new Error('Backup has no usable secret key material');
  }
  if (raw.startsWith(KEY_FILE_ES_PREFIX)) {
    writeFileAtomic(getSecretKeyFilePath(), `${raw}\n`);
    try {
      fs.chmodSync(getSecretKeyFilePath(), 0o600);
    } catch {
      /* ignore */
    }
    cachedAesKey = null;
    const loaded = loadSecretKeyFromFile();
    if (!loaded) {
      throw new Error(
        'Restored safeStorage-wrapped .secret-key cannot be opened on this machine — use .secret-key.portable or re-enter secrets',
      );
    }
    cachedAesKey = loaded;
    return;
  }
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    const key = Buffer.from(raw, 'hex');
    persistSecretKey(key);
    cachedAesKey = key;
    return;
  }
  throw new Error('Unrecognized secret key backup format');
}

/** Write/update `.secret-key.portable` next to live key (and into a target dir for auto-backups). */
export function writePortableSecretKeyFile(targetDir: string = getProjectDataDir()): string {
  const hex = exportSecretAesKeyPortableHex();
  const filePath = path.join(targetDir, SECRET_KEY_PORTABLE_FILENAME);
  fs.mkdirSync(targetDir, { recursive: true });
  writeFileAtomic(filePath, `${hex}\n`);
  try {
    fs.chmodSync(filePath, 0o600);
  } catch {
    /* ignore */
  }
  return filePath;
}

export function sealAesWithKey(plain: string, key: Buffer): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${AES_TAG}${Buffer.concat([iv, tag, enc]).toString('base64')}`;
}

export function openAesWithKey(payloadB64: string, key: Buffer): string {
  const buf = Buffer.from(payloadB64, 'base64');
  if (buf.length < 28) throw new Error('Invalid sealed secret');
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const data = buf.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

function openAes(payloadB64: string): string {
  try {
    return openAesWithKey(payloadB64, ensureSecretAesKey());
  } catch {
    return openAesWithKey(payloadB64, legacyTokenDerivedAesKey());
  }
}

/** Encrypt a secret for disk. Prefer Electron safeStorage; else AES-GCM with independent key. */
export function sealSecret(plain: string): string {
  const text = plain.trim();
  if (!text) return '';
  if (text.startsWith(PREFIX)) return text;
  const ss = tryElectronSafeStorage();
  if (ss) {
    return `${PREFIX}${ES_TAG}${ss.encryptString(text).toString('base64')}`;
  }
  return sealAesWithKey(text, ensureSecretAesKey());
}

/** Decrypt a sealed secret. Plaintext (legacy) passes through. */
export function openSecret(stored: string): string {
  const text = stored.trim();
  if (!text) return '';
  if (!text.startsWith(PREFIX)) return text;
  const body = text.slice(PREFIX.length);
  if (body.startsWith(ES_TAG)) {
    const ss = tryElectronSafeStorage();
    if (!ss) throw new Error('safeStorage unavailable to open secret');
    return ss.decryptString(Buffer.from(body.slice(ES_TAG.length), 'base64'));
  }
  if (body.startsWith(AES_TAG)) {
    return openAes(body.slice(AES_TAG.length));
  }
  throw new Error('Unknown secret encoding');
}

export function isSealedSecret(stored: string): boolean {
  return stored.trim().startsWith(PREFIX);
}

export function isAesSealedSecret(stored: string): boolean {
  return stored.trim().startsWith(`${PREFIX}${AES_TAG}`);
}

export function aesPayloadFromSealed(stored: string): string | null {
  const text = stored.trim();
  const head = `${PREFIX}${AES_TAG}`;
  if (!text.startsWith(head)) return null;
  return text.slice(head.length);
}

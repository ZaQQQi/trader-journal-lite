/**
 * Emergency-archive encryption: AES-256-GCM + PBKDF2 matching src/profileCrypto CURRENT_KDF (v2 / 600k).
 * File layout (little-endian):
 *   magic "TJBE" (4) | version u16=1 | headerLen u32 | header JSON UTF-8 | ciphertext
 * header: { format, kdf: { version, algorithm, iterations, hash }, salt: base64 }
 * ciphertext: iv(12) || AES-GCM(zipBytes) || tag(16)
 */
import crypto from 'node:crypto';

export const EMERGENCY_ENC_MAGIC = Buffer.from('TJBE');
export const EMERGENCY_ENC_FORMAT = 'trader-journal-emergency-enc-v1';
export const EMERGENCY_ENC_VERSION = 1;
export const EMERGENCY_ENC_EXT = '.tjbak';

/** Same as profileCrypto CURRENT_KDF / KDF_V2. */
export const BACKUP_KDF = {
  version: 2,
  algorithm: 'PBKDF2' as const,
  iterations: 600_000,
  hash: 'sha256' as const,
};

const SALT_BYTES = 16;
const IV_BYTES = 12;
const KEY_BYTES = 32;
const TAG_BYTES = 16;

export type BackupKdfParams = {
  version: number;
  algorithm: 'PBKDF2';
  iterations: number;
  hash: string;
};

export type EncHeader = {
  format: typeof EMERGENCY_ENC_FORMAT;
  kdf: BackupKdfParams;
  salt: string;
};

export function isEncryptedBackupBuffer(buf: Buffer): boolean {
  return buf.length >= 10 && buf.subarray(0, 4).equals(EMERGENCY_ENC_MAGIC);
}

export function isPlainZipBuffer(buf: Buffer): boolean {
  return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b;
}

function deriveKey(password: string, salt: Buffer, iterations: number): Buffer {
  return crypto.pbkdf2Sync(password, salt, Math.max(1, iterations), KEY_BYTES, 'sha256');
}

export function encryptZipArchive(zipBytes: Buffer, password: string): Buffer {
  if (!password || password.length < 1) {
    throw new Error('Password required to encrypt backup');
  }
  const salt = crypto.randomBytes(SALT_BYTES);
  const iv = crypto.randomBytes(IV_BYTES);
  const key = deriveKey(password, salt, BACKUP_KDF.iterations);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(zipBytes), cipher.final()]);
  const tag = cipher.getAuthTag();
  const ciphertext = Buffer.concat([iv, encrypted, tag]);

  const header: EncHeader = {
    format: EMERGENCY_ENC_FORMAT,
    kdf: {
      version: BACKUP_KDF.version,
      algorithm: BACKUP_KDF.algorithm,
      iterations: BACKUP_KDF.iterations,
      hash: 'SHA-256',
    },
    salt: salt.toString('base64'),
  };
  const headerBuf = Buffer.from(JSON.stringify(header), 'utf8');
  const headerLen = Buffer.alloc(4);
  headerLen.writeUInt32LE(headerBuf.length, 0);
  const version = Buffer.alloc(2);
  version.writeUInt16LE(EMERGENCY_ENC_VERSION, 0);

  return Buffer.concat([EMERGENCY_ENC_MAGIC, version, headerLen, headerBuf, ciphertext]);
}

export function decryptZipArchive(
  encBytes: Buffer,
  password: string,
): { ok: true; zipBytes: Buffer } | { ok: false; error: string } {
  if (!password) {
    return { ok: false, error: 'Password required to decrypt backup' };
  }
  if (!isEncryptedBackupBuffer(encBytes)) {
    return { ok: false, error: 'Not an encrypted backup file' };
  }
  try {
    const version = encBytes.readUInt16LE(4);
    if (version !== EMERGENCY_ENC_VERSION) {
      return { ok: false, error: `Unsupported encrypted backup version (${version})` };
    }
    const headerLen = encBytes.readUInt32LE(6);
    const headerStart = 10;
    const headerEnd = headerStart + headerLen;
    if (headerEnd > encBytes.length || headerLen < 2) {
      return { ok: false, error: 'Corrupted encrypted backup (header)' };
    }
    const header = JSON.parse(encBytes.subarray(headerStart, headerEnd).toString('utf8')) as EncHeader;
    if (header.format !== EMERGENCY_ENC_FORMAT) {
      return { ok: false, error: 'Unsupported encrypted backup format' };
    }
    const iterations =
      typeof header.kdf?.iterations === 'number' && header.kdf.iterations > 0
        ? header.kdf.iterations
        : BACKUP_KDF.iterations;
    const salt = Buffer.from(header.salt, 'base64');
    if (salt.length !== SALT_BYTES) {
      return { ok: false, error: 'Corrupted encrypted backup (salt)' };
    }
    const body = encBytes.subarray(headerEnd);
    if (body.length < IV_BYTES + TAG_BYTES + 1) {
      return { ok: false, error: 'Corrupted encrypted backup (ciphertext)' };
    }
    const iv = body.subarray(0, IV_BYTES);
    const tag = body.subarray(body.length - TAG_BYTES);
    const data = body.subarray(IV_BYTES, body.length - TAG_BYTES);
    const key = deriveKey(password, salt, iterations);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const zipBytes = Buffer.concat([decipher.update(data), decipher.final()]);
    if (!isPlainZipBuffer(zipBytes)) {
      return { ok: false, error: 'Decrypted payload is not a valid ZIP' };
    }
    return { ok: true, zipBytes };
  } catch {
    return { ok: false, error: 'Wrong password or corrupted encrypted backup' };
  }
}

/** Resolve archive bytes: encrypted (.tjbak / TJBE) or plain ZIP. */
export function resolveArchiveZipBytes(
  fileBytes: Buffer,
  password?: string,
): { ok: true; zipBytes: Buffer; encrypted: boolean } | { ok: false; error: string } {
  if (isEncryptedBackupBuffer(fileBytes)) {
    const dec = decryptZipArchive(fileBytes, password ?? '');
    if (!dec.ok) return dec;
    return { ok: true, zipBytes: dec.zipBytes, encrypted: true };
  }
  if (isPlainZipBuffer(fileBytes)) {
    return { ok: true, zipBytes: fileBytes, encrypted: false };
  }
  return { ok: false, error: 'Unrecognized backup file (expected ZIP or encrypted .tjbak)' };
}

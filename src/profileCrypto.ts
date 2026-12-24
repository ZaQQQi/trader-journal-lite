export type KdfHash = 'SHA-256';

export type KdfParams = {
  version: number;
  algorithm: 'PBKDF2';
  iterations: number;
  hash: KdfHash;
};

/** Pre-P1-2 profiles (implicit when kdf fields missing). */
export const KDF_V1: KdfParams = {
  version: 1,
  algorithm: 'PBKDF2',
  iterations: 210_000,
  hash: 'SHA-256',
};

/** P1-2+ default (≥ 600k PBKDF2-HMAC-SHA-256). */
export const KDF_V2: KdfParams = {
  version: 2,
  algorithm: 'PBKDF2',
  iterations: 600_000,
  hash: 'SHA-256',
};

export const CURRENT_KDF: KdfParams = KDF_V2;

const SALT_BYTES = 16;
const IV_BYTES = 12;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function randomSalt(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(SALT_BYTES));
}

/** Resolve stored KDF; missing fields → legacy v1 (210k). */
export function resolveKdfParams(stored?: Partial<KdfParams> | null): KdfParams {
  if (!stored || typeof stored !== 'object') return { ...KDF_V1 };
  const version = typeof stored.version === 'number' ? stored.version : null;
  const iterations =
    typeof stored.iterations === 'number' && stored.iterations > 0 ? stored.iterations : null;
  if (version === 2 || (iterations != null && iterations >= KDF_V2.iterations)) {
    return {
      version: 2,
      algorithm: 'PBKDF2',
      iterations: iterations ?? KDF_V2.iterations,
      hash: 'SHA-256',
    };
  }
  return {
    version: 1,
    algorithm: 'PBKDF2',
    iterations: iterations ?? KDF_V1.iterations,
    hash: 'SHA-256',
  };
}

export function kdfNeedsUpgrade(stored?: Partial<KdfParams> | null): boolean {
  const resolved = resolveKdfParams(stored);
  return resolved.version < CURRENT_KDF.version || resolved.iterations < CURRENT_KDF.iterations;
}

export async function deriveAesKey(
  password: string,
  salt: Uint8Array,
  params: KdfParams = CURRENT_KDF,
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const saltBytes = new Uint8Array(salt);
  const iterations = Math.max(1, params.iterations);
  const baseKey = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: saltBytes, iterations, hash: params.hash },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt'],
  );
}

export async function keyVerifier(key: CryptoKey): Promise<string> {
  const raw = await crypto.subtle.exportKey('raw', key);
  const digest = await crypto.subtle.digest('SHA-256', raw);
  return bytesToBase64(new Uint8Array(digest));
}

export async function generateMasterKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}

export async function exportMasterKey(key: CryptoKey): Promise<Uint8Array> {
  const raw = await crypto.subtle.exportKey('raw', key);
  return new Uint8Array(raw);
}

export async function importMasterKey(raw: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new Uint8Array(raw),
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptBytes(
  key: CryptoKey,
  data: Uint8Array,
): Promise<{ iv: string; data: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const payload = new Uint8Array(data);
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, payload);
  return { iv: bytesToBase64(iv), data: bytesToBase64(new Uint8Array(encrypted)) };
}

export async function decryptBytes(key: CryptoKey, iv: string, data: string): Promise<Uint8Array> {
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: new Uint8Array(base64ToBytes(iv)) },
    key,
    new Uint8Array(base64ToBytes(data)),
  );
  return new Uint8Array(decrypted);
}

const RECOVERY_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export function generateRecoveryCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  let raw = '';
  for (const byte of bytes) raw += RECOVERY_ALPHABET[byte % RECOVERY_ALPHABET.length];
  return raw.match(/.{1,4}/g)?.join('-') ?? raw;
}

export function normalizeRecoveryCode(code: string): string {
  return code
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function formatRecoveryCode(code: string): string {
  const normalized = normalizeRecoveryCode(code);
  return normalized.match(/.{1,4}/g)?.join('-') ?? normalized;
}

export async function encryptText(
  key: CryptoKey,
  text: string,
): Promise<{ iv: string; data: string }> {
  return encryptBytes(key, new TextEncoder().encode(text));
}

export async function decryptText(key: CryptoKey, iv: string, data: string): Promise<string> {
  const bytes = await decryptBytes(key, iv, data);
  return new TextDecoder().decode(bytes);
}

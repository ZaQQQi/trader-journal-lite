import type { AppDataBackup } from '@/appDataBackup';
import {
  CURRENT_KDF,
  decryptBytes,
  decryptText,
  deriveAesKey,
  encryptBytes,
  encryptText,
  exportMasterKey,
  importMasterKey,
  kdfNeedsUpgrade,
  keyVerifier,
  randomSalt,
  resolveKdfParams,
  type KdfParams,
} from '@/profileCrypto';
import type { PinLength, UnlockPinLength } from '@/pinFormat';

import { bytesToBase64 } from './profileVaultStorage';
import type { EncryptedBlob, ProfileRecord } from './profileVaultTypes';

export async function wrapMasterKey(
  masterKey: CryptoKey,
  password: string,
  salt: Uint8Array,
  kdf: KdfParams = CURRENT_KDF,
): Promise<{
  wrap: EncryptedBlob;
  verifier: string;
  kdf: KdfParams;
}> {
  const derivedKey = await deriveAesKey(password, salt, kdf);
  const raw = await exportMasterKey(masterKey);
  const wrap = await encryptBytes(derivedKey, raw);
  const verifier = await keyVerifier(derivedKey);
  return { wrap, verifier, kdf };
}

export async function unwrapMasterKey(
  password: string,
  salt: Uint8Array,
  wrap: EncryptedBlob,
  kdf?: Partial<KdfParams> | null,
): Promise<CryptoKey | null> {
  const params = resolveKdfParams(kdf);
  const derivedKey = await deriveAesKey(password, salt, params);
  try {
    const raw = await decryptBytes(derivedKey, wrap.iv, wrap.data);
    return importMasterKey(raw);
  } catch {
    return null;
  }
}

/** After successful unlock with a secret, quietly re-wrap that secret under CURRENT_KDF.
 * Verifies the new wrap decrypts back to the same master key before returning —
 * never hand the caller a wrap that cannot unlock.
 */
export async function maybeRewrapSecret(
  record: ProfileRecord,
  masterKey: CryptoKey,
  secret: string,
  kind: 'password' | 'pin' | 'recovery',
): Promise<ProfileRecord> {
  const stored =
    kind === 'password'
      ? record.passwordKdf
      : kind === 'pin'
        ? record.pinKdf
        : record.recoveryKdf;
  if (!kdfNeedsUpgrade(stored)) return record;

  const salt = randomSalt();
  const wrapped = await wrapMasterKey(masterKey, secret, salt, CURRENT_KDF);
  const verified = await unwrapMasterKey(secret, salt, wrapped.wrap, wrapped.kdf);
  if (!verified) {
    // Stay on legacy wrap — do not return a half-upgraded record.
    return record;
  }

  if (kind === 'password') {
    return {
      ...record,
      passwordSalt: bytesToBase64(salt),
      passwordVerifier: wrapped.verifier,
      passwordWrap: wrapped.wrap,
      passwordKdf: wrapped.kdf,
    };
  }
  if (kind === 'pin') {
    return {
      ...record,
      pinSalt: bytesToBase64(salt),
      pinVerifier: wrapped.verifier,
      pinWrap: wrapped.wrap,
      pinKdf: wrapped.kdf,
      pinLength: secret.length as PinLength | UnlockPinLength,
    };
  }
  return {
    ...record,
    recoverySalt: bytesToBase64(salt),
    recoveryVerifier: wrapped.verifier,
    recoveryWrap: wrapped.wrap,
    recoveryKdf: wrapped.kdf,
  };
}

export async function encryptVault(masterKey: CryptoKey, backup: AppDataBackup): Promise<EncryptedBlob> {
  const json = JSON.stringify(backup);
  return encryptText(masterKey, json);
}

export async function decryptVault(masterKey: CryptoKey, vault: EncryptedBlob): Promise<AppDataBackup> {
  const json = await decryptText(masterKey, vault.iv, vault.data);
  return JSON.parse(json) as AppDataBackup;
}

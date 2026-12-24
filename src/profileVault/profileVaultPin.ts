import {
  CURRENT_KDF,
  randomSalt,
} from '@/profileCrypto';
import {
  isUnlockPin,
  isValidPin,
  type PinLength,
} from '@/pinFormat';
import { flushProfileVaultDiskPersist } from '@/profileVaultSync';
import { getSessionProfileId } from '@/profileSession';

import { completeProfileUnlock } from './profileVaultAuth';
import {
  decryptVault,
  maybeRewrapSecret,
  unwrapMasterKey,
  wrapMasterKey,
} from './profileVaultCrypto';
import { setSessionMasterKey, getSessionMasterKey } from './profileVaultSession';
import {
  base64ToBytes,
  bytesToBase64,
  loadProfileRecordById,
  persistUnlockedPinLength,
  saveProfileRecordById,
  setLastProfileId,
} from './profileVaultStorage';
import type {
  PinLockStatus,
  PinSetupResult,
  PinUnlockResult,
  ProfileRecord,
} from './profileVaultTypes';

export { resetPinFailures } from './profileVaultPinFailures';

/** Wrong PINs allowed before a lockout window starts. */
export const PIN_ATTEMPTS_BEFORE_LOCK = 5;
/** Escalating lockouts after each full fail streak (30s → 1m → 5m → 15m). */
export const PIN_LOCKOUT_DELAYS_MS = [30_000, 60_000, 5 * 60_000, 15 * 60_000] as const;

export function pinLockDelayMsForLevel(level: number): number {
  const idx = Math.min(Math.max(0, level), PIN_LOCKOUT_DELAYS_MS.length - 1);
  return PIN_LOCKOUT_DELAYS_MS[idx]!;
}

export function getPinLockStatus(profileId: string): PinLockStatus {
  const record = loadProfileRecordById(profileId);
  const lockLevel = record?.pinLockLevel ?? 0;
  const nextLockDelayMs = pinLockDelayMsForLevel(lockLevel);
  if (!record?.pinWrap) {
    return {
      locked: false,
      lockedUntil: null,
      remainingAttempts: PIN_ATTEMPTS_BEFORE_LOCK,
      lockLevel,
      nextLockDelayMs,
    };
  }
  const failCount = record.pinFailCount ?? 0;
  const lockedUntil = record.pinLockedUntil ? new Date(record.pinLockedUntil) : null;
  if (lockedUntil && lockedUntil.getTime() > Date.now()) {
    return { locked: true, lockedUntil, remainingAttempts: 0, lockLevel, nextLockDelayMs };
  }
  if (lockedUntil && lockedUntil.getTime() <= Date.now()) {
    clearExpiredPinLock(profileId);
    return {
      locked: false,
      lockedUntil: null,
      remainingAttempts: PIN_ATTEMPTS_BEFORE_LOCK,
      lockLevel,
      nextLockDelayMs,
    };
  }
  return {
    locked: false,
    lockedUntil: null,
    remainingAttempts: Math.max(0, PIN_ATTEMPTS_BEFORE_LOCK - failCount),
    lockLevel,
    nextLockDelayMs,
  };
}

function clearExpiredPinLock(profileId: string): void {
  const record = loadProfileRecordById(profileId);
  if (!record?.pinLockedUntil) return;
  saveProfileRecordById({
    ...record,
    pinFailCount: 0,
    pinLockedUntil: undefined,
  });
  void flushProfileVaultDiskPersist();
}

async function recordPinFailure(profileId: string): Promise<PinLockStatus> {
  const record = loadProfileRecordById(profileId);
  if (!record) return getPinLockStatus(profileId);
  let nextFail = (record.pinFailCount ?? 0) + 1;
  let lockLevel = record.pinLockLevel ?? 0;
  let lockedUntil = record.pinLockedUntil;
  if (nextFail >= PIN_ATTEMPTS_BEFORE_LOCK) {
    const delay = pinLockDelayMsForLevel(lockLevel);
    lockedUntil = new Date(Date.now() + delay).toISOString();
    lockLevel = Math.min(lockLevel + 1, PIN_LOCKOUT_DELAYS_MS.length);
    nextFail = 0;
  }
  saveProfileRecordById({
    ...record,
    pinFailCount: nextFail,
    pinLockedUntil: lockedUntil,
    pinLockLevel: lockLevel,
  });
  await flushProfileVaultDiskPersist();
  return getPinLockStatus(profileId);
}

async function verifyPinUnlock(record: ProfileRecord, pin: string): Promise<CryptoKey | null> {
  if (!record.pinWrap || !record.pinSalt) return null;
  const masterKey = await unwrapMasterKey(pin, base64ToBytes(record.pinSalt), record.pinWrap, record.pinKdf);
  if (!masterKey) return null;
  try {
    await decryptVault(masterKey, record.vault);
    return masterKey;
  } catch {
    return null;
  }
}

export function hasPinEnabled(profileId: string): boolean {
  const record = loadProfileRecordById(profileId);
  return !!(record?.pinWrap && record?.pinSalt && record?.pinVerifier);
}

export async function unlockProfileWithPinDetailed(
  profileId: string,
  pin: string,
): Promise<PinUnlockResult> {
  if (!isUnlockPin(pin)) return { ok: false, reason: 'invalid_pin' };
  const lockStatus = getPinLockStatus(profileId);
  if (lockStatus.locked) return { ok: false, reason: 'locked' };

  const record = loadProfileRecordById(profileId);
  if (!record?.pinWrap || !record.pinSalt) return { ok: false, reason: 'no_pin' };

  const masterKey = await unwrapMasterKey(
    pin,
    base64ToBytes(record.pinSalt),
    record.pinWrap,
    record.pinKdf,
  );
  if (!masterKey) {
    await recordPinFailure(profileId);
    return { ok: false, reason: 'wrong_pin' };
  }

  try {
    const backup = await decryptVault(masterKey, record.vault);
    persistUnlockedPinLength(profileId, pin);
    // Apply vault before KDF upgrade so a failed restore cannot leave a half-upgraded PIN wrap.
    const result = await completeProfileUnlock(profileId, record, masterKey, backup);
    if (!result.ok) return { ok: false, reason: 'vault_unreadable' };

    const nextRecord = await maybeRewrapSecret(record, masterKey, pin, 'pin');
    if (nextRecord !== record) {
      try {
        saveProfileRecordById(nextRecord);
        await flushProfileVaultDiskPersist();
      } catch (err) {
        console.warn('[profileVault] PIN KDF upgrade persist failed — staying on legacy wrap', err);
      }
    }
    return {
      ok: true,
      reason: 'ok',
      restoreWarnings: result.restoreWarnings,
    };
  } catch {
    return { ok: false, reason: 'vault_unreadable' };
  }
}

export async function unlockProfileWithPin(profileId: string, pin: string): Promise<boolean> {
  const result = await unlockProfileWithPinDetailed(profileId, pin);
  return result.ok;
}

export async function setupPin(
  profileId: string,
  password: string,
  pin: string,
): Promise<PinSetupResult> {
  if (!isValidPin(pin)) return { ok: false, reason: 'invalid_pin' };
  if (!password) return { ok: false, reason: 'wrong_password' };
  const record = loadProfileRecordById(profileId);
  if (!record) return { ok: false, reason: 'profile_not_found' };

  const masterKey = await unwrapMasterKey(
    password,
    base64ToBytes(record.passwordSalt),
    record.passwordWrap,
    record.passwordKdf,
  );
  if (!masterKey) return { ok: false, reason: 'wrong_password' };

  return finalizePinSetup(profileId, record, masterKey, pin);
}

export async function setupPinWithActiveSession(
  profileId: string,
  pin: string,
): Promise<PinSetupResult> {
  if (!isValidPin(pin)) return { ok: false, reason: 'invalid_pin' };
  if (!getSessionMasterKey() || getSessionProfileId() !== profileId) {
    return { ok: false, reason: 'not_logged_in' };
  }
  const record = loadProfileRecordById(profileId);
  if (!record) return { ok: false, reason: 'profile_not_found' };

  return finalizePinSetup(profileId, record, getSessionMasterKey()!, pin);
}

async function finalizePinSetup(
  profileId: string,
  record: ProfileRecord,
  masterKey: CryptoKey,
  pin: string,
): Promise<PinSetupResult> {
  const pinSalt = randomSalt();
  const pinResult = await wrapMasterKey(masterKey, pin, pinSalt);
  const nextRecord: ProfileRecord = {
    ...record,
    pinSalt: bytesToBase64(pinSalt),
    pinVerifier: pinResult.verifier,
    pinWrap: pinResult.wrap,
    pinKdf: pinResult.kdf,
    pinLength: pin.length as PinLength,
    pinFailCount: 0,
    pinLockedUntil: undefined,
    pinLockLevel: 0,
  };

  const verified = await verifyPinUnlock(nextRecord, pin);
  if (!verified) {
    return { ok: false, reason: 'pin_verify_failed' };
  }

  saveProfileRecordById(nextRecord);

  const saved = loadProfileRecordById(profileId);
  if (!saved?.pinWrap || !saved.pinSalt) return { ok: false, reason: 'save_failed' };

  setLastProfileId(profileId);
  if (getSessionProfileId() === profileId) {
    setSessionMasterKey(verified);
  }
  return { ok: true };
}

export async function clearProfilePin(profileId: string, password: string): Promise<boolean> {
  const record = loadProfileRecordById(profileId);
  if (!record || !password) return false;

  const masterKey = await unwrapMasterKey(
    password,
    base64ToBytes(record.passwordSalt),
    record.passwordWrap,
    record.passwordKdf,
  );
  if (!masterKey) return false;

  const next: ProfileRecord = {
    schema: record.schema,
    id: record.id,
    username: record.username,
    email: record.email,
    createdAt: record.createdAt,
    passwordSalt: record.passwordSalt,
    passwordVerifier: record.passwordVerifier,
    recoverySalt: record.recoverySalt,
    recoveryVerifier: record.recoveryVerifier,
    passwordWrap: record.passwordWrap,
    recoveryWrap: record.recoveryWrap,
    passwordKdf: record.passwordKdf,
    recoveryKdf: record.recoveryKdf,
    vault: record.vault,
  };
  saveProfileRecordById(next);

  if (getSessionProfileId() === profileId) {
    setSessionMasterKey(masterKey);
  }
  return true;
}

export async function setupPinForSession(pin: string): Promise<boolean> {
  const activeProfileId = getSessionProfileId();
  if (!activeProfileId) return false;
  const sessionKey = getSessionMasterKey();
  if (!sessionKey) return false;
  if (!isValidPin(pin)) return false;
  const record = loadProfileRecordById(activeProfileId);
  if (!record) return false;

  const pinSalt = randomSalt();
  const pinResult = await wrapMasterKey(sessionKey, pin, pinSalt);
  saveProfileRecordById({
    ...record,
    pinSalt: bytesToBase64(pinSalt),
    pinVerifier: pinResult.verifier,
    pinWrap: pinResult.wrap,
    pinKdf: pinResult.kdf,
    pinLength: pin.length as PinLength,
    pinFailCount: 0,
    pinLockedUntil: undefined,
    pinLockLevel: 0,
  });
  return true;
}

export async function changePinForSession(currentPin: string, newPin: string): Promise<boolean> {
  const activeProfileId = getSessionProfileId();
  if (!activeProfileId || !isUnlockPin(currentPin) || !isValidPin(newPin)) return false;
  const record = loadProfileRecordById(activeProfileId);
  if (!record?.pinWrap || !record.pinSalt) return false;

  const masterKey = await unwrapMasterKey(
    currentPin,
    base64ToBytes(record.pinSalt),
    record.pinWrap,
    record.pinKdf,
  );
  if (!masterKey) return false;

  const pinSalt = randomSalt();
  const pinResult = await wrapMasterKey(masterKey, newPin, pinSalt, CURRENT_KDF);
  saveProfileRecordById({
    ...record,
    pinSalt: bytesToBase64(pinSalt),
    pinVerifier: pinResult.verifier,
    pinWrap: pinResult.wrap,
    pinKdf: pinResult.kdf,
    pinLength: newPin.length as PinLength,
    pinFailCount: 0,
    pinLockedUntil: undefined,
    pinLockLevel: 0,
  });
  setSessionMasterKey(masterKey);
  return true;
}

export async function disablePinForSession(password: string): Promise<boolean> {
  const activeProfileId = getSessionProfileId();
  if (!activeProfileId) return false;
  const record = loadProfileRecordById(activeProfileId);
  if (!record) return false;

  const masterKey = await unwrapMasterKey(
    password,
    base64ToBytes(record.passwordSalt),
    record.passwordWrap,
    record.passwordKdf,
  );
  if (!masterKey) return false;

  const next: ProfileRecord = {
    schema: record.schema,
    id: record.id,
    username: record.username,
    email: record.email,
    createdAt: record.createdAt,
    passwordSalt: record.passwordSalt,
    passwordVerifier: record.passwordVerifier,
    recoverySalt: record.recoverySalt,
    recoveryVerifier: record.recoveryVerifier,
    passwordWrap: record.passwordWrap,
    recoveryWrap: record.recoveryWrap,
    passwordKdf: record.passwordKdf,
    recoveryKdf: record.recoveryKdf,
    vault: record.vault,
  };
  saveProfileRecordById(next);
  setSessionMasterKey(masterKey);
  return true;
}

import {
  type AppDataBackup,
  applyAppDataBackup,
  createEmptyAppDataBackup,
  loadAppDataFromLocalStorage,
} from '@/appDataBackup';
import { loadMyWalletsLocal, mergeMyWalletLists } from '@/myWalletStorage';
import { enableProfileProtectedMode } from '@/profileProtectedMode';
import { verifyBackupIntegrity } from '@/backupIntegrity';
import {
  CURRENT_KDF,
  deriveAesKey,
  formatRecoveryCode,
  generateMasterKey,
  generateRecoveryCode,
  keyVerifier,
  normalizeRecoveryCode,
  randomSalt,
  resolveKdfParams,
} from '@/profileCrypto';
import { flushProfileVaultDiskPersist } from '@/profileVaultSync';
import { setSessionProfile } from '@/profileSession';

import {
  decryptVault,
  encryptVault,
  maybeRewrapSecret,
  unwrapMasterKey,
  wrapMasterKey,
} from './profileVaultCrypto';
import { resetPinFailures } from './profileVaultPinFailures';
import { setSessionMasterKey } from './profileVaultSession';
import { persistProfileVault } from './profileVaultLifecycle';
import {
  base64ToBytes,
  bytesToBase64,
  loadIndex,
  loadProfileRecordById,
  saveIndex,
  saveProfileRecordById,
  setLastProfileId,
} from './profileVaultStorage';
import {
  INDEX_SCHEMA,
  PROFILE_SCHEMA,
  type ProfileMeta,
  type ProfileRecord,
  type ResealProfileResult,
  type UnlockProfileResult,
} from './profileVaultTypes';

export async function verifyBackupIntegrityWithPassword(
  profileId: string,
  password: string,
  backup: AppDataBackup,
): Promise<'ok' | 'wrong_password' | 'unsigned' | 'tampered' | 'profile_not_found'> {
  const record = loadProfileRecordById(profileId);
  if (!record) return 'profile_not_found';
  if (!backup.integrity) return 'unsigned';

  const masterKey = await unwrapMasterKey(
    password,
    base64ToBytes(record.passwordSalt),
    record.passwordWrap,
    record.passwordKdf,
  );
  if (!masterKey) return 'wrong_password';

  const ok = await verifyBackupIntegrity(backup, masterKey);
  return ok ? 'ok' : 'tampered';
}

export async function verifyProfilePassword(profileId: string, password: string): Promise<boolean> {
  const record = loadProfileRecordById(profileId);
  if (!record || !password) return false;
  const kdf = resolveKdfParams(record.passwordKdf);
  const derivedKey = await deriveAesKey(password, base64ToBytes(record.passwordSalt), kdf);
  const verifier = await keyVerifier(derivedKey);
  if (verifier !== record.passwordVerifier) return false;
  const masterKey = await unwrapMasterKey(
    password,
    base64ToBytes(record.passwordSalt),
    record.passwordWrap,
    record.passwordKdf,
  );
  return masterKey != null;
}

export async function completeProfileUnlock(
  profileId: string,
  record: ProfileRecord,
  masterKey: CryptoKey,
  backup: AppDataBackup,
): Promise<UnlockProfileResult> {
  setSessionMasterKey(masterKey);
  setSessionProfile(profileId, record.username);
  setLastProfileId(profileId);
  resetPinFailures(profileId);

  const localWallets = loadMyWalletsLocal();
  const mergedWallets = mergeMyWalletLists(backup.myWallets ?? [], localWallets);
  const nextBackup =
    mergedWallets.length > (backup.myWallets?.length ?? 0)
      ? { ...backup, myWallets: mergedWallets, exportedAt: new Date().toISOString() }
      : backup;

  enableProfileProtectedMode();
  const restored = applyAppDataBackup(nextBackup);
  if (nextBackup !== backup) {
    void persistProfileVault(nextBackup);
  }
  if (restored.errors.length > 0) {
    return { ok: true, reason: 'ok', restoreWarnings: restored.errors };
  }
  return { ok: true, reason: 'ok' };
}

export async function resealProfileVault(
  profileId: string,
  password: string,
  backup: AppDataBackup,
): Promise<ResealProfileResult> {
  const record = loadProfileRecordById(profileId);
  if (!record) return { ok: false, reason: 'profile_not_found' };

  const masterKey = await unwrapMasterKey(
    password,
    base64ToBytes(record.passwordSalt),
    record.passwordWrap,
    record.passwordKdf,
  );
  if (!masterKey) return { ok: false, reason: 'wrong_password' };

  backup.exportedAt = new Date().toISOString();
  try {
    saveProfileRecordById({
      ...record,
      vault: await encryptVault(masterKey, backup),
      pinSalt: undefined,
      pinWrap: undefined,
      pinVerifier: undefined,
      pinLength: undefined,
      pinKdf: undefined,
      pinFailCount: 0,
      pinLockedUntil: undefined,
      pinLockLevel: 0,
    });
    return { ok: true };
  } catch {
    return { ok: false, reason: 'save_failed' };
  }
}

export async function setupProfile(input: {
  username: string;
  password: string;
  email?: string;
  initialData?: AppDataBackup;
}): Promise<{ recoveryCode: string; profileId: string }> {
  const username = input.username.trim();
  if (!username) throw new Error('Укажите логин');
  if (input.password.length < 8) throw new Error('Пароль должен быть не короче 8 символов');

  const index = loadIndex();
  const duplicate = index.profiles.some(
    (profile) => profile.username.toLowerCase() === username.toLowerCase(),
  );
  if (duplicate) throw new Error('Профиль с таким логином уже существует');

  const id = crypto.randomUUID();
  const masterKey = await generateMasterKey();
  const passwordSalt = randomSalt();
  const recoverySalt = randomSalt();
  const recoveryCode = generateRecoveryCode();
  const normalizedRecovery = normalizeRecoveryCode(recoveryCode);

  const passwordResult = await wrapMasterKey(masterKey, input.password, passwordSalt);
  const recoveryResult = await wrapMasterKey(masterKey, normalizedRecovery, recoverySalt);

  const isFirstProfile = index.profiles.length === 0;
  const backup =
    input.initialData ??
    (isFirstProfile ? loadAppDataFromLocalStorage() : createEmptyAppDataBackup());
  backup.exportedAt = new Date().toISOString();

  const meta: ProfileMeta = {
    id,
    username,
    email: input.email?.trim() ?? '',
    createdAt: new Date().toISOString(),
  };

  const record: ProfileRecord = {
    schema: PROFILE_SCHEMA,
    id,
    username,
    email: meta.email,
    createdAt: meta.createdAt,
    passwordSalt: bytesToBase64(passwordSalt),
    passwordVerifier: passwordResult.verifier,
    recoverySalt: bytesToBase64(recoverySalt),
    recoveryVerifier: recoveryResult.verifier,
    passwordWrap: passwordResult.wrap,
    recoveryWrap: recoveryResult.wrap,
    passwordKdf: passwordResult.kdf,
    recoveryKdf: recoveryResult.kdf,
    vault: await encryptVault(masterKey, backup),
  };

  saveProfileRecordById(record);
  saveIndex({
    schema: INDEX_SCHEMA,
    lastProfileId: id,
    profiles: [meta, ...index.profiles],
  });

  setSessionMasterKey(masterKey);
  setSessionProfile(id, username);
  applyAppDataBackup(backup);
  enableProfileProtectedMode();

  return { recoveryCode: formatRecoveryCode(recoveryCode), profileId: id };
}

export async function unlockProfileDetailed(
  profileId: string,
  password: string,
): Promise<UnlockProfileResult> {
  const record = loadProfileRecordById(profileId);
  if (!record || !password) return { ok: false, reason: 'profile_not_found' };

  const masterKey = await unwrapMasterKey(
    password,
    base64ToBytes(record.passwordSalt),
    record.passwordWrap,
    record.passwordKdf,
  );
  if (!masterKey) return { ok: false, reason: 'wrong_password' };

  try {
    const backup = await decryptVault(masterKey, record.vault);
    // Apply vault first; only then persist KDF upgrade. A failed apply must leave
    // the on-disk/localStorage wrap on legacy so the next login still works.
    const unlocked = await completeProfileUnlock(profileId, record, masterKey, backup);
    if (!unlocked.ok) return unlocked;

    const nextRecord = await maybeRewrapSecret(record, masterKey, password, 'password');
    if (nextRecord !== record) {
      try {
        saveProfileRecordById(nextRecord);
        await flushProfileVaultDiskPersist();
      } catch (err) {
        console.warn('[profileVault] KDF upgrade persist failed — staying on legacy wrap', err);
      }
    }
    return unlocked;
  } catch {
    return { ok: false, reason: 'vault_unreadable' };
  }
}

export async function unlockProfile(profileId: string, password: string): Promise<boolean> {
  const result = await unlockProfileDetailed(profileId, password);
  return result.ok;
}

export async function verifyRecoveryCode(profileId: string, code: string): Promise<boolean> {
  const record = loadProfileRecordById(profileId);
  if (!record) return false;

  const masterKey = await unwrapMasterKey(
    normalizeRecoveryCode(code),
    base64ToBytes(record.recoverySalt),
    record.recoveryWrap,
    record.recoveryKdf,
  );
  return masterKey != null;
}

export async function resetPasswordWithRecovery(
  profileId: string,
  code: string,
  newPassword: string,
): Promise<boolean> {
  const record = loadProfileRecordById(profileId);
  if (!record) return false;
  if (newPassword.length < 8) return false;

  const masterKey = await unwrapMasterKey(
    normalizeRecoveryCode(code),
    base64ToBytes(record.recoverySalt),
    record.recoveryWrap,
    record.recoveryKdf,
  );
  if (!masterKey) return false;

  let backup: AppDataBackup;
  try {
    backup = await decryptVault(masterKey, record.vault);
  } catch {
    return false;
  }

  const passwordSalt = randomSalt();
  const passwordResult = await wrapMasterKey(masterKey, newPassword, passwordSalt, CURRENT_KDF);
  let next: ProfileRecord = {
    ...record,
    passwordSalt: bytesToBase64(passwordSalt),
    passwordVerifier: passwordResult.verifier,
    passwordWrap: passwordResult.wrap,
    passwordKdf: passwordResult.kdf,
    vault: await encryptVault(masterKey, backup),
  };
  next = await maybeRewrapSecret(
    next,
    masterKey,
    normalizeRecoveryCode(code),
    'recovery',
  );

  saveProfileRecordById(next);
  setSessionMasterKey(masterKey);
  setSessionProfile(profileId, record.username);
  setLastProfileId(profileId);
  applyAppDataBackup(backup);
  enableProfileProtectedMode();
  return true;
}

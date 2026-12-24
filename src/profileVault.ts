export { LEGACY_PROFILE_STORAGE_KEY, PROFILES_INDEX_KEY } from '@/profileVaultKeys';

export type {
  ProfileRecord,
  ProfileMeta,
  PinLockStatus,
  UnlockProfileReason,
  UnlockProfileResult,
  ResealProfileResult,
  PinSetupResult,
  PinUnlockReason,
  PinUnlockResult,
} from './profileVault/profileVaultTypes';

export {
  listProfiles,
  hasProfile,
  getLastProfileId,
  findProfileByUsername,
  getProfileMeta,
  getProfilePinLength,
  shouldSuggestLongerPin,
  isProfileUnlocked,
} from './profileVault/profileVaultStorage';

export { getSessionProfileId, getSessionUsername } from '@/profileSession';
export {
  isUnlockPin,
  isValidPin,
  PIN_LENGTH,
  PIN_LENGTHS,
  MAX_PIN_LENGTH,
} from '@/pinFormat';
export type { PinLength } from '@/pinFormat';

export {
  PIN_ATTEMPTS_BEFORE_LOCK,
  PIN_LOCKOUT_DELAYS_MS,
  pinLockDelayMsForLevel,
  getPinLockStatus,
  hasPinEnabled,
  unlockProfileWithPinDetailed,
  unlockProfileWithPin,
  setupPin,
  setupPinWithActiveSession,
  clearProfilePin,
  setupPinForSession,
  changePinForSession,
  disablePinForSession,
} from './profileVault/profileVaultPin';

export {
  verifyBackupIntegrityWithPassword,
  verifyProfilePassword,
  resealProfileVault,
  setupProfile,
  unlockProfileDetailed,
  unlockProfile,
  verifyRecoveryCode,
  resetPasswordWithRecovery,
} from './profileVault/profileVaultAuth';

export { getSessionMasterKey } from './profileVault/profileVaultSession';

export {
  persistProfileVault,
  scheduleProfileVaultPersist,
  flushPendingProfileVault,
  lockProfileAsync,
  lockProfile,
  deleteProfile,
  changePassword,
} from './profileVault/profileVaultLifecycle';

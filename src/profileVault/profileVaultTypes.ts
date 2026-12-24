import type { JournalChartSettings } from '@/preferencesStorage';
import type { MultiChartSettings } from '@/multiChartsStorage';
import type { PinLength, UnlockPinLength } from '@/pinFormat';
import type { KdfParams } from '@/profileCrypto';

export const PROFILE_SCHEMA = 2;
export const INDEX_SCHEMA = 1;

export type EncryptedBlob = { iv: string; data: string };

export type ProfileRecord = {
  schema: number;
  id: string;
  username: string;
  email: string;
  createdAt: string;
  passwordSalt: string;
  passwordVerifier: string;
  recoverySalt: string;
  recoveryVerifier: string;
  passwordWrap: EncryptedBlob;
  recoveryWrap: EncryptedBlob;
  vault: EncryptedBlob;
  pinSalt?: string;
  pinVerifier?: string;
  pinWrap?: EncryptedBlob;
  pinLength?: PinLength | UnlockPinLength;
  pinFailCount?: number;
  pinLockedUntil?: string;
  /** How many PIN lockouts have been applied (escalates delay). */
  pinLockLevel?: number;
  /** KDF for password wrap (missing = legacy v1 / 210k). */
  passwordKdf?: KdfParams;
  pinKdf?: KdfParams;
  recoveryKdf?: KdfParams;
  journalCharts?: JournalChartSettings;
  multiCharts?: MultiChartSettings;
};

export type ProfileMeta = {
  id: string;
  username: string;
  email: string;
  createdAt: string;
};

export type ProfilesIndex = {
  schema: number;
  lastProfileId: string | null;
  profiles: ProfileMeta[];
  updatedAt?: string;
};

export type PinLockStatus = {
  locked: boolean;
  lockedUntil: Date | null;
  remainingAttempts: number;
  lockLevel: number;
  nextLockDelayMs: number;
};

export type UnlockProfileReason =
  | 'ok'
  | 'profile_not_found'
  | 'wrong_password'
  | 'vault_unreadable'
  | 'restore_failed';

export type UnlockProfileResult = {
  ok: boolean;
  reason: UnlockProfileReason;
  restoreWarnings?: string[];
};

export type ResealProfileResult =
  | { ok: true }
  | { ok: false; reason: 'profile_not_found' | 'wrong_password' | 'save_failed' };

export type PinSetupResult =
  | { ok: true }
  | {
      ok: false;
      reason:
        | 'invalid_pin'
        | 'profile_not_found'
        | 'wrong_password'
        | 'not_logged_in'
        | 'save_failed'
        | 'pin_verify_failed'
        | 'vault_mismatch';
    };

export type PinUnlockReason =
  | 'ok'
  | 'invalid_pin'
  | 'locked'
  | 'no_pin'
  | 'wrong_pin'
  | 'vault_unreadable';

export type PinUnlockResult = {
  ok: boolean;
  reason: PinUnlockReason;
  restoreWarnings?: string[];
};

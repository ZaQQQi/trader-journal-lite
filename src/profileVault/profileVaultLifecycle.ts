import type { AppDataBackup } from '@/appDataBackup';
import { clearPlaintextAppStorage } from '@/appDataBackup';
import { clearSessionAsterCredentials } from '@/asterCredentialsSession';
import { disableProfileProtectedMode } from '@/profileProtectedMode';
import { wipeLocalDataFiles } from '@/wipeLocalData';
import { clearSessionProfile, getSessionProfileId } from '@/profileSession';
import { CURRENT_KDF, randomSalt } from '@/profileCrypto';
import { scheduleProfileVaultDiskPersist } from '@/profileVaultSync';
import { normalizeJournalChartSettings } from '@/journalChartsStorage';
import { loadProfileChartSettings } from '@/profileChartStore';
import {
  loadProfileMultiChartSettings,
  normalizeMultiChartSettings,
} from '@/multiChartsStorage';

import { encryptVault, unwrapMasterKey, wrapMasterKey } from './profileVaultCrypto';
import { getSessionMasterKey, setSessionMasterKey } from './profileVaultSession';
import {
  base64ToBytes,
  bytesToBase64,
  loadIndex,
  loadProfileRecordById,
  profileStorageKey,
  saveIndex,
  saveProfileRecordById,
} from './profileVaultStorage';
import { INDEX_SCHEMA } from './profileVaultTypes';

export async function persistProfileVault(backup: AppDataBackup): Promise<void> {
  const activeProfileId = getSessionProfileId();
  const sessionKey = getSessionMasterKey();
  if (!sessionKey || !activeProfileId) return;
  const record = loadProfileRecordById(activeProfileId);
  if (!record) return;

  backup.exportedAt = new Date().toISOString();
  const charts = normalizeJournalChartSettings(
    loadProfileChartSettings(activeProfileId) ?? record.journalCharts ?? backup.journalCharts,
  );
  const multiCharts = normalizeMultiChartSettings(
    loadProfileMultiChartSettings(activeProfileId) ?? record.multiCharts ?? backup.multiCharts,
  );
  const backupWithCharts = { ...backup, journalCharts: charts, multiCharts };
  saveProfileRecordById({
    ...record,
    journalCharts: charts,
    multiCharts,
    vault: await encryptVault(sessionKey, backupWithCharts),
  });
}

let pendingVaultBackup: AppDataBackup | null = null;
let persistVaultTimer: ReturnType<typeof setTimeout> | null = null;

export function scheduleProfileVaultPersist(backup: AppDataBackup, delayMs = 2000): void {
  pendingVaultBackup = backup;
  if (persistVaultTimer != null) clearTimeout(persistVaultTimer);
  persistVaultTimer = setTimeout(() => {
    void flushPendingProfileVault();
  }, delayMs);
}

export async function flushPendingProfileVault(): Promise<void> {
  if (persistVaultTimer != null) {
    clearTimeout(persistVaultTimer);
    persistVaultTimer = null;
  }
  if (!pendingVaultBackup) return;
  const backup = pendingVaultBackup;
  pendingVaultBackup = null;
  await persistProfileVault(backup);
}

export async function lockProfileAsync(backup?: AppDataBackup): Promise<void> {
  const activeProfileId = getSessionProfileId();
  const sessionKey = getSessionMasterKey();
  if (backup && sessionKey && activeProfileId) {
    await flushPendingProfileVault();
    await persistProfileVault(backup);
  } else {
    await flushPendingProfileVault();
  }

  setSessionMasterKey(null);
  clearSessionProfile();
  clearPlaintextAppStorage();
  clearSessionAsterCredentials();
  await wipeLocalDataFiles();
}

export function lockProfile(backup?: AppDataBackup): void {
  void lockProfileAsync(backup);
}

export function deleteProfile(profileId: string): void {
  localStorage.removeItem(profileStorageKey(profileId));
  const index = loadIndex();
  const profiles = index.profiles.filter((p) => p.id !== profileId);
  const lastProfileId =
    index.lastProfileId === profileId ? (profiles[0]?.id ?? null) : index.lastProfileId;
  saveIndex({ schema: INDEX_SCHEMA, lastProfileId, profiles });

  if (getSessionProfileId() === profileId) {
    setSessionMasterKey(null);
    clearSessionProfile();
    clearPlaintextAppStorage();
    clearSessionAsterCredentials();
    disableProfileProtectedMode();
  }
  scheduleProfileVaultDiskPersist();
}

export async function changePassword(
  profileId: string,
  currentPassword: string,
  newPassword: string,
): Promise<boolean> {
  const record = loadProfileRecordById(profileId);
  if (!record || newPassword.length < 8) return false;

  const masterKey = await unwrapMasterKey(
    currentPassword,
    base64ToBytes(record.passwordSalt),
    record.passwordWrap,
    record.passwordKdf,
  );
  if (!masterKey) return false;

  const passwordSalt = randomSalt();
  const passwordResult = await wrapMasterKey(masterKey, newPassword, passwordSalt, CURRENT_KDF);
  saveProfileRecordById({
    ...record,
    passwordSalt: bytesToBase64(passwordSalt),
    passwordVerifier: passwordResult.verifier,
    passwordWrap: passwordResult.wrap,
    passwordKdf: passwordResult.kdf,
  });

  if (getSessionProfileId() === profileId) {
    setSessionMasterKey(masterKey);
  }
  return true;
}

/**
 * PIN failure counters — shared by auth unlock and PIN flows (avoids Auth↔Pin cycle).
 */
import { flushProfileVaultDiskPersist } from '@/profileVaultSync';
import { loadProfileRecordById, saveProfileRecordById } from './profileVaultStorage';

export function resetPinFailures(profileId: string): void {
  const record = loadProfileRecordById(profileId);
  if (!record) return;
  if (!record.pinFailCount && !record.pinLockedUntil && !record.pinLockLevel) return;
  saveProfileRecordById({
    ...record,
    pinFailCount: 0,
    pinLockedUntil: undefined,
    pinLockLevel: 0,
  });
  void flushProfileVaultDiskPersist();
}

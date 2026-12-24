export const PENDING_RECOVERY_KEY = 'trade-journal:pending-recovery:v1';

export type PendingRecovery = { code: string; username: string };

export function readPendingRecovery(): PendingRecovery | null {
  try {
    const raw = sessionStorage.getItem(PENDING_RECOVERY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingRecovery;
    if (!parsed.code || !parsed.username) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writePendingRecovery(payload: PendingRecovery): void {
  sessionStorage.setItem(PENDING_RECOVERY_KEY, JSON.stringify(payload));
}

export function clearPendingRecovery(): void {
  sessionStorage.removeItem(PENDING_RECOVERY_KEY);
}

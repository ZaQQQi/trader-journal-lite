import { NOTEPAD_STORAGE_KEY } from '@/notepadStorage';
import { LEGACY_PROFILE_STORAGE_KEY } from '@/profileVault';

/** Keys included in full emergency archive (browser localStorage). */
const EXCLUDED_STORAGE_KEYS = new Set([
  'trade-journal:api-token:v1',
  'trade-journal:pending-recovery:v1',
  'trade-journal:multi-charts-detached',
]);

const PIN_BACKUP_FIELDS = [
  'pinSalt',
  'pinVerifier',
  'pinWrap',
  'pinLength',
  'pinFailCount',
  'pinLockedUntil',
  'pinLockLevel',
  'pinKdf',
] as const;

export function shouldIncludeBrowserStorageKey(key: string): boolean {
  if (EXCLUDED_STORAGE_KEYS.has(key)) return false;
  return (
    key.startsWith('trade-journal:') ||
    key.startsWith('hyperliquid') ||
    key.startsWith('aster-')
  );
}

function isProfileStorageKey(key: string): boolean {
  return key === LEGACY_PROFILE_STORAGE_KEY || key.startsWith(`${LEGACY_PROFILE_STORAGE_KEY}:`);
}

/** Remove offline-bruteforceable PIN material from portable backups. */
export function stripPinFromProfileRecordJson(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (typeof parsed !== 'object' || parsed === null) return raw;
    if (typeof parsed.schema !== 'number' || typeof parsed.id !== 'string') return raw;

    let changed = false;
    for (const field of PIN_BACKUP_FIELDS) {
      if (field in parsed) {
        delete parsed[field];
        changed = true;
      }
    }
    return changed ? JSON.stringify(parsed) : raw;
  } catch {
    return raw;
  }
}

/** Strip Aster privateKey from localStorage snapshots / emergency archives. */
export function stripAsterPrivateKeyFromJson(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (typeof parsed !== 'object' || parsed === null) return raw;
    if (!('privateKey' in parsed)) return raw;
    return JSON.stringify({ ...parsed, privateKey: '' });
  } catch {
    return raw;
  }
}

export function sanitizeBrowserStorageSnapshot(
  snapshot: Record<string, string>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(snapshot)) {
    if (!shouldIncludeBrowserStorageKey(key)) continue;
    let next = isProfileStorageKey(key) ? stripPinFromProfileRecordJson(value) : value;
    if (key.startsWith('aster-')) {
      next = stripAsterPrivateKeyFromJson(next);
    }
    out[key] = next;
  }
  return out;
}

export function exportBrowserLocalStorageSnapshot(): Record<string, string> {
  const snapshot: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (!key || !shouldIncludeBrowserStorageKey(key)) continue;
    const value = localStorage.getItem(key);
    if (value != null) snapshot[key] = value;
  }
  return sanitizeBrowserStorageSnapshot(snapshot);
}

export function applyBrowserLocalStorageSnapshot(snapshot: Record<string, string>): void {
  const sanitized = sanitizeBrowserStorageSnapshot(snapshot);
  for (const [key, value] of Object.entries(sanitized)) {
    if (!shouldIncludeBrowserStorageKey(key)) continue;
    localStorage.setItem(key, value);
  }
}

export function mergeNotepadIntoBrowserSnapshot(
  snapshot: Record<string, string>,
  notepadJson: string,
): Record<string, string> {
  if (!notepadJson.trim()) return snapshot;
  return { ...snapshot, [NOTEPAD_STORAGE_KEY]: notepadJson };
}

export function countBrowserStorageKeys(snapshot: Record<string, string>): number {
  return Object.keys(snapshot).filter(shouldIncludeBrowserStorageKey).length;
}

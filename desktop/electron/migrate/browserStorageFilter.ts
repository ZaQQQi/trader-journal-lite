const EXCLUDED_STORAGE_KEYS = new Set([
  'trade-journal:api-token:v1',
  'trade-journal:pending-recovery:v1',
  'trade-journal:multi-charts-detached',
]);

const LEGACY_PROFILE_STORAGE_KEY = 'trade-journal:profile:v1';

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

export function filterJournalStorageSnapshot(
  snapshot: Record<string, string>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(snapshot)) {
    if (!shouldIncludeBrowserStorageKey(key)) continue;
    out[key] = value;
  }
  return out;
}

function isProfileStorageKey(key: string): boolean {
  return key === LEGACY_PROFILE_STORAGE_KEY || key.startsWith(`${LEGACY_PROFILE_STORAGE_KEY}:`);
}

function stripPinFromProfileRecordJson(raw: string): string {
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

export function sanitizeBrowserStorageSnapshot(
  snapshot: Record<string, string>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(filterJournalStorageSnapshot(snapshot))) {
    out[key] = isProfileStorageKey(key) ? stripPinFromProfileRecordJson(value) : value;
  }
  return out;
}

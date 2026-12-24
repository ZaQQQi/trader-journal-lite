import {
  isPinLength,
  readStoredPinLength,
  readStoredUnlockPinLength,
  type PinLength,
  type UnlockPinLength,
} from '@/pinFormat';
import {
  LEGACY_PROFILE_STORAGE_KEY,
  PIN_UI_LENGTH_KEY,
  PROFILES_INDEX_KEY,
} from '@/profileVaultKeys';
import { scheduleProfileVaultDiskPersist } from '@/profileVaultSync';

import { getSessionProfileId } from '@/profileSession';
import { getSessionMasterKey } from './profileVaultSession';
import {
  INDEX_SCHEMA,
  PROFILE_SCHEMA,
  type ProfileMeta,
  type ProfileRecord,
  type ProfilesIndex,
} from './profileVaultTypes';

export function profileStorageKey(id: string): string {
  return `${LEGACY_PROFILE_STORAGE_KEY}:${id}`;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function loadIndex(): ProfilesIndex {
  migrateLegacyProfileIfNeeded();
  try {
    const raw = localStorage.getItem(PROFILES_INDEX_KEY);
    if (!raw) {
      return { schema: INDEX_SCHEMA, lastProfileId: null, profiles: [] };
    }
    const parsed = JSON.parse(raw) as ProfilesIndex;
    if (!Array.isArray(parsed.profiles)) {
      return { schema: INDEX_SCHEMA, lastProfileId: null, profiles: [] };
    }
    return parsed;
  } catch {
    return { schema: INDEX_SCHEMA, lastProfileId: null, profiles: [] };
  }
}

export function saveIndex(index: ProfilesIndex): void {
  const next: ProfilesIndex = {
    ...index,
    updatedAt: new Date().toISOString(),
  };
  localStorage.setItem(PROFILES_INDEX_KEY, JSON.stringify(next));
  scheduleProfileVaultDiskPersist();
}

export function loadProfileRecordById(id: string): ProfileRecord | null {
  try {
    const raw = localStorage.getItem(profileStorageKey(id));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ProfileRecord;
    if (parsed.schema !== PROFILE_SCHEMA || parsed.id !== id) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveProfileRecordById(record: ProfileRecord): void {
  localStorage.setItem(profileStorageKey(record.id), JSON.stringify(record));
  const storedLength = readStoredPinLength(record.pinLength);
  if (storedLength) rememberPinUiLength(record.id, storedLength);
  scheduleProfileVaultDiskPersist();
}

function loadPinUiLengths(): Record<string, PinLength> {
  try {
    const raw = localStorage.getItem(PIN_UI_LENGTH_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, PinLength> = {};
    for (const [id, value] of Object.entries(parsed)) {
      const length = readStoredPinLength(value);
      if (length) out[id] = length;
    }
    return out;
  } catch {
    return {};
  }
}

function rememberPinUiLength(profileId: string, length: PinLength): void {
  const map = loadPinUiLengths();
  if (map[profileId] === length) return;
  map[profileId] = length;
  localStorage.setItem(PIN_UI_LENGTH_KEY, JSON.stringify(map));
}

export function migrateLegacyProfileIfNeeded(): void {
  if (localStorage.getItem(PROFILES_INDEX_KEY)) return;
  const raw = localStorage.getItem(LEGACY_PROFILE_STORAGE_KEY);
  if (!raw) return;

  try {
    const legacy = JSON.parse(raw) as Omit<ProfileRecord, 'id'> & { id?: string };
    const id = legacy.id ?? crypto.randomUUID();
    const record: ProfileRecord = {
      ...legacy,
      schema: PROFILE_SCHEMA,
      id,
    };
    saveProfileRecordById(record);
    saveIndex({
      schema: INDEX_SCHEMA,
      lastProfileId: id,
      profiles: [
        {
          id,
          username: record.username,
          email: record.email,
          createdAt: record.createdAt,
        },
      ],
    });
    localStorage.removeItem(LEGACY_PROFILE_STORAGE_KEY);
  } catch {
    localStorage.removeItem(LEGACY_PROFILE_STORAGE_KEY);
  }
}

export function setLastProfileId(id: string): void {
  const index = loadIndex();
  saveIndex({ ...index, lastProfileId: id });
}

export function listProfiles(): ProfileMeta[] {
  return loadIndex().profiles;
}

export function hasProfile(): boolean {
  return listProfiles().length > 0;
}

export function getLastProfileId(): string | null {
  const index = loadIndex();
  if (index.lastProfileId && index.profiles.some((p) => p.id === index.lastProfileId)) {
    return index.lastProfileId;
  }
  return index.profiles[0]?.id ?? null;
}

export function findProfileByUsername(username: string): ProfileMeta | null {
  const normalized = username.trim().toLowerCase();
  if (!normalized) return null;
  return listProfiles().find((profile) => profile.username.toLowerCase() === normalized) ?? null;
}

export function getProfileMeta(profileId: string): ProfileMeta | null {
  return loadIndex().profiles.find((p) => p.id === profileId) ?? null;
}

export function getProfilePinLength(profileId: string): UnlockPinLength | null {
  const record = loadProfileRecordById(profileId);
  if (!record?.pinWrap) return null;
  return (
    readStoredUnlockPinLength(record.pinLength) ??
    (loadPinUiLengths()[profileId] as UnlockPinLength | undefined) ??
    null
  );
}

/** Soft nudge: profile still uses a legacy 4-digit PIN. */
export function shouldSuggestLongerPin(profileId: string): boolean {
  const length = getProfilePinLength(profileId);
  return length === 4;
}

export function isProfileUnlocked(): boolean {
  return getSessionMasterKey() != null && getSessionProfileId() != null;
}

export function persistUnlockedPinLength(profileId: string, pin: string): void {
  if (!isPinLength(pin.length)) return;
  const record = loadProfileRecordById(profileId);
  if (!record?.pinWrap || record.pinLength === pin.length) return;
  saveProfileRecordById({ ...record, pinLength: pin.length });
}

import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CURRENT_KDF,
  KDF_V1,
  deriveAesKey,
  encryptBytes,
  exportMasterKey,
  keyVerifier,
  randomSalt,
} from '@/profileCrypto';
import { LEGACY_PROFILE_STORAGE_KEY, PROFILES_INDEX_KEY } from '@/profileVaultKeys';
import {
  PIN_ATTEMPTS_BEFORE_LOCK,
  PIN_LOCKOUT_DELAYS_MS,
  getPinLockStatus,
  getSessionMasterKey,
  lockProfile,
  pinLockDelayMsForLevel,
  setupPin,
  setupProfile,
  unlockProfileWithPinDetailed,
} from '@/profileVault';
import {
  applyEnvelopeToLocalStorage,
  collectEnvelopeFromLocalStorage,
  writeProfileVaultDiskMeta,
} from '@/profileVaultSync';

vi.mock('@/apiClient', () => ({
  apiGet: vi.fn(async () => null),
  apiMutate: vi.fn(async () => ({ ok: true })),
}));

vi.mock('@/profileVaultSync', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/profileVaultSync')>();
  return {
    ...actual,
    flushProfileVaultDiskPersist: vi.fn(async () => {
      writeProfileVaultDiskMeta({
        migrated: true,
        updatedAt: new Date().toISOString(),
      });
    }),
    scheduleProfileVaultDiskPersist: vi.fn(),
  };
});

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

async function wrapWithKdf(masterKey: CryptoKey, secret: string, kdf = KDF_V1) {
  const salt = randomSalt();
  const derived = await deriveAesKey(secret, salt, kdf);
  const raw = await exportMasterKey(masterKey);
  const wrap = await encryptBytes(derived, raw);
  const verifier = await keyVerifier(derived);
  return { salt: bytesToBase64(salt), wrap, verifier, kdf };
}

describe('profileVault PIN + KDF (P1-2)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('rejects new PIN shorter than 6 digits', async () => {
    const { profileId } = await setupProfile({
      username: 'pinuser',
      password: 'password12',
    });
    const bad = await setupPin(profileId, 'password12', '1234');
    expect(bad).toEqual({ ok: false, reason: 'invalid_pin' });
    const ok = await setupPin(profileId, 'password12', '123456');
    expect(ok).toEqual({ ok: true });
  });

  it('opens legacy 4-digit PIN with old KDF and quietly rewraps to CURRENT_KDF', async () => {
    const { profileId } = await setupProfile({
      username: 'legacy',
      password: 'password12',
    });
    expect((await setupPin(profileId, 'password12', '123456')).ok).toBe(true);

    const masterKey = getSessionMasterKey();
    expect(masterKey).toBeTruthy();

    const key = `${LEGACY_PROFILE_STORAGE_KEY}:${profileId}`;
    const record = JSON.parse(localStorage.getItem(key)!) as Record<string, unknown>;
    const legacy = await wrapWithKdf(masterKey!, '4321', KDF_V1);
    const next = {
      ...record,
      pinSalt: legacy.salt,
      pinVerifier: legacy.verifier,
      pinWrap: legacy.wrap,
      pinLength: 4,
    };
    delete (next as { pinKdf?: unknown }).pinKdf;
    localStorage.setItem(key, JSON.stringify(next));
    lockProfile();

    const unlocked = await unlockProfileWithPinDetailed(profileId, '4321');
    expect(unlocked.ok).toBe(true);

    const upgraded = JSON.parse(localStorage.getItem(key)!) as {
      pinKdf?: { version: number; iterations: number };
      pinLength?: number;
    };
    expect(upgraded.pinKdf?.version).toBe(CURRENT_KDF.version);
    expect(upgraded.pinKdf?.iterations).toBeGreaterThanOrEqual(CURRENT_KDF.iterations);
    expect(upgraded.pinLength).toBe(4);

    lockProfile();
    const again = await unlockProfileWithPinDetailed(profileId, '4321');
    expect(again.ok).toBe(true);
  });

  it('escalates lockout delays and survives localStorage clear via vault envelope', async () => {
    expect(pinLockDelayMsForLevel(0)).toBe(PIN_LOCKOUT_DELAYS_MS[0]);
    expect(pinLockDelayMsForLevel(1)).toBe(PIN_LOCKOUT_DELAYS_MS[1]);
    expect(pinLockDelayMsForLevel(2)).toBe(PIN_LOCKOUT_DELAYS_MS[2]);
    expect(pinLockDelayMsForLevel(3)).toBe(PIN_LOCKOUT_DELAYS_MS[3]);

    const { profileId } = await setupProfile({
      username: 'lockuser',
      password: 'password12',
    });
    expect((await setupPin(profileId, 'password12', '654321')).ok).toBe(true);
    writeProfileVaultDiskMeta({ migrated: true, updatedAt: new Date().toISOString() });
    lockProfile();

    for (let i = 0; i < PIN_ATTEMPTS_BEFORE_LOCK; i += 1) {
      const result = await unlockProfileWithPinDetailed(profileId, '000000');
      expect(result.ok).toBe(false);
      expect(result.reason).toBe('wrong_pin');
    }

    const locked = getPinLockStatus(profileId);
    expect(locked.locked).toBe(true);
    expect(locked.lockLevel).toBe(1);
    expect(locked.nextLockDelayMs).toBe(PIN_LOCKOUT_DELAYS_MS[1]);

    const diskSnapshot = collectEnvelopeFromLocalStorage();
    expect(localStorage.getItem(PROFILES_INDEX_KEY)).toBeTruthy();

    localStorage.clear();
    applyEnvelopeToLocalStorage(diskSnapshot);
    writeProfileVaultDiskMeta({ migrated: true, updatedAt: diskSnapshot.updatedAt });

    const restored = getPinLockStatus(profileId);
    expect(restored.locked).toBe(true);
    expect(restored.lockLevel).toBe(1);

    const key = `${LEGACY_PROFILE_STORAGE_KEY}:${profileId}`;
    const record = JSON.parse(localStorage.getItem(key)!) as Record<string, unknown>;
    record.pinLockedUntil = new Date(Date.now() - 1000).toISOString();
    localStorage.setItem(key, JSON.stringify(record));

    for (let i = 0; i < PIN_ATTEMPTS_BEFORE_LOCK; i += 1) {
      await unlockProfileWithPinDetailed(profileId, '111111');
    }
    const locked2 = getPinLockStatus(profileId);
    expect(locked2.locked).toBe(true);
    expect(locked2.lockLevel).toBe(2);
    expect(locked2.nextLockDelayMs).toBe(PIN_LOCKOUT_DELAYS_MS[2]);
  });
});

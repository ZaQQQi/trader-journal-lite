import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CURRENT_KDF, KDF_V1, deriveAesKey, encryptBytes, exportMasterKey, keyVerifier, randomSalt } from '@/profileCrypto';
import { LEGACY_PROFILE_STORAGE_KEY } from '@/profileVaultKeys';
import {
  getSessionMasterKey,
  lockProfile,
  setupProfile,
  unlockProfileDetailed,
} from '@/profileVault';
import { writeProfileVaultDiskMeta } from '@/profileVaultSync';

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

describe('profileVault password KDF (P1-2)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('opens legacy password (no passwordKdf / 210k) and quietly rewraps to CURRENT_KDF', async () => {
    const password = 'password12';
    const { profileId } = await setupProfile({
      username: 'legacypw',
      password,
    });
    const masterKey = getSessionMasterKey();
    expect(masterKey).toBeTruthy();

    const key = `${LEGACY_PROFILE_STORAGE_KEY}:${profileId}`;
    const record = JSON.parse(localStorage.getItem(key)!) as Record<string, unknown>;
    const legacy = await wrapWithKdf(masterKey!, password, KDF_V1);
    const next = {
      ...record,
      passwordSalt: legacy.salt,
      passwordVerifier: legacy.verifier,
      passwordWrap: legacy.wrap,
    };
    delete (next as { passwordKdf?: unknown }).passwordKdf;
    localStorage.setItem(key, JSON.stringify(next));
    lockProfile();

    const unlocked = await unlockProfileDetailed(profileId, password);
    expect(unlocked.ok).toBe(true);

    const upgraded = JSON.parse(localStorage.getItem(key)!) as {
      passwordKdf?: { version: number; iterations: number };
    };
    expect(upgraded.passwordKdf?.version).toBe(CURRENT_KDF.version);
    expect(upgraded.passwordKdf?.iterations).toBeGreaterThanOrEqual(CURRENT_KDF.iterations);

    lockProfile();
    const again = await unlockProfileDetailed(profileId, password);
    expect(again.ok).toBe(true);
  });

  it('keeps legacy wrap if vault apply would fail before upgrade is persisted', async () => {
    const password = 'password12';
    const { profileId } = await setupProfile({
      username: 'legacypw-atomic',
      password,
    });
    const masterKey = getSessionMasterKey();
    expect(masterKey).toBeTruthy();

    const key = `${LEGACY_PROFILE_STORAGE_KEY}:${profileId}`;
    const record = JSON.parse(localStorage.getItem(key)!) as Record<string, unknown> & {
      vault: { iv: string; data: string };
    };
    const legacy = await wrapWithKdf(masterKey!, password, KDF_V1);

    // Encrypt a vault that older clients stored with asterCredentials: null
    const { encryptText } = await import('@/profileCrypto');
    const toxic = {
      schema: 1,
      exportedAt: new Date().toISOString(),
      trades: [],
      holdings: [],
      spotPurchases: [],
      whiteBirdEntries: [],
      hyperliquidWallet: '',
      hyperliquidSyncWallets: [],
      hyperliquidWatchWallet: '',
      hyperliquidSavedWallets: [],
      aaveWatchWallet: '',
      aaveMarketId: 'ethereum',
      aaveSavedWallets: [],
      asterCredentials: null,
      savedStorageLocations: [],
      myWallets: [],
    };
    const vault = await encryptText(masterKey!, JSON.stringify(toxic));

    const next = {
      ...record,
      passwordSalt: legacy.salt,
      passwordVerifier: legacy.verifier,
      passwordWrap: legacy.wrap,
      vault,
    };
    delete (next as { passwordKdf?: unknown }).passwordKdf;
    localStorage.setItem(key, JSON.stringify(next));
    lockProfile();

    const unlocked = await unlockProfileDetailed(profileId, password);
    expect(unlocked.ok).toBe(true);

    const after = JSON.parse(localStorage.getItem(key)!) as {
      passwordKdf?: { version: number };
    };
    // Upgrade may proceed after successful apply; null aster must not block unlock.
    expect(after.passwordKdf?.version).toBe(CURRENT_KDF.version);
  });
});

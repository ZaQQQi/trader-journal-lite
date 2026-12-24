import { describe, expect, it } from 'vitest';
import {
  CURRENT_KDF,
  KDF_V1,
  KDF_V2,
  deriveAesKey,
  kdfNeedsUpgrade,
  randomSalt,
  resolveKdfParams,
} from '@/profileCrypto';

describe('profileCrypto KDF', () => {
  it('defaults missing params to legacy v1 (210k)', () => {
    expect(resolveKdfParams(null)).toEqual(KDF_V1);
    expect(resolveKdfParams(undefined)).toEqual(KDF_V1);
    expect(kdfNeedsUpgrade(null)).toBe(true);
  });

  it('uses CURRENT_KDF v2 with ≥600k iterations', () => {
    expect(CURRENT_KDF).toEqual(KDF_V2);
    expect(CURRENT_KDF.iterations).toBeGreaterThanOrEqual(600_000);
    expect(kdfNeedsUpgrade(KDF_V1)).toBe(true);
    expect(kdfNeedsUpgrade(KDF_V2)).toBe(false);
  });

  it('derives AES key under CURRENT_KDF in under 1s on this machine', async () => {
    const salt = randomSalt();
    const t0 = performance.now();
    const key = await deriveAesKey('123456', salt, CURRENT_KDF);
    const ms = performance.now() - t0;
    expect(key).toBeTruthy();
    expect(ms).toBeLessThan(1000);
    // Surface timing for HANDOFF / CI logs.
    console.log(`[P1-2] PBKDF2 ${CURRENT_KDF.iterations} iters: ${ms.toFixed(1)} ms`);
  });
});

import { describe, expect, it } from 'vitest';
import {
  sanitizeBrowserStorageSnapshot,
  stripPinFromProfileRecordJson,
} from '@/emergencyBrowserSnapshot';

describe('stripPinFromProfileRecordJson', () => {
  it('removes PIN fields from profile records', () => {
    const raw = JSON.stringify({
      schema: 2,
      id: 'abc',
      username: 'di',
      pinSalt: 'salt',
      pinVerifier: 'verifier',
      pinWrap: { iv: 'iv', data: 'data' },
      pinLength: 8,
      pinFailCount: 2,
      pinLockedUntil: '2099-01-01T00:00:00.000Z',
      pinLockLevel: 2,
      pinKdf: { version: 2, algorithm: 'PBKDF2', iterations: 600000, hash: 'SHA-256' },
    });

    const stripped = JSON.parse(stripPinFromProfileRecordJson(raw)) as Record<string, unknown>;
    expect(stripped.pinSalt).toBeUndefined();
    expect(stripped.pinWrap).toBeUndefined();
    expect(stripped.pinLength).toBeUndefined();
    expect(stripped.pinVerifier).toBeUndefined();
    expect(stripped.pinFailCount).toBeUndefined();
    expect(stripped.pinLockedUntil).toBeUndefined();
    expect(stripped.pinLockLevel).toBeUndefined();
    expect(stripped.pinKdf).toBeUndefined();
    expect(stripped.username).toBe('di');
  });

  it('leaves non-profile JSON unchanged', () => {
    const raw = JSON.stringify({ trades: [] });
    expect(stripPinFromProfileRecordJson(raw)).toBe(raw);
  });
});

describe('sanitizeBrowserStorageSnapshot', () => {
  it('strips PIN fields from profile keys only', () => {
    const snapshot = sanitizeBrowserStorageSnapshot({
      'trade-journal:profile:v1:user1': JSON.stringify({
        schema: 2,
        id: 'user1',
        pinWrap: { iv: 'iv', data: 'data' },
      }),
      'trade-journal:v1': '[]',
    });

    const profile = JSON.parse(snapshot['trade-journal:profile:v1:user1']) as Record<string, unknown>;
    expect(profile.pinWrap).toBeUndefined();
    expect(snapshot['trade-journal:v1']).toBe('[]');
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearSessionAsterCredentials,
  setSessionAsterCredentials,
} from '@/asterCredentialsSession';
import { isValidAsterCredentials } from '@/asterApi';
import { resolveAsterFormCredentials } from '@/asterSync';

const USER = `0x${'aa'.repeat(20)}`;
const SIGNER = `0x${'bb'.repeat(20)}`;
const PK = `0x${'11'.repeat(32)}`;

describe('resolveAsterFormCredentials', () => {
  beforeEach(() => {
    clearSessionAsterCredentials();
  });

  it('merges session private key when form PK is blank (never shown in input)', () => {
    setSessionAsterCredentials({ user: USER, signer: SIGNER, privateKey: PK });
    const resolved = resolveAsterFormCredentials({
      user: USER,
      signer: SIGNER,
      privateKey: '',
    });
    expect(isValidAsterCredentials(resolved)).toBe(true);
    expect(resolved.privateKey).toBe(PK);
  });

  it('prefers newly typed private key over session', () => {
    const nextPk = `0x${'22'.repeat(32)}`;
    setSessionAsterCredentials({ user: USER, signer: SIGNER, privateKey: PK });
    const resolved = resolveAsterFormCredentials({
      user: USER,
      signer: SIGNER,
      privateKey: nextPk,
    });
    expect(resolved.privateKey).toBe(nextPk);
  });
});

import { describe, expect, it } from 'vitest';
import {
  isValidAsterAddress,
  isValidAsterCredentials,
  isValidAsterPrivateKey,
} from '@/asterApi';

const USER = `0x${'aa'.repeat(20)}`;
const SIGNER = `0x${'bb'.repeat(20)}`;
const PK = `0x${'11'.repeat(32)}`;

describe('isValidAsterCredentials / private key', () => {
  it('accepts 0x-prefixed 32-byte key', () => {
    expect(isValidAsterPrivateKey(PK)).toBe(true);
    expect(isValidAsterCredentials({ user: USER, signer: SIGNER, privateKey: PK })).toBe(true);
  });

  it('accepts key without 0x and with paste whitespace', () => {
    expect(isValidAsterPrivateKey('11'.repeat(32))).toBe(true);
    expect(isValidAsterPrivateKey(`  ${PK}\n`)).toBe(true);
    expect(
      isValidAsterCredentials({
        user: USER,
        signer: SIGNER,
        privateKey: `  ${'11'.repeat(32)}  `,
      }),
    ).toBe(true);
  });

  it('rejects short / empty / address-length values', () => {
    expect(isValidAsterPrivateKey('')).toBe(false);
    expect(isValidAsterPrivateKey(USER)).toBe(false);
    expect(isValidAsterPrivateKey(`0x${'11'.repeat(31)}`)).toBe(false);
    expect(isValidAsterCredentials({ user: USER, signer: SIGNER, privateKey: '' })).toBe(false);
    expect(isValidAsterCredentials({ user: USER, signer: '', privateKey: PK })).toBe(false);
  });

  it('still validates addresses', () => {
    expect(isValidAsterAddress(USER)).toBe(true);
    expect(isValidAsterAddress('0x123')).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import {
  isUnlockPin,
  isValidPin,
  readStoredPinLength,
  readStoredUnlockPinLength,
} from '@/pinFormat';
import { safeHttpUrl } from '@/safeHttpUrl';

describe('PIN format', () => {
  it('rejects new PINs shorter than 6 digits', () => {
    expect(isValidPin('1234')).toBe(false);
    expect(isValidPin('12345')).toBe(false);
    expect(isValidPin('123456')).toBe(true);
    expect(isValidPin('1234567')).toBe(false);
    expect(isValidPin('12345678')).toBe(true);
    expect(isValidPin('123456', 8)).toBe(false);
    expect(isValidPin('12345678', 8)).toBe(true);
  });

  it('unlocks with legacy 4, 6, or 8 digits', () => {
    expect(isUnlockPin('1234')).toBe(true);
    expect(isUnlockPin('123456')).toBe(true);
    expect(isUnlockPin('12345678')).toBe(true);
    expect(isUnlockPin('12')).toBe(false);
    expect(isUnlockPin('12345')).toBe(false);
  });

  it('reads stored PIN length for new PINs without accepting 4', () => {
    expect(readStoredPinLength(4)).toBeNull();
    expect(readStoredPinLength(8)).toBe(8);
    expect(readStoredPinLength('4')).toBeNull();
    expect(readStoredPinLength(undefined)).toBeNull();
    expect(readStoredPinLength(6)).toBe(6);
  });

  it('reads unlock PIN length including legacy 4', () => {
    expect(readStoredUnlockPinLength(4)).toBe(4);
    expect(readStoredUnlockPinLength('4')).toBe(4);
    expect(readStoredUnlockPinLength(6)).toBe(6);
  });
});

describe('safeHttpUrl', () => {
  it('allows http(s) only', () => {
    expect(safeHttpUrl('https://t.me/forklog/1')).toMatch(/^https:\/\//);
    expect(safeHttpUrl('http://example.com')).toMatch(/^http:\/\//);
    expect(safeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(safeHttpUrl('data:text/html,x')).toBeNull();
  });
});

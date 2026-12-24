import { describe, expect, it } from 'vitest';
import {
  HYPERSCAN_PARTITION,
  isAllowedHyperScanNavigation,
  isHyperScanOrigin,
  sanitizeWebviewAttach,
} from './hyperScanWebviewPolicy.ts';

describe('hyperScanWebviewPolicy', () => {
  it('allows hyperscan origin only', () => {
    expect(isHyperScanOrigin('https://hyperscan.online/')).toBe(true);
    expect(isHyperScanOrigin('https://hyperscan.online/wallets/0x1')).toBe(true);
    expect(isHyperScanOrigin('https://hyperscan.online.evil.example/')).toBe(false);
    expect(isHyperScanOrigin('http://hyperscan.online/')).toBe(false);
    expect(isHyperScanOrigin('https://evil.example/')).toBe(false);
    expect(isHyperScanOrigin('https://hyperscan.online.evil.example/')).toBe(false);
    expect(isHyperScanOrigin('https://user@hyperscan.online@evil/')).toBe(false);
    expect(isHyperScanOrigin('file:///etc/passwd')).toBe(false);
    expect(isHyperScanOrigin('javascript:alert(1)')).toBe(false);
  });

  it('allows in-origin navigation', () => {
    expect(isAllowedHyperScanNavigation('https://hyperscan.online/login')).toBe(true);
    expect(isAllowedHyperScanNavigation('https://example.com/')).toBe(false);
  });

  it('sanitizeWebviewAttach enforces partition and safe prefs', () => {
    const webPreferences = {
      nodeIntegration: true,
      preload: '/evil.cjs',
      webviewTag: true,
    } as import('electron').WebPreferences;
    const params = {
      src: 'https://hyperscan.online/',
      partition: 'persist:trader-journal',
      allowpopups: true,
      disablewebsecurity: true,
      preloadURL: 'file:///evil.cjs',
    };
    const guestPreload = 'C:\\app\\hyperscan-guest-preload.cjs';
    const { allow } = sanitizeWebviewAttach(webPreferences, params, guestPreload);
    expect(allow).toBe(true);
    expect(params.partition).toBe(HYPERSCAN_PARTITION);
    expect(params.allowpopups).toBeUndefined();
    expect(params.disablewebsecurity).toBeUndefined();
    expect(params.preloadURL).toBeUndefined();
    expect(webPreferences.preload).toBe(guestPreload);
    expect(webPreferences.nodeIntegration).toBe(false);
    expect(webPreferences.sandbox).toBe(true);
    expect(webPreferences.webviewTag).toBe(false);
  });

  it('rejects non-hyperscan src', () => {
    const webPreferences = {} as import('electron').WebPreferences;
    const params = { src: 'https://evil.example/' };
    expect(sanitizeWebviewAttach(webPreferences, params, '/guest.cjs').allow).toBe(false);
  });
});
import { describe, expect, it } from 'vitest';
import {
  hyperScanUrlForLifecycleLog,
  isHyperScanEmbedUrl,
  isHyperScanEmbedHost,
} from './hyperScanEmbedDiagnostics.ts';

describe('hyperScanEmbedDiagnostics', () => {
  it('recognizes hyperscan host only', () => {
    expect(isHyperScanEmbedHost('hyperscan.online')).toBe(true);
    expect(isHyperScanEmbedHost('www.hyperscan.online')).toBe(true);
    expect(isHyperScanEmbedHost('liquidate.fun')).toBe(false);
  });

  it('matches embed URLs and strips query for logs', () => {
    const url = 'https://hyperscan.online/en?foo=bar#hash';
    expect(isHyperScanEmbedUrl(url)).toBe(true);
    expect(hyperScanUrlForLifecycleLog(url)).toBe('https://hyperscan.online/en');
  });

  it('ignores unrelated origins', () => {
    expect(isHyperScanEmbedUrl('https://example.com/')).toBe(false);
    expect(hyperScanUrlForLifecycleLog('https://example.com/x')).toBeNull();
  });
});
/** @vitest-environment node */
import { describe, expect, it } from 'vitest';
import {
  buildContentSecurityPolicy,
  JOURNAL_CSP_CONNECT_HOSTS,
  JOURNAL_CSP_FRAME_HOSTS,
  JOURNAL_CSP_LIQUIDATE_CONNECT_HOSTS,
} from './journalCsp.ts';

describe('CSP liquidate.fun embed hosts', () => {
  it('frame-src already allows https://liquidate.fun', () => {
    expect(JOURNAL_CSP_FRAME_HOSTS).toContain('https://liquidate.fun');
  });

  it('connect-src allows only liquidate.fun https + wss (no wildcards)', () => {
    expect([...JOURNAL_CSP_LIQUIDATE_CONNECT_HOSTS]).toEqual([
      'https://liquidate.fun',
      'wss://liquidate.fun',
    ]);
    for (const host of JOURNAL_CSP_LIQUIDATE_CONNECT_HOSTS) {
      expect(host.includes('*')).toBe(false);
      expect(JOURNAL_CSP_CONNECT_HOSTS).toContain(host);
    }
  });

  it('built connect-src includes liquidate https and wss', () => {
    const csp = buildContentSecurityPolicy(5179);
    const connect = /(?:^|;)\s*connect-src ([^;]+)/i.exec(csp)?.[1] ?? '';
    expect(connect).toMatch(/\bhttps:\/\/liquidate\.fun\b/);
    expect(connect).toMatch(/\bwss:\/\/liquidate\.fun\b/);
    expect(connect).not.toMatch(/\*\./);
  });
});

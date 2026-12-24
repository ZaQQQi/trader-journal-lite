/** @vitest-environment node */
import { describe, expect, it } from 'vitest';
import {
  buildContentSecurityPolicy,
  JOURNAL_CSP_CONNECT_HOSTS,
  JOURNAL_CSP_FRAME_HOSTS,
} from './journalCsp.ts';

describe('CSP hyperscan.online embed hosts', () => {
  it('frame-src allows https://hyperscan.online', () => {
    expect(JOURNAL_CSP_FRAME_HOSTS).toContain('https://hyperscan.online');
  });

  it('built frame-src lists hyperscan with existing hosts and no wildcards', () => {
    const csp = buildContentSecurityPolicy(5179);
    const frame = /(?:^|;)\s*frame-src ([^;]+)/i.exec(csp)?.[1] ?? '';
    expect(frame).toMatch(/\bhttps:\/\/hyperscan\.online\b/);
    expect(frame).toMatch(/\bhttps:\/\/liquidate\.fun\b/);
    expect(frame).toMatch(/\bhttps:\/\/s\.tradingview\.com\b/);
    expect(frame).not.toMatch(/\*\./);
    expect(frame).not.toMatch(/\s\*\s/);
  });

  it('connect-src does not add hyperscan (iframe is isolated)', () => {
    for (const host of JOURNAL_CSP_CONNECT_HOSTS) {
      expect(host.includes('hyperscan')).toBe(false);
    }
    const csp = buildContentSecurityPolicy(5179);
    const connect = /(?:^|;)\s*connect-src ([^;]+)/i.exec(csp)?.[1] ?? '';
    expect(connect).not.toMatch(/hyperscan\.online/);
  });
});
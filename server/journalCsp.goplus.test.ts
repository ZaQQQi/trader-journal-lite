/** @vitest-environment node */
import { describe, expect, it } from 'vitest';
import { JOURNAL_CSP_CONNECT_HOSTS } from './journalCsp.ts';

describe('GoPlus address security CSP', () => {
  it('allows the exact GoPlus API origin in connect-src', () => {
    expect(JOURNAL_CSP_CONNECT_HOSTS).toContain('https://api.gopluslabs.io');
  });
});

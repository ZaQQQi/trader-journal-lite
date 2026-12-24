import { describe, expect, it } from 'vitest';
import { isDeployConfirmed } from './deploySafeLib.mjs';

describe('isDeployConfirmed', () => {
  it('allows --dry-run without --confirm', () => {
    expect(isDeployConfirmed(['--dry-run'], {})).toBe(true);
  });

  it('allows --confirm', () => {
    expect(isDeployConfirmed(['--confirm'], {})).toBe(true);
  });

  it('allows TJ_DEPLOY_CONFIRM=1', () => {
    expect(isDeployConfirmed([], { TJ_DEPLOY_CONFIRM: '1' })).toBe(true);
  });

  it('refuses bare deploy (no confirm)', () => {
    expect(isDeployConfirmed([], {})).toBe(false);
    expect(isDeployConfirmed(['--ui-only'], {})).toBe(false);
  });
});

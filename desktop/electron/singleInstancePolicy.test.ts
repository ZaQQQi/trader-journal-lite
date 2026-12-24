import { describe, expect, it } from 'vitest';
import { resolveSingleInstanceOutcome, shouldReadWindowState } from './singleInstancePolicy';

describe('single instance and window lifecycle policy', () => {
  it('exits cleanly when another instance owns the lock', () => {
    expect(resolveSingleInstanceOutcome(false)).toEqual({
      action: 'exit',
      exitCode: 0,
      event: 'second-instance-exit',
    });
  });

  it('does not access window state after destruction', () => {
    expect(shouldReadWindowState(true)).toBe(false);
    expect(shouldReadWindowState(false)).toBe(true);
  });
});

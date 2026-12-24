import { describe, expect, it } from 'vitest';
import { decideVendorDepsAction } from './ensure-vendor-deps.mjs';

describe('vendor dependency stamp decision', () => {
  it('skips install only when both the stamp and vite package are present', () => {
    expect(decideVendorDepsAction(true, true)).toBe('up_to_date');
    expect(decideVendorDepsAction(false, true)).toBe('install');
    expect(decideVendorDepsAction(true, false)).toBe('install');
  });
});

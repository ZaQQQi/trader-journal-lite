import { describe, expect, it } from 'vitest';
import { shouldReloadAppOnFocusExisting } from './focusExistingPolicy.ts';

describe('tray / second-instance focus', () => {
  it('does not reload when main BrowserWindow is still alive (minimize → tray)', () => {
    expect(shouldReloadAppOnFocusExisting(true)).toBe(false);
  });

  it('creates/loads app only when there is no live main window', () => {
    expect(shouldReloadAppOnFocusExisting(false)).toBe(true);
  });
});

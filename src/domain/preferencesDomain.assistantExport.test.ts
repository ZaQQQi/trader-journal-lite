import { describe, expect, it } from 'vitest';
import { parsePreferences } from '@/domain/preferencesDomain';

describe('preferences assistantExport', () => {
  it('defaults assistant export off', () => {
    const prefs = parsePreferences(JSON.stringify({ theme: 'slate' }));
    expect(prefs.assistantExportEnabled).toBe(false);
    expect(prefs.assistantExportLastAt).toBeNull();
  });

  it('round-trips enabled + lastAt', () => {
    const prefs = parsePreferences(
      JSON.stringify({
        assistantExportEnabled: true,
        assistantExportLastAt: '2026-10-30T16:00:00.000Z',
      }),
    );
    expect(prefs.assistantExportEnabled).toBe(true);
    expect(prefs.assistantExportLastAt).toBe('2026-10-30T16:00:00.000Z');
  });
});

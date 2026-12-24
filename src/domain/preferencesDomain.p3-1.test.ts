import { describe, expect, it } from 'vitest';
import { parsePreferences } from '@/domain/preferencesDomain';
import { DEFAULT_JOURNAL_TABLE_COLUMNS } from '@/preferencesStorageTypes';

describe('preferences P3-1 layout', () => {
  it('defaults to classic layout', () => {
    const prefs = parsePreferences(JSON.stringify({ theme: 'slate' }));
    expect(prefs.layout).toBe('classic');
    expect(prefs.journalGroupBy).toBe('none');
    expect(prefs.journalTableColumns).toEqual(DEFAULT_JOURNAL_TABLE_COLUMNS);
  });

  it('round-trips layout, groupBy and columns', () => {
    const prefs = parsePreferences(
      JSON.stringify({
        layout: 'terminal',
        journalGroupBy: 'venue',
        journalTableColumns: ['time', 'pnl', 'instrument'],
      }),
    );
    expect(prefs.layout).toBe('terminal');
    expect(prefs.journalGroupBy).toBe('venue');
    expect(prefs.journalTableColumns).toEqual(['time', 'pnl', 'instrument']);
  });

  it('rejects unknown layout ids', () => {
    const prefs = parsePreferences(JSON.stringify({ layout: 'neon-grid' }));
    expect(prefs.layout).toBe('classic');
  });
});

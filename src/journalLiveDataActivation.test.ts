import { describe, expect, it } from 'vitest';
import { shouldLoadJournalLiveData } from '@/journalLiveDataActivation';

describe('shouldLoadJournalLiveData', () => {
  it('enables live data on journal and analytics after storage is ready', () => {
    expect(shouldLoadJournalLiveData(true, 'journal')).toBe(true);
    expect(shouldLoadJournalLiveData(true, 'analytics')).toBe(true);
    expect(shouldLoadJournalLiveData(true, 'paperBots')).toBe(false);
    expect(shouldLoadJournalLiveData(false, 'analytics')).toBe(false);
    expect(shouldLoadJournalLiveData(true, 'dashboard')).toBe(false);
  });
});

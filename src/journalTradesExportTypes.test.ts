import { describe, expect, it } from 'vitest';
import {
  DEFAULT_JOURNAL_TRADES_EXPORT,
  parseJournalTradesExport,
  prepareJournalTradesExportBeforeSave,
  shouldSendJournalTradesExportNow,
} from '@/journalTradesExportTypes';

describe('journalTradesExportTypes', () => {
  it('defaults to 08:50 Europe/Minsk', () => {
    expect(DEFAULT_JOURNAL_TRADES_EXPORT.sendTime).toBe('08:50');
    expect(DEFAULT_JOURNAL_TRADES_EXPORT.sendTimes).toEqual(['08:50']);
    expect(DEFAULT_JOURNAL_TRADES_EXPORT.timezone).toBe('Europe/Minsk');
    expect(DEFAULT_JOURNAL_TRADES_EXPORT.chatId).toBe('');
  });

  it('prepare keeps chat id digits and sorts send times for disk', () => {
    const prepared = prepareJournalTradesExportBeforeSave({
      ...DEFAULT_JOURNAL_TRADES_EXPORT,
      chatId: '123456789',
      sendTimes: ['23:00', '08:50'],
    });
    expect(prepared.chatId).toBe('123456789');
    expect(prepared.sendTimes[0]).toBe('08:50');
    expect(prepared.sendTimes[1]).toBe('23:00');
  });

  it('parse recovers defaults on garbage', () => {
    expect(parseJournalTradesExport('not-json').timezone).toBe('Europe/Minsk');
  });

  it('shouldSend requires enabled + botId + due slot', () => {
    const now = new Date('2026-11-03T05:50:30.000Z'); // 08:50:30 Minsk
    expect(
      shouldSendJournalTradesExportNow(
        {
          ...DEFAULT_JOURNAL_TRADES_EXPORT,
          enabled: true,
          botId: 'bot-1',
          lastSentDateKey: null,
          lastSentDailyTimes: [],
        },
        now,
      ),
    ).toBe(true);
    expect(
      shouldSendJournalTradesExportNow(
        { ...DEFAULT_JOURNAL_TRADES_EXPORT, enabled: true, botId: '' },
        now,
      ),
    ).toBe(false);
  });
});

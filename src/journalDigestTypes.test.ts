import { describe, expect, it } from 'vitest';
import {
  dateKeyInTimezone,
  parseJournalTelegramDigest,
  shouldSendJournalDigestNow,
  type JournalTelegramDigestConfig,
} from './journalDigestTypes';

const base: JournalTelegramDigestConfig = {
  enabled: true,
  botId: 'bot-1',
  scheduleMode: 'daily',
  sendTime: '09:00',
  sendTimes: ['09:00'],
  timezone: 'UTC',
  intervalHours: 24,
  includeOpenPositions: true,
  includeSummary: true,
  includeClosedPeriod: false,
  closedPeriodDays: 7,
  messageLocale: 'ru',
};

describe('shouldSendJournalDigestNow', () => {
  it('daily waits until send time and skips same date key', () => {
    const before = new Date('2026-10-10T08:30:00.000Z');
    expect(shouldSendJournalDigestNow(base, before)).toBe(false);

    const after = new Date('2026-10-10T10:00:00.000Z');
    expect(shouldSendJournalDigestNow(base, after)).toBe(true);

    const sent = {
      ...base,
      lastSentDateKey: dateKeyInTimezone(after, 'UTC'),
      lastSentDailyTimes: ['09:00'],
    };
    expect(shouldSendJournalDigestNow(sent, after)).toBe(false);
  });

  it('daily supports multiple send times per day', () => {
    const multi = { ...base, sendTimes: ['09:00', '18:00'] };
    expect(shouldSendJournalDigestNow(multi, new Date('2026-10-10T10:00:00.000Z'))).toBe(true);

    const afterMorning = {
      ...multi,
      lastSentDateKey: '2026-10-10',
      lastSentDailyTimes: ['09:00'],
    };
    expect(shouldSendJournalDigestNow(afterMorning, new Date('2026-10-10T12:00:00.000Z'))).toBe(
      false,
    );
    expect(shouldSendJournalDigestNow(afterMorning, new Date('2026-10-10T18:30:00.000Z'))).toBe(
      true,
    );
  });

  it('interval respects lastSentAt', () => {
    const cfg = { ...base, scheduleMode: 'interval' as const, intervalHours: 4 };
    expect(shouldSendJournalDigestNow(cfg, new Date('2026-10-10T12:00:00.000Z'))).toBe(true);

    const recent = {
      ...cfg,
      lastSentAt: new Date('2026-10-10T11:00:00.000Z').toISOString(),
    };
    expect(shouldSendJournalDigestNow(recent, new Date('2026-10-10T12:00:00.000Z'))).toBe(false);
  });
});

describe('parseJournalTelegramDigest', () => {
  it('fills defaults for invalid json', () => {
    const cfg = parseJournalTelegramDigest('not-json');
    expect(cfg.enabled).toBe(false);
    expect(cfg.sendTime).toBe('09:00');
  });
});

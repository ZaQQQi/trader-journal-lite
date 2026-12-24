import {
  dateKeyInTimezone,
  dueJournalDigestSendSlot,
  minutesSinceMidnightInTimezone,
  normalizeSendTime,
  normalizeSendTimes,
  normalizeSendTimesForEdit,
  normalizeTimezone,
  nextJournalDigestStateAfterSend,
  parseSendTimeMinutes,
  suggestNextSendTime,
  type JournalTelegramDigestConfig,
} from './journalDigestTypes.ts';

export type JournalTradesExportConfig = {
  enabled: boolean;
  /** Id из telegram-bots.json */
  botId: string;
  /**
   * Chat id override. Empty → use the selected bot's chatId.
   * User enters a personal chat (e.g. 123456789).
   */
  chatId: string;
  /** HH:mm — first slot (compat) */
  sendTime: string;
  sendTimes: string[];
  /** IANA, default Europe/Minsk */
  timezone: string;
  lastSentAt?: string | null;
  lastSentDateKey?: string | null;
  lastSentDailyTimes?: string[];
  updatedAt?: string;
};

export const DEFAULT_JOURNAL_TRADES_EXPORT: JournalTradesExportConfig = {
  enabled: false,
  botId: '',
  chatId: '',
  sendTime: '08:50',
  sendTimes: ['08:50'],
  timezone: 'Europe/Minsk',
  lastSentAt: null,
  lastSentDateKey: null,
  lastSentDailyTimes: [],
};

/** Normalize chat id: digits / optional leading minus. Empty allowed. */
export function normalizeTradesExportChatId(raw: string): string {
  const t = raw.trim();
  if (!t) return '';
  if (!/^-?\d{1,20}$/.test(t)) return '';
  return t;
}

export function prepareJournalTradesExportBeforeSave(
  config: JournalTradesExportConfig,
): JournalTradesExportConfig {
  const sendTimes = normalizeSendTimes(config.sendTimes, config.sendTime);
  const sendTime = sendTimes[0] ?? DEFAULT_JOURNAL_TRADES_EXPORT.sendTime;
  const timezone =
    normalizeTimezone(config.timezone) ?? DEFAULT_JOURNAL_TRADES_EXPORT.timezone;
  const todaySlots = Array.isArray(config.lastSentDailyTimes)
    ? normalizeSendTimes(config.lastSentDailyTimes)
    : [];
  return {
    ...config,
    botId: config.botId.trim(),
    chatId: normalizeTradesExportChatId(config.chatId),
    sendTime,
    sendTimes,
    timezone,
    lastSentDailyTimes: todaySlots,
    updatedAt: new Date().toISOString(),
  };
}

export function parseJournalTradesExport(raw: string): JournalTradesExportConfig {
  try {
    const parsed = JSON.parse(raw) as Partial<JournalTradesExportConfig>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ...DEFAULT_JOURNAL_TRADES_EXPORT };
    }
    return prepareJournalTradesExportBeforeSave({
      ...DEFAULT_JOURNAL_TRADES_EXPORT,
      ...parsed,
      enabled: Boolean(parsed.enabled),
    });
  } catch {
    return { ...DEFAULT_JOURNAL_TRADES_EXPORT };
  }
}

/** Adapt export config to digest schedule helpers (daily only). */
function asDigestSchedule(config: JournalTradesExportConfig): JournalTelegramDigestConfig {
  return {
    enabled: config.enabled,
    botId: config.botId,
    scheduleMode: 'daily',
    sendTime: config.sendTime,
    sendTimes: config.sendTimes,
    timezone: config.timezone,
    intervalHours: 24,
    includeOpenPositions: true,
    includeSummary: false,
    includeClosedPeriod: false,
    closedPeriodDays: 7,
    messageLocale: 'ru',
    lastSentAt: config.lastSentAt,
    lastSentDateKey: config.lastSentDateKey,
    lastSentDailyTimes: config.lastSentDailyTimes,
  };
}

export function dueJournalTradesExportSendSlot(
  config: JournalTradesExportConfig,
  now: Date = new Date(),
): string | null {
  return dueJournalDigestSendSlot(asDigestSchedule(config), now);
}

export function shouldSendJournalTradesExportNow(
  config: JournalTradesExportConfig,
  now: Date = new Date(),
): boolean {
  if (!config.enabled || !config.botId.trim()) return false;
  return dueJournalTradesExportSendSlot(config, now) != null;
}

export function nextJournalTradesExportStateAfterSend(
  config: JournalTradesExportConfig,
  now: Date = new Date(),
  sentSlot?: string | null,
): JournalTradesExportConfig {
  const digestNext = nextJournalDigestStateAfterSend(asDigestSchedule(config), now, sentSlot);
  return {
    ...config,
    lastSentAt: digestNext.lastSentAt,
    lastSentDateKey: digestNext.lastSentDateKey,
    lastSentDailyTimes: digestNext.lastSentDailyTimes,
    updatedAt: new Date().toISOString(),
  };
}

export {
  normalizeSendTime,
  normalizeSendTimes,
  normalizeSendTimesForEdit,
  normalizeTimezone,
  suggestNextSendTime,
  dateKeyInTimezone,
  minutesSinceMidnightInTimezone,
  parseSendTimeMinutes,
};

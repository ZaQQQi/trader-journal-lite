export type JournalDigestScheduleMode = 'daily' | 'interval';

export type JournalDigestLocale = 'ru' | 'en';

export type JournalTelegramDigestConfig = {
  enabled: boolean;
  /** Id из telegram-bots.json */
  botId: string;
  scheduleMode: JournalDigestScheduleMode;
  /** HH:mm, для daily (первый слот; дублирует sendTimes[0] для совместимости) */
  sendTime: string;
  /** Несколько времён в сутки (daily), HH:mm */
  sendTimes: string[];
  /** IANA, например Europe/Moscow */
  timezone: string;
  /** Для interval: 1–168 ч */
  intervalHours: number;
  includeOpenPositions: boolean;
  includeSummary: boolean;
  includeClosedPeriod: boolean;
  /** Закрытые сделки за последние N дней */
  closedPeriodDays: number;
  messageLocale: JournalDigestLocale;
  lastSentAt?: string | null;
  /** YYYY-MM-DD в timezone — день для lastSentDailyTimes */
  lastSentDateKey?: string | null;
  /** HH:mm слоты, уже отправленные в lastSentDateKey */
  lastSentDailyTimes?: string[];
  updatedAt?: string;
};

const TIME_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/;

export const DEFAULT_JOURNAL_TELEGRAM_DIGEST: JournalTelegramDigestConfig = {
  enabled: false,
  botId: '',
  scheduleMode: 'daily',
  sendTime: '09:00',
  sendTimes: ['09:00'],
  timezone: 'Europe/Moscow',
  intervalHours: 24,
  includeOpenPositions: true,
  includeSummary: true,
  includeClosedPeriod: false,
  closedPeriodDays: 7,
  messageLocale: 'ru',
  lastSentAt: null,
  lastSentDateKey: null,
  lastSentDailyTimes: [],
};

const MAX_SEND_TIMES = 12;

/** UI: порядок строк как у пользователя, без слияния дублей. */
export function normalizeSendTimesForEdit(
  times: string[] | undefined,
  fallbackSingle?: string,
): string[] {
  const source =
    times && times.length > 0
      ? times
      : fallbackSingle
        ? [fallbackSingle]
        : [DEFAULT_JOURNAL_TELEGRAM_DIGEST.sendTime];
  const out: string[] = [];
  for (const raw of source) {
    const norm = normalizeSendTime(raw);
    if (norm) out.push(norm);
  }
  if (out.length === 0) out.push(DEFAULT_JOURNAL_TELEGRAM_DIGEST.sendTime);
  return out.slice(0, MAX_SEND_TIMES);
}

/** Расписание: уникальные слоты, отсортированы по времени. */
export function normalizeSendTimes(
  times: string[] | undefined,
  fallbackSingle?: string,
): string[] {
  const set = new Set<string>();
  for (const raw of normalizeSendTimesForEdit(times, fallbackSingle)) {
    set.add(raw);
  }
  const sorted = [...set].sort(
    (a, b) => parseSendTimeMinutes(a) - parseSendTimeMinutes(b),
  );
  return sorted.slice(0, MAX_SEND_TIMES);
}

/** Следующий свободный слот (шаг 30 мин) для кнопки «Добавить». */
export function suggestNextSendTime(times: string[]): string {
  const used = new Set(normalizeSendTimesForEdit(times));
  for (let minutes = 0; minutes < 24 * 60; minutes += 30) {
    const hh = String(Math.floor(minutes / 60)).padStart(2, '0');
    const mm = String(minutes % 60).padStart(2, '0');
    const slot = `${hh}:${mm}`;
    if (!used.has(slot)) return slot;
  }
  const last = normalizeSendTimesForEdit(times)[times.length - 1] ?? '08:00';
  const lastMin = parseSendTimeMinutes(last);
  const nextMin = (lastMin + 60) % (24 * 60);
  const hh = String(Math.floor(nextMin / 60)).padStart(2, '0');
  const mm = String(nextMin % 60).padStart(2, '0');
  const candidate = `${hh}:${mm}`;
  return used.has(candidate) ? '12:00' : candidate;
}

export function normalizeSendTime(raw: string): string | null {
  const t = raw.trim();
  if (!TIME_RE.test(t)) return null;
  const [h, m] = t.split(':');
  return `${h.padStart(2, '0')}:${m}`;
}

export function normalizeTimezone(raw: string): string | null {
  const tz = raw.trim();
  if (tz.length < 3 || tz.length > 64) return null;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return tz;
  } catch {
    return null;
  }
}

export function normalizeIntervalHours(n: number): number {
  if (!Number.isFinite(n)) return 24;
  return Math.min(168, Math.max(1, Math.round(n)));
}

export function normalizeClosedPeriodDays(n: number): number {
  if (!Number.isFinite(n)) return 7;
  return Math.min(365, Math.max(1, Math.round(n)));
}

export function prepareJournalDigestBeforeSave(
  config: JournalTelegramDigestConfig,
): JournalTelegramDigestConfig {
  const sendTimes = normalizeSendTimes(config.sendTimes, config.sendTime);
  const sendTime = sendTimes[0] ?? DEFAULT_JOURNAL_TELEGRAM_DIGEST.sendTime;
  const timezone =
    normalizeTimezone(config.timezone) ?? DEFAULT_JOURNAL_TELEGRAM_DIGEST.timezone;
  const todaySlots = Array.isArray(config.lastSentDailyTimes)
    ? normalizeSendTimes(config.lastSentDailyTimes)
    : [];
  return {
    ...config,
    sendTime,
    sendTimes,
    timezone,
    lastSentDailyTimes: todaySlots,
    intervalHours: normalizeIntervalHours(config.intervalHours),
    closedPeriodDays: normalizeClosedPeriodDays(config.closedPeriodDays),
    botId: config.botId.trim(),
    scheduleMode: config.scheduleMode === 'interval' ? 'interval' : 'daily',
    messageLocale: config.messageLocale === 'en' ? 'en' : 'ru',
    includeOpenPositions: Boolean(config.includeOpenPositions),
    includeSummary: Boolean(config.includeSummary),
    includeClosedPeriod: Boolean(config.includeClosedPeriod),
    updatedAt: new Date().toISOString(),
  };
}

export function parseJournalTelegramDigest(raw: string): JournalTelegramDigestConfig {
  try {
    const parsed = JSON.parse(raw) as Partial<JournalTelegramDigestConfig>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ...DEFAULT_JOURNAL_TELEGRAM_DIGEST };
    }
    return prepareJournalDigestBeforeSave({
      ...DEFAULT_JOURNAL_TELEGRAM_DIGEST,
      ...parsed,
      enabled: Boolean(parsed.enabled),
    });
  } catch {
    return { ...DEFAULT_JOURNAL_TELEGRAM_DIGEST };
  }
}

export function digestUsesBot(config: JournalTelegramDigestConfig, botId: string): boolean {
  return config.enabled && config.botId === botId;
}

/** Минуты с полуночи в заданной TZ. */
export function minutesSinceMidnightInTimezone(date: Date, timezone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return hour * 60 + minute;
}

export function dateKeyInTimezone(date: Date, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function parseSendTimeMinutes(sendTime: string): number {
  const norm = normalizeSendTime(sendTime) ?? '09:00';
  const [h, m] = norm.split(':').map(Number);
  return h * 60 + m;
}

function dailySlotsSentToday(config: JournalTelegramDigestConfig, todayKey: string): string[] {
  if (config.lastSentDateKey !== todayKey) return [];
  return normalizeSendTimes(config.lastSentDailyTimes);
}

/** Ближайший слот daily, который уже наступил и ещё не отправляли сегодня. */
export function dueJournalDigestSendSlot(
  config: JournalTelegramDigestConfig,
  now: Date = new Date(),
): string | null {
  if (config.scheduleMode !== 'daily') return null;
  const todayKey = dateKeyInTimezone(now, config.timezone);
  const sent = new Set(dailySlotsSentToday(config, todayKey));
  const nowMin = minutesSinceMidnightInTimezone(now, config.timezone);
  const times = normalizeSendTimes(config.sendTimes, config.sendTime);
  let due: string | null = null;
  for (const slot of times) {
    if (nowMin < parseSendTimeMinutes(slot)) continue;
    if (sent.has(slot)) continue;
    due = slot;
  }
  return due;
}

export function shouldSendJournalDigestNow(
  config: JournalTelegramDigestConfig,
  now: Date = new Date(),
): boolean {
  if (!config.enabled || !config.botId) return false;
  if (!config.includeOpenPositions && !config.includeSummary && !config.includeClosedPeriod) {
    return false;
  }

  if (config.scheduleMode === 'interval') {
    const hours = normalizeIntervalHours(config.intervalHours);
    const ms = hours * 60 * 60 * 1000;
    if (!config.lastSentAt) return true;
    const last = Date.parse(config.lastSentAt);
    if (!Number.isFinite(last)) return true;
    return now.getTime() - last >= ms;
  }

  return dueJournalDigestSendSlot(config, now) != null;
}

export function nextJournalDigestStateAfterSend(
  config: JournalTelegramDigestConfig,
  now: Date = new Date(),
  sentSlot?: string | null,
): JournalTelegramDigestConfig {
  const todayKey = dateKeyInTimezone(now, config.timezone);
  const prevSlots =
    config.lastSentDateKey === todayKey ? dailySlotsSentToday(config, todayKey) : [];
  const slot =
    sentSlot && normalizeSendTime(sentSlot)
      ? normalizeSendTime(sentSlot)!
      : dueJournalDigestSendSlot(config, now);
  const nextSlots = slot ? normalizeSendTimes([...prevSlots, slot]) : prevSlots;
  return {
    ...config,
    lastSentAt: now.toISOString(),
    lastSentDateKey: todayKey,
    lastSentDailyTimes: nextSlots,
  };
}

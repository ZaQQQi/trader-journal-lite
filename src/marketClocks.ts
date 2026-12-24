export type MarketSession = {
  start: [number, number];
  end: [number, number];
};

export type MarketDefinition = {
  id: string;
  label: string;
  timeZone: string;
  kind: 'utc' | 'local' | 'always_open' | 'session';
  sessions?: MarketSession[];
};

export const MARKET_CLOCKS: MarketDefinition[] = [
  { id: 'utc', label: 'UTC', timeZone: 'UTC', kind: 'utc' },
  { id: 'crypto', label: 'Crypto', timeZone: 'UTC', kind: 'always_open' },
  {
    id: 'nyse',
    label: 'Нью-Йорк',
    timeZone: 'America/New_York',
    kind: 'session',
    sessions: [{ start: [9, 30], end: [16, 0] }],
  },
  {
    id: 'chx',
    label: 'Чикаго',
    timeZone: 'America/Chicago',
    kind: 'session',
    sessions: [{ start: [8, 30], end: [15, 0] }],
  },
  {
    id: 'lse',
    label: 'Лондон',
    timeZone: 'Europe/London',
    kind: 'session',
    sessions: [{ start: [8, 0], end: [16, 30] }],
  },
  {
    id: 'xetra',
    label: 'Франкфурт',
    timeZone: 'Europe/Berlin',
    kind: 'session',
    sessions: [{ start: [9, 0], end: [17, 30] }],
  },
  {
    id: 'moex',
    label: 'Москва',
    timeZone: 'Europe/Moscow',
    kind: 'session',
    sessions: [{ start: [10, 0], end: [18, 50] }],
  },
  {
    id: 'tse',
    label: 'Токио',
    timeZone: 'Asia/Tokyo',
    kind: 'session',
    sessions: [
      { start: [9, 0], end: [11, 30] },
      { start: [12, 30], end: [15, 0] },
    ],
  },
  {
    id: 'hkex',
    label: 'Гонконг',
    timeZone: 'Asia/Hong_Kong',
    kind: 'session',
    sessions: [
      { start: [9, 30], end: [12, 0] },
      { start: [13, 0], end: [16, 0] },
    ],
  },
];

export type MarketClockState = {
  id: string;
  label: string;
  kind: MarketDefinition['kind'];
  dateLabel: string;
  timeLabel: string;
  isOpen: boolean | null;
  statusLabel: string;
  countdownLabel: string | null;
};

export function getLocalTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

function getTimezoneOffsetLabel(date: Date, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'shortOffset',
    }).formatToParts(date);
    return parts.find((part) => part.type === 'timeZoneName')?.value ?? timeZone;
  } catch {
    return timeZone;
  }
}

function sessionMinutes([hour, minute]: [number, number]): number {
  return hour * 60 + minute;
}

function getZonedTimeParts(date: Date, timeZone: string): { weekday: string; minutes: number } {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';
  const hour = Number.parseInt(get('hour'), 10);
  const minute = Number.parseInt(get('minute'), 10);
  return {
    weekday: get('weekday'),
    minutes: hour * 60 + minute,
  };
}

function isWeekday(weekday: string): boolean {
  return weekday !== 'Sat' && weekday !== 'Sun';
}

function isWithinSessions(minutes: number, sessions: MarketSession[]): boolean {
  return sessions.some((session) => {
    const start = sessionMinutes(session.start);
    const end = sessionMinutes(session.end);
    return minutes >= start && minutes < end;
  });
}

function isSessionMarketOpen(date: Date, market: MarketDefinition): boolean {
  const { weekday, minutes } = getZonedTimeParts(date, market.timeZone);
  const sessions = market.sessions ?? [];
  return isWeekday(weekday) && isWithinSessions(minutes, sessions);
}

function formatCountdownRu(ms: number): string {
  const totalMin = Math.max(1, Math.ceil(ms / 60_000));
  if (totalMin < 60) return `${totalMin} мин`;

  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours < 24) {
    return mins > 0 ? `${hours} ч ${mins} мин` : `${hours} ч`;
  }

  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days} д ${remHours} ч` : `${days} д`;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function formatLocalFallback(date: Date, withSeconds: boolean): string {
  const body = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  return withSeconds ? `${body}:${pad2(date.getSeconds())}` : body;
}

function formatTimeLabel(date: Date, timeZone: string, withSeconds = true): string {
  try {
    return new Intl.DateTimeFormat('ru-RU', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      second: withSeconds ? '2-digit' : undefined,
      hour12: false,
    }).format(date);
  } catch {
    if (timeZone === 'UTC') {
      const body = `${pad2(date.getUTCHours())}:${pad2(date.getUTCMinutes())}`;
      return withSeconds ? `${body}:${pad2(date.getUTCSeconds())}` : body;
    }
    return formatLocalFallback(date, withSeconds);
  }
}

const countdownCache = new Map<string, string | null>();

function getSessionCountdownLabel(
  date: Date,
  market: MarketDefinition,
  isOpen: boolean,
): string | null {
  const minuteBucket = Math.floor(date.getTime() / 60_000);
  const cacheKey = `${market.id}:${minuteBucket}:${isOpen}`;
  if (countdownCache.has(cacheKey)) return countdownCache.get(cacheKey)!;

  const currentlyOpen = isOpen;
  let probe = date.getTime() + 60_000;
  const limit = date.getTime() + 48 * 60 * 60 * 1000;

  while (probe <= limit) {
    const open = isSessionMarketOpen(new Date(probe), market);
    if (open !== currentlyOpen) {
      const ms = probe - date.getTime();
      const label = currentlyOpen
        ? `до закрытия ${formatCountdownRu(ms)}`
        : `до открытия ${formatCountdownRu(ms)}`;
      countdownCache.set(cacheKey, label);
      if (countdownCache.size > 200) countdownCache.clear();
      return label;
    }
    probe += 60_000;
  }

  countdownCache.set(cacheKey, null);
  return null;
}

function formatDateLabel(date: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('ru-RU', {
      timeZone,
      day: 'numeric',
      month: 'short',
      weekday: 'short',
    }).format(date);
  } catch {
    return timeZone === 'UTC' ? date.toISOString().slice(0, 10) : date.toLocaleDateString('ru-RU');
  }
}

function fallbackClockState(date: Date, market: MarketDefinition): MarketClockState {
  return {
    id: market.id,
    label: market.label,
    kind: market.kind,
    dateLabel: formatDateLabel(date, 'UTC'),
    timeLabel: formatTimeLabel(date, market.kind === 'utc' ? 'UTC' : getLocalTimeZone(), market.kind === 'utc' || market.kind === 'local'),
    isOpen: market.kind === 'always_open' ? true : null,
    statusLabel: market.kind === 'utc' ? 'UTC' : '—',
    countdownLabel: market.kind === 'always_open' ? 'круглосуточно' : null,
  };
}

export function getMarketClockState(date: Date, market: MarketDefinition): MarketClockState {
  const withSeconds = market.kind === 'utc' || market.kind === 'local';
  const dateLabel = formatDateLabel(date, market.timeZone);
  const timeLabel = formatTimeLabel(date, market.timeZone, withSeconds);

  if (market.kind === 'utc') {
    return {
      id: market.id,
      label: market.label,
      kind: market.kind,
      dateLabel,
      timeLabel,
      isOpen: null,
      statusLabel: 'UTC',
      countdownLabel: null,
    };
  }

  if (market.kind === 'local') {
    return {
      id: market.id,
      label: market.label,
      kind: market.kind,
      dateLabel,
      timeLabel,
      isOpen: null,
      statusLabel: getTimezoneOffsetLabel(date, market.timeZone),
      countdownLabel: null,
    };
  }

  if (market.kind === 'always_open') {
    return {
      id: market.id,
      label: market.label,
      kind: market.kind,
      dateLabel,
      timeLabel,
      isOpen: true,
      statusLabel: 'Открыт',
      countdownLabel: 'круглосуточно',
    };
  }

  const isOpen = isSessionMarketOpen(date, market);

  return {
    id: market.id,
    label: market.label,
    kind: market.kind,
    dateLabel,
    timeLabel,
    isOpen,
    statusLabel: isOpen ? 'Открыт' : 'Закрыт',
    countdownLabel: getSessionCountdownLabel(date, market, isOpen),
  };
}

function clockOrFallback(date: Date, market: MarketDefinition): MarketClockState {
  try {
    return getMarketClockState(date, market);
  } catch {
    return fallbackClockState(date, market);
  }
}

export function getAllMarketClockStates(date: Date): MarketClockState[] {
  const localMarket: MarketDefinition = {
    id: 'local',
    label: 'Местное',
    timeZone: getLocalTimeZone(),
    kind: 'local',
  };

  const clocks = MARKET_CLOCKS.map((market) => clockOrFallback(date, market));
  const utcIndex = clocks.findIndex((clock) => clock.id === 'utc');
  const insertAt = utcIndex >= 0 ? utcIndex + 1 : 0;
  clocks.splice(insertAt, 0, clockOrFallback(date, localMarket));
  return clocks;
}

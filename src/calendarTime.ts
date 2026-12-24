import { getLocalTimeZone } from '@/marketClocks';

const LOCALE_TAG: Record<string, string> = { ru: 'ru-RU', en: 'en-US' };

function localeTag(locale: string): string {
  return LOCALE_TAG[locale] ?? 'ru-RU';
}

export function localOffsetLabel(at = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: getLocalTimeZone(),
      timeZoneName: 'shortOffset',
    }).formatToParts(at);
    return parts.find((part) => part.type === 'timeZoneName')?.value ?? 'GMT';
  } catch {
    return 'GMT';
  }
}

export function formatCalendarClock(iso: string | null, _locale: string, timeZone: string): string {
  if (!iso) return '—';
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '—';
  return at.toLocaleTimeString('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatCalendarWhen(iso: string | null, locale: string): {
  localDate: string;
  localTime: string;
  utcTime: string;
  offset: string;
  past: boolean;
} {
  if (!iso) {
    return { localDate: '—', localTime: '—', utcTime: '—', offset: localOffsetLabel(), past: false };
  }
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) {
    return { localDate: '—', localTime: '—', utcTime: '—', offset: localOffsetLabel(), past: false };
  }
  const zone = getLocalTimeZone();
  const tag = localeTag(locale);
  return {
    localDate: at.toLocaleDateString(tag, {
      timeZone: zone,
      weekday: 'short',
      day: '2-digit',
      month: 'short',
    }),
    localTime: formatCalendarClock(iso, locale, zone),
    utcTime: formatCalendarClock(iso, locale, 'UTC'),
    offset: localOffsetLabel(at),
    past: at.getTime() < Date.now(),
  };
}

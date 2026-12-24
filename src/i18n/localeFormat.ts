import type { AppLocale } from '@/preferencesStorage';

export function localeTag(locale: AppLocale): string {
  return locale === 'en' ? 'en-US' : 'ru-RU';
}

export function formatLocaleTime(
  date: Date,
  locale: AppLocale,
  options: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' },
): string {
  return date.toLocaleTimeString(localeTag(locale), options);
}

export function formatLocaleDateTime(date: Date, locale: AppLocale): string {
  return date.toLocaleString(localeTag(locale), {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

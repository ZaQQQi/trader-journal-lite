import type { AppLocale } from '@/preferencesStorage';
import type { Messages } from '@/i18n/locales/ru';

export type { Messages } from '@/i18n/locales/ru';
export type MessageKey = string;

const cache = new Map<AppLocale, Messages>();

const loaders: Record<AppLocale, () => Promise<Messages>> = {
  ru: () => import('@/i18n/locales/ru').then((m) => m.ru),
  en: () => import('@/i18n/locales/en').then((m) => m.en),
};

export function getCachedMessages(locale: AppLocale): Messages | null {
  return cache.get(locale) ?? null;
}

/** Load locale catalog on demand (not both in the startup chunk). */
export async function loadLocaleMessages(locale: AppLocale): Promise<Messages> {
  const hit = cache.get(locale);
  if (hit) return hit;
  const messages = await loaders[locale]();
  cache.set(locale, messages);
  return messages;
}

function getNestedValue(obj: Record<string, unknown>, path: string): string | undefined {
  const parts = path.split('.');
  let current: unknown = obj;
  for (const part of parts) {
    if (current == null || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === 'string' ? current : undefined;
}

export function createTranslator(messages: Messages | null | undefined) {
  return (key: MessageKey, params?: Record<string, string | number>) => {
    if (!messages) return key;
    const template =
      getNestedValue(messages as unknown as Record<string, unknown>, key) ?? key;
    if (!params) return template;
    return template.replace(/\{(\w+)\}/g, (_, token: string) =>
      String(params[token] ?? `{${token}}`),
    );
  };
}

/** @deprecated Prefer createTranslator(messages) after loadLocaleMessages. */
export function createTranslatorForLocale(locale: AppLocale) {
  return createTranslator(getCachedMessages(locale));
}

export const LOCALE_LABELS: Record<AppLocale, string> = {
  ru: 'Русский',
  en: 'English',
};

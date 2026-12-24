import type { AppLayoutId, AppLocale, AppPreferences, AppTheme } from '@/preferencesStorage';

/** Фиксированный цвет для taskbar/PWA — не привязан к UI-теме. */
const APP_THEME_COLOR = '#1f1f1f';

export function applyTheme(theme: AppTheme): void {
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', APP_THEME_COLOR);
}

export function applyLayout(layout: AppLayoutId): void {
  document.documentElement.dataset.layout = layout;
}

export function applyLocale(locale: AppLocale): void {
  document.documentElement.lang = locale;
}

export function applyPreferences(prefs: AppPreferences): void {
  applyTheme(prefs.theme);
  applyLayout(prefs.layout);
  applyLocale(prefs.locale);
}

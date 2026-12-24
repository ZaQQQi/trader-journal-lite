import { applyPreferences, applyTheme } from '@/applyPreferences';
import { normalizeTheme } from '@/domain/preferencesDomain';
import { loadPreferences, PREFERENCES_KEY, type AppTheme } from '@/preferencesStorage';

export function applyTradesWidgetThemeFromPreferences(): void {
  applyTheme(loadPreferences().theme);
}

export function readThemeFromPreferencesStorage(): AppTheme {
  try {
    const raw = localStorage.getItem(PREFERENCES_KEY);
    if (!raw) return loadPreferences().theme;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return loadPreferences().theme;
    return normalizeTheme((parsed as { theme?: unknown }).theme);
  } catch {
    return loadPreferences().theme;
  }
}

export function applyTradesWidgetThemeFromStorageEvent(event: StorageEvent | null): boolean {
  if (event && event.key !== PREFERENCES_KEY) return false;
  applyTheme(readThemeFromPreferencesStorage());
  return true;
}

/** Синхронизация темы TJ в отдельном окне виджета (общий persist:trader-journal → storage). */
export function subscribeTradesWidgetThemeSync(): () => void {
  applyPreferences({ ...loadPreferences() });
  const onStorage = (event: StorageEvent) => {
    applyTradesWidgetThemeFromStorageEvent(event);
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}
/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_PREFERENCES, PREFERENCES_KEY } from '@/preferencesStorage';
import {
  applyTradesWidgetThemeFromPreferences,
  applyTradesWidgetThemeFromStorageEvent,
  subscribeTradesWidgetThemeSync,
} from '@/tradesWidgetTheme';

describe('trades widget theme sync', () => {
  afterEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.theme;
  });

  const writeTheme = (theme: string) => {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ ...DEFAULT_PREFERENCES, theme }));
  };

  it('applies the saved TJ theme on startup', () => {
    writeTheme('bybit');
    applyTradesWidgetThemeFromPreferences();
    expect(document.documentElement.dataset.theme).toBe('bybit');
  });

  it('updates data-theme when preferences change in another window', () => {
    writeTheme('slate');
    const unsubscribe = subscribeTradesWidgetThemeSync();
    expect(document.documentElement.dataset.theme).toBe('slate');
    writeTheme('gold-dark');
    window.dispatchEvent(new StorageEvent('storage', {
      key: PREFERENCES_KEY,
      newValue: localStorage.getItem(PREFERENCES_KEY),
    }));
    expect(document.documentElement.dataset.theme).toBe('gold-dark');
    unsubscribe();
  });

  it('ignores unrelated storage keys', () => {
    writeTheme('ember');
    applyTradesWidgetThemeFromPreferences();
    const changed = applyTradesWidgetThemeFromStorageEvent(new StorageEvent('storage', { key: 'other' }));
    expect(changed).toBe(false);
    expect(document.documentElement.dataset.theme).toBe('ember');
  });
});
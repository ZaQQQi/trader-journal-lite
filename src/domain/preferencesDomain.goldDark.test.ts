import { describe, expect, it } from 'vitest';
import { normalizeTheme, parsePreferences } from '@/domain/preferencesDomain';

describe('normalizeTheme gold-dark', () => {
  it('accepts gold-dark', () => {
    expect(normalizeTheme('gold-dark')).toBe('gold-dark');
  });

  it('persists gold-dark through parsePreferences', () => {
    const prefs = parsePreferences(JSON.stringify({ theme: 'gold-dark', locale: 'ru' }));
    expect(prefs.theme).toBe('gold-dark');
  });
});

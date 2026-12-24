import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/locales/en';
import { ru } from '@/i18n/locales/ru';

function flattenKeys(obj: unknown, prefix = ''): string[] {
  if (obj == null || typeof obj !== 'object') return prefix ? [prefix] : [];
  const out: string[] = [];
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value != null && typeof value === 'object' && !Array.isArray(value)) {
      out.push(...flattenKeys(value, path));
    } else {
      out.push(path);
    }
  }
  return out;
}

describe('block B i18n parity', () => {
  it('weeklyReview ru/en keys match', () => {
    expect(flattenKeys(ru.weeklyReview).sort()).toEqual(flattenKeys(en.weeklyReview).sort());
  });

  it('trades widget v2 ru/en keys match', () => {
    const extra = [
      'tradesWidget.clearWalletAddress',
      'tradesWidget.journalWallets',
      'tradesWidget.portfolioRisk',
      'tradesWidget.overlapMultiWalletShort',
    ];
    for (const key of extra) {
      const parts = key.split('.');
      let ruVal: unknown = ru;
      let enVal: unknown = en;
      for (const part of parts) {
        ruVal = (ruVal as Record<string, unknown>)[part];
        enVal = (enVal as Record<string, unknown>)[part];
      }
      expect(ruVal).toBeTruthy();
      expect(enVal).toBeTruthy();
    }
  });

  it('integrationHealth ru/en keys match', () => {
    expect(flattenKeys(ru.integrationHealth).sort()).toEqual(flattenKeys(en.integrationHealth).sort());
  });
});
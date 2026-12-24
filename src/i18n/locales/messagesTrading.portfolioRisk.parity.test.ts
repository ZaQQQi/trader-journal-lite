import { describe, expect, it } from 'vitest';
import { messagesTrading as ru } from './ru/messagesTrading';
import { messagesTrading as en } from './en/messagesTrading';

function flattenKeys(obj: unknown, prefix = ''): string[] {
  if (obj == null || typeof obj !== 'object' || Array.isArray(obj)) {
    return prefix ? [prefix] : [];
  }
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

describe('messagesTrading portfolioRisk i18n parity', () => {
  it('ru and en have the same portfolioRisk keys', () => {
    const ruKeys = flattenKeys(ru.portfolioRisk);
    const enKeys = flattenKeys(en.portfolioRisk);
    expect(ruKeys.sort()).toEqual(enKeys.sort());
  });

  it('ru and en have funding per day keys on tradesWidget and positions', () => {
    expect(ru.tradesWidget.fundingPerDay).toBeTruthy();
    expect(en.tradesWidget.fundingPerDay).toBeTruthy();
    expect(ru.positions.fundingPerDaySuffix).toBeTruthy();
    expect(en.positions.fundingPerDaySuffix).toBeTruthy();
  });
});
import { parseHolding, normalizeHolding, type CryptoHolding } from '@/portfolioTypes';

/**
 * Парсинг данных портфеля (холдингов).
 */
export function parseHoldings(raw: string): CryptoHolding[] {
  try {
    const parsed = JSON.parse(raw) as unknown[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(parseHolding)
      .filter((h): h is CryptoHolding => h != null)
      .map(normalizeHolding);
  } catch {
    return [];
  }
}

/**
 * Подготовка холдингов перед сохранением.
 */
export function prepareHoldingsBeforeSave(holdings: CryptoHolding[]): CryptoHolding[] {
  return holdings;
}

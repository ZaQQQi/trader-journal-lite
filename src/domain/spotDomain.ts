import { parseSpotPurchase, normalizeSpotPurchase, type SpotPurchase } from '@/spotTypes';

/**
 * Парсинг сырых данных спотовых покупок.
 */
export function parseSpotPurchases(raw: string): SpotPurchase[] {
  try {
    const parsed = JSON.parse(raw) as unknown[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(parseSpotPurchase)
      .filter((p): p is SpotPurchase => p != null)
      .map(normalizeSpotPurchase);
  } catch {
    return [];
  }
}

/**
 * Подготовка спотовых покупок перед сохранением.
 */
export function prepareSpotPurchasesBeforeSave(purchases: SpotPurchase[]): SpotPurchase[] {
  return [...purchases].sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate));
}

/**
 * Ключ для дедупликации покупок при импорте.
 */
export function getSpotPurchaseKey(
  purchase: Pick<
    SpotPurchase,
    'asset' | 'purchaseDate' | 'storageType' | 'storageLabel' | 'purchasePrice' | 'amount'
  >,
): string {
  return [
    purchase.asset,
    purchase.purchaseDate,
    purchase.storageType,
    purchase.storageLabel,
    purchase.purchasePrice.toFixed(8),
    purchase.amount.toFixed(8),
  ].join('|');
}

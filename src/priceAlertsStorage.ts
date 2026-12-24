import {
  parsePriceAlertRules,
  preparePriceAlertRulesBeforeSave,
  type PriceAlertRule,
} from '@/priceAlertTypes';
import { createJsonStore } from '@/createJsonStore';

export const PRICE_ALERTS_STORAGE_KEY = 'trade-journal:price-alerts:v1';
const API_PATH = '/api/price-alerts';

const store = createJsonStore<PriceAlertRule[]>({
  storageKey: PRICE_ALERTS_STORAGE_KEY,
  apiPath: API_PATH,
  parse: parsePriceAlertRules,
  defaultValue: [],
  prepareBeforeSave: preparePriceAlertRulesBeforeSave,
  fileSyncInProtectedMode: true,
});

export function loadPriceAlerts(): Promise<PriceAlertRule[]> {
  return store.loadItems();
}

export function loadPriceAlertsLocal(): PriceAlertRule[] {
  return store.loadItemsLocal();
}

export async function savePriceAlerts(rules: PriceAlertRule[]): Promise<void> {
  await store.saveItems(rules);
}

export function flushPriceAlerts(rules: PriceAlertRule[]): void {
  store.flushItems(rules);
}

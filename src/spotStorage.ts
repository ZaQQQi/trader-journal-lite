import { type SpotPurchase } from '@/spotTypes';
import { createJsonStore } from '@/createJsonStore';
import { parseSpotPurchases, prepareSpotPurchasesBeforeSave } from '@/domain/spotDomain';

export const SPOT_PURCHASES_STORAGE_KEY = 'trade-journal:spot-purchases:v1';
const API_PATH = '/api/spot-purchases';

const store = createJsonStore<SpotPurchase[]>({
  storageKey: SPOT_PURCHASES_STORAGE_KEY,
  apiPath: API_PATH,
  parse: parseSpotPurchases,
  defaultValue: [],
  prepareBeforeSave: prepareSpotPurchasesBeforeSave,
});

export function loadSpotPurchases(): Promise<SpotPurchase[]> {
  return store.loadItems();
}

export function loadSpotPurchasesLocal(): SpotPurchase[] {
  return store.loadItemsLocal();
}

export async function saveSpotPurchases(purchases: SpotPurchase[]): Promise<void> {
  await store.saveItems(purchases);
}

export function flushSpotPurchases(purchases: SpotPurchase[]): void {
  store.flushItems(purchases);
}

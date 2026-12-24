import { type CryptoHolding } from '@/portfolioTypes';
import { createJsonStore } from '@/createJsonStore';
import { parseHoldings, prepareHoldingsBeforeSave } from '@/domain/holdingDomain';

export const HOLDINGS_STORAGE_KEY = 'trade-journal:holdings:v1';
const API_PATH = '/api/holdings';

const store = createJsonStore<CryptoHolding[]>({
  storageKey: HOLDINGS_STORAGE_KEY,
  apiPath: API_PATH,
  parse: parseHoldings,
  defaultValue: [],
  prepareBeforeSave: prepareHoldingsBeforeSave,
});

export function loadHoldings(): Promise<CryptoHolding[]> {
  return store.loadItems();
}

export function loadHoldingsLocal(): CryptoHolding[] {
  return store.loadItemsLocal();
}

export async function saveHoldings(holdings: CryptoHolding[]): Promise<void> {
  await store.saveItems(holdings);
}

export function flushHoldings(holdings: CryptoHolding[]): void {
  store.flushItems(holdings);
}

export async function clearHoldingsStorage(): Promise<void> {
  await store.clearItemsStorage([]);
}

import { type Trade } from '@/types';
import { createJsonStore } from '@/createJsonStore';
import { parseTrades, prepareTradesBeforeSave } from '@/domain/tradeDomain';

/** Journal trades (JSON store). Encrypted profiles live in profileVault + /api/profile-vault (P1-1). */
export const STORAGE_KEY = 'trade-journal:v1';
const API_PATH = '/api/journal';

const store = createJsonStore<Trade[]>({
  storageKey: STORAGE_KEY,
  apiPath: API_PATH,
  parse: parseTrades,
  defaultValue: [],
  prepareBeforeSave: prepareTradesBeforeSave,
});

export function loadTrades(): Promise<Trade[]> {
  return store.loadItems();
}

export function loadTradesLocal(): Trade[] {
  return store.loadItemsLocal();
}

export async function saveTrades(trades: Trade[]): Promise<void> {
  await store.saveItems(trades);
}

/** Синхронная запись перед закрытием вкладки/приложения. */
export function flushTrades(trades: Trade[]): void {
  store.flushItems(trades);
}

export async function clearTradesStorage(): Promise<void> {
  await store.clearItemsStorage([]);
}

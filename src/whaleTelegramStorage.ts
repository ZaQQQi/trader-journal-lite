import { createJsonStore } from '@/createJsonStore';
import {
  DEFAULT_WHALE_TELEGRAM,
  parseWhaleTelegramConfig,
  prepareWhaleTelegramBeforeSave,
  type WhaleTelegramConfig,
} from '@/whaleTelegramTypes';

export const WHALE_TELEGRAM_STORAGE_KEY = 'trade-journal:whale-telegram:v1';
const API_PATH = '/api/whale-telegram';

const store = createJsonStore<WhaleTelegramConfig>({
  storageKey: WHALE_TELEGRAM_STORAGE_KEY,
  apiPath: API_PATH,
  parse: parseWhaleTelegramConfig,
  defaultValue: DEFAULT_WHALE_TELEGRAM,
  prepareBeforeSave: prepareWhaleTelegramBeforeSave,
  fileSyncInProtectedMode: true,
});

export function loadWhaleTelegram(): Promise<WhaleTelegramConfig> {
  return store.loadItems();
}

export function loadWhaleTelegramLocal(): WhaleTelegramConfig {
  return store.loadItemsLocal();
}

export async function saveWhaleTelegram(config: WhaleTelegramConfig): Promise<void> {
  await store.saveItems(config);
}

export function flushWhaleTelegram(config: WhaleTelegramConfig): void {
  store.flushItems(config);
}

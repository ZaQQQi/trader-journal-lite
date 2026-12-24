import {
  parseTelegramBots,
  prepareTelegramBotsBeforeSave,
  type TelegramBotConfig,
} from '@/priceAlertTypes';
import { createJsonStore } from '@/createJsonStore';

export const TELEGRAM_BOTS_STORAGE_KEY = 'trade-journal:telegram-bots:v1';
/** Same-window notify so digest / whale / goals bot selects refresh without F5. */
export const TELEGRAM_BOTS_CHANGED_EVENT = 'tj:telegram-bots-changed';
const API_PATH = '/api/telegram-bots';

const store = createJsonStore<TelegramBotConfig[]>({
  storageKey: TELEGRAM_BOTS_STORAGE_KEY,
  apiPath: API_PATH,
  parse: parseTelegramBots,
  defaultValue: [],
  prepareBeforeSave: prepareTelegramBotsBeforeSave,
  fileSyncInProtectedMode: true,
});

function notifyTelegramBotsChanged(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(TELEGRAM_BOTS_CHANGED_EVENT));
}

export function loadTelegramBots(): Promise<TelegramBotConfig[]> {
  return store.loadItems();
}

export function loadTelegramBotsLocal(): TelegramBotConfig[] {
  return store.loadItemsLocal();
}

export type SaveTelegramBotsOptions = {
  /**
   * When false, skip `tj:telegram-bots-changed` (used by ensureTelegramBotsFileSynced).
   * Default true — UI add/remove must notify other selects.
   */
  notify?: boolean;
};

export async function saveTelegramBots(
  bots: TelegramBotConfig[],
  options?: SaveTelegramBotsOptions,
): Promise<void> {
  await store.saveItems(bots);
  if (options?.notify === false) return;
  notifyTelegramBotsChanged();
}

export function flushTelegramBots(bots: TelegramBotConfig[]): void {
  store.flushItems(bots);
  notifyTelegramBotsChanged();
}

/**
 * Push localStorage bots to disk for the alerts engine.
 * Must NOT emit tj:telegram-bots-changed — listeners that call this would loop forever
 * (ensure → save → event → ensure → …) and OOM the renderer.
 */
export async function ensureTelegramBotsFileSynced(): Promise<void> {
  const local = loadTelegramBotsLocal();
  if (local.length === 0) return;
  await saveTelegramBots(local, { notify: false });
}

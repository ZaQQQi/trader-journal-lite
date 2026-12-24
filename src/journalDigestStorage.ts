import { createJsonStore } from '@/createJsonStore';
import {
  DEFAULT_JOURNAL_TELEGRAM_DIGEST,
  parseJournalTelegramDigest,
  prepareJournalDigestBeforeSave,
  type JournalTelegramDigestConfig,
} from '@/journalDigestTypes';

export const JOURNAL_DIGEST_STORAGE_KEY = 'trade-journal:journal-telegram-digest:v1';
const API_PATH = '/api/journal-telegram-digest';

const store = createJsonStore<JournalTelegramDigestConfig>({
  storageKey: JOURNAL_DIGEST_STORAGE_KEY,
  apiPath: API_PATH,
  parse: parseJournalTelegramDigest,
  defaultValue: DEFAULT_JOURNAL_TELEGRAM_DIGEST,
  prepareBeforeSave: prepareJournalDigestBeforeSave,
  fileSyncInProtectedMode: true,
});

export function loadJournalDigest(): Promise<JournalTelegramDigestConfig> {
  return store.loadItems();
}

export function loadJournalDigestLocal(): JournalTelegramDigestConfig {
  return store.loadItemsLocal();
}

export async function saveJournalDigest(
  config: JournalTelegramDigestConfig,
): Promise<JournalTelegramDigestConfig> {
  const prepared = prepareJournalDigestBeforeSave(config);
  await store.saveItems(prepared);
  return prepared;
}

export function flushJournalDigest(config: JournalTelegramDigestConfig): void {
  store.flushItems(config);
}

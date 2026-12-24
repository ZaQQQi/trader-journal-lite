import { createJsonStore } from '@/createJsonStore';
import {
  DEFAULT_JOURNAL_TRADES_EXPORT,
  parseJournalTradesExport,
  prepareJournalTradesExportBeforeSave,
  type JournalTradesExportConfig,
} from '@/journalTradesExportTypes';

export const JOURNAL_TRADES_EXPORT_STORAGE_KEY = 'trade-journal:journal-telegram-trades-export:v1';
const API_PATH = '/api/journal-telegram-trades-export';

const store = createJsonStore<JournalTradesExportConfig>({
  storageKey: JOURNAL_TRADES_EXPORT_STORAGE_KEY,
  apiPath: API_PATH,
  parse: parseJournalTradesExport,
  defaultValue: DEFAULT_JOURNAL_TRADES_EXPORT,
  prepareBeforeSave: prepareJournalTradesExportBeforeSave,
  fileSyncInProtectedMode: true,
});

export function loadJournalTradesExport(): Promise<JournalTradesExportConfig> {
  return store.loadItems();
}

export function loadJournalTradesExportLocal(): JournalTradesExportConfig {
  return store.loadItemsLocal();
}

export async function saveJournalTradesExport(
  config: JournalTradesExportConfig,
): Promise<JournalTradesExportConfig> {
  const prepared = prepareJournalTradesExportBeforeSave(config);
  await store.saveItems(prepared);
  return prepared;
}

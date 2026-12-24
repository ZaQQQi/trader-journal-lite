import { isProfileProtectedMode } from '@/profileProtectedMode';
import { apiGet, apiMutate, apiMutateKeepalive } from '@/apiClient';

export interface JsonStoreOptions<T> {
  storageKey: string;
  apiPath: string;
  parse(raw: string): T;
  /** Value when localStorage is empty or parsing fails. */
  defaultValue: T;
  /** Called before saving to localStorage + file (e.g. for sorting/normalization). */
  prepareBeforeSave?(items: T): T;
  /** Optional slim payload for localStorage only (full data still goes to file). */
  prepareLocalStorage?(items: T): T;
  /** Enable file synchronization (default: true). */
  fileSync?: boolean;
  /** Keep writing/reading the file even in protected profile mode. */
  fileSyncInProtectedMode?: boolean;
}

export interface JsonStore<T> {
  readonly storageKey: string;
  /** Async load: localStorage -> file (if fileSync and not protected) -> localStorage. */
  loadItems(): Promise<T>;
  /** Sync load from localStorage. */
  loadItemsLocal(): T;
  /** Save to localStorage + file (if fileSync and not protected). */
  saveItems(items: T): Promise<void>;
  /** Synchronous save to localStorage + keepalive to file (if fileSync). */
  flushItems(items: T): void;
  /** Clear localStorage + reset file to defaultValue. */
  clearItemsStorage(clearValue?: T): Promise<void>;
}

/**
 * Factory for stores that sync data between localStorage and a local JSON file via Vite API.
 */
export function createJsonStore<T>(options: JsonStoreOptions<T>): JsonStore<T> {
  const {
    storageKey,
    apiPath,
    parse,
    defaultValue,
    prepareBeforeSave,
    prepareLocalStorage,
    fileSync = true,
    fileSyncInProtectedMode = false,
  } = options;

  function allowFileSync(): boolean {
    return Boolean(fileSync && (fileSyncInProtectedMode || !isProfileProtectedMode()));
  }

  function cloneDefaultValue(): T {
    if (Array.isArray(defaultValue)) return [...defaultValue] as T;
    if (typeof defaultValue === 'object' && defaultValue !== null) {
      return structuredClone(defaultValue);
    }
    return defaultValue;
  }

  function loadFromLocalStorage(): T {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw === null) return cloneDefaultValue();
      return parse(raw);
    } catch {
      return cloneDefaultValue();
    }
  }

  function saveToLocalStorage(items: T): void {
    const prepared = prepareLocalStorage
      ? prepareLocalStorage(items)
      : prepareBeforeSave
        ? prepareBeforeSave(items)
        : items;
    localStorage.setItem(storageKey, JSON.stringify(prepared));
  }

  function isQuotaError(err: unknown): boolean {
    if (!err || typeof err !== 'object') return false;
    const name = 'name' in err ? String(err.name) : '';
    const message = 'message' in err ? String(err.message) : String(err);
    return (
      name === 'QuotaExceededError' ||
      name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      /quota/i.test(message) ||
      /exceeded the quota/i.test(message)
    );
  }

  function isEmptyPayload(items: T): boolean {
    if (Array.isArray(items)) return items.length === 0;
    if (items && typeof items === 'object') return Object.keys(items as object).length === 0;
    return false;
  }

  async function loadFromFile(): Promise<T | null> {
    if (!allowFileSync()) return null;
    try {
      const res = await apiGet(apiPath);
      if (res.status === 404) return null;
      if (!res.ok) return null;
      return parse(await res.text());
    } catch {
      return null;
    }
  }

  async function saveToFile(items: T, allowEmpty = false): Promise<void> {
    if (!allowFileSync()) return;
    try {
      const prepared = prepareBeforeSave ? prepareBeforeSave(items) : items;
      await apiMutate(apiPath, JSON.stringify(prepared), 'POST', {
        allowEmpty: allowEmpty || isEmptyPayload(prepared),
      });
    } catch {
      /* dev server not running / only localStorage */
    }
  }

  async function loadItems(): Promise<T> {
    const local = loadFromLocalStorage();
    if (!allowFileSync()) return local;
    try {
      const fromFile = await loadFromFile();
      if (fromFile != null) {
        try {
          saveToLocalStorage(fromFile);
        } catch {
          /* LS full — keep serving from file */
        }
        return fromFile;
      }
      // One-shot migrate: seed durable disk from localStorage when file is absent.
      if (!isEmptyPayload(local)) {
        await saveToFile(local);
      }
    } catch {
      /* dev server not running */
    }
    return local;
  }

  function loadItemsLocal(): T {
    return loadFromLocalStorage();
  }

  async function saveItems(items: T): Promise<void> {
    let localError: unknown = null;
    try {
      saveToLocalStorage(items);
    } catch (err) {
      localError = err;
      if (!allowFileSync() || !isQuotaError(err)) throw err;
    }
    if (allowFileSync()) {
      await saveToFile(items);
      return;
    }
    if (localError) throw localError;
  }

  function flushItems(items: T): void {
    try {
      saveToLocalStorage(items);
    } catch (err) {
      if (!allowFileSync() || !isQuotaError(err)) throw err;
      const prepared = prepareBeforeSave ? prepareBeforeSave(items) : items;
      apiMutateKeepalive(apiPath, JSON.stringify(prepared), {
        allowEmpty: isEmptyPayload(prepared),
      });
      return;
    }
    if (!allowFileSync()) return;
    const prepared = prepareBeforeSave ? prepareBeforeSave(items) : items;
    apiMutateKeepalive(apiPath, JSON.stringify(prepared), {
      allowEmpty: isEmptyPayload(prepared),
    });
  }

  async function clearItemsStorage(clearValue?: T): Promise<void> {
    const resetValue = clearValue ?? cloneDefaultValue();
    localStorage.removeItem(storageKey);
    if (allowFileSync()) {
      await saveToFile(resetValue, true);
    }
  }

  return {
    storageKey,
    loadItems,
    loadItemsLocal,
    saveItems,
    flushItems,
    clearItemsStorage,
  };
}

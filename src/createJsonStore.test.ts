import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createJsonStore } from '@/createJsonStore';

const mockProtected = vi.hoisted(() => ({ value: false }));

vi.mock('@/profileProtectedMode', () => ({
  isProfileProtectedMode: () => mockProtected.value,
}));

const mockApiMutate = vi.hoisted(() => vi.fn());
const mockApiMutateKeepalive = vi.hoisted(() => vi.fn());
const mockApiGet = vi.hoisted(() => vi.fn());

vi.mock('@/apiClient', () => ({
  apiGet: mockApiGet,
  apiMutate: mockApiMutate,
  apiMutateKeepalive: mockApiMutateKeepalive,
}));

type TestItem = { id: string; name: string };

function makeStore(opts?: { protectedMode?: boolean; sort?: boolean }) {
  if (opts?.protectedMode !== undefined) {
    mockProtected.value = opts.protectedMode;
  }
  return createJsonStore<TestItem[]>({
    storageKey: 'test-store:v1',
    apiPath: '/api/test',
    defaultValue: [],
    parse: (raw: string) => {
      try {
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed as TestItem[];
      } catch {
        return [];
      }
    },
    prepareBeforeSave: opts?.sort
      ? (items: TestItem[]) => [...items].sort((a, b) => a.name.localeCompare(b.name))
      : undefined,
  });
}

describe('createJsonStore', () => {
  beforeEach(() => {
    localStorage.clear();
    mockProtected.value = false;
    vi.clearAllMocks();
    mockApiMutate.mockResolvedValue(new Response(null, { status: 204 }));
    mockApiGet.mockResolvedValue(new Response(null, { status: 404 }));
  });

  it('loadItemsLocal returns empty array when localStorage is empty', () => {
    const store = makeStore();
    expect(store.loadItemsLocal()).toEqual([]);
  });

  it('loadItemsLocal returns parsed data from localStorage', () => {
    const store = makeStore();
    const items: TestItem[] = [{ id: '1', name: 'test' }];
    localStorage.setItem('test-store:v1', JSON.stringify(items));
    expect(store.loadItemsLocal()).toEqual(items);
  });

  it('saveItems writes to localStorage and calls apiMutate', async () => {
    const store = makeStore();
    const items: TestItem[] = [{ id: '1', name: 'test' }];

    await store.saveItems(items);

    expect(localStorage.getItem('test-store:v1')).toBe(JSON.stringify(items));
    expect(mockApiMutate).toHaveBeenCalledWith('/api/test', JSON.stringify(items), 'POST', {
      allowEmpty: false,
    });
  });

  it('flushItems writes to localStorage and calls apiMutateKeepalive', () => {
    const store = makeStore();
    const items: TestItem[] = [{ id: '1', name: 'test' }];

    store.flushItems(items);

    expect(localStorage.getItem('test-store:v1')).toBe(JSON.stringify(items));
    expect(mockApiMutateKeepalive).toHaveBeenCalledWith('/api/test', JSON.stringify(items), {
      allowEmpty: false,
    });
  });

  it('clearItemsStorage removes localStorage key and resets file', async () => {
    const store = makeStore();
    localStorage.setItem('test-store:v1', JSON.stringify([{ id: '1', name: 'test' }]));

    await store.clearItemsStorage([]);

    expect(localStorage.getItem('test-store:v1')).toBeNull();
    expect(mockApiMutate).toHaveBeenCalledWith('/api/test', '[]', 'POST', { allowEmpty: true });
  });

  it('prepareBeforeSave transforms items before saving', async () => {
    const store = makeStore({ sort: true });
    const unsorted: TestItem[] = [
      { id: '2', name: 'z' },
      { id: '1', name: 'a' },
    ];

    await store.saveItems(unsorted);

    const saved = JSON.parse(localStorage.getItem('test-store:v1') || '[]');
    expect(saved).toEqual([
      { id: '1', name: 'a' },
      { id: '2', name: 'z' },
    ]);
    expect(mockApiMutate).toHaveBeenCalledWith('/api/test', JSON.stringify(saved), 'POST', {
      allowEmpty: false,
    });
  });

  it('loadItems merges file into localStorage when localStorage is empty', async () => {
    const store = makeStore();
    const fileData: TestItem[] = [{ id: 'file-1', name: 'from-file' }];
    mockApiGet.mockResolvedValue({
      ok: true,
      status: 200,
      text: () => Promise.resolve(JSON.stringify(fileData)),
    });

    const result = await store.loadItems();

    expect(result).toEqual(fileData);
    expect(localStorage.getItem('test-store:v1')).toBe(JSON.stringify(fileData));
  });

  it('loadItems returns localStorage when file returns 404', async () => {
    const store = makeStore();
    const localData: TestItem[] = [{ id: 'local-1', name: 'from-local' }];
    localStorage.setItem('test-store:v1', JSON.stringify(localData));
    mockApiGet.mockResolvedValue({ ok: false, status: 404 });

    const result = await store.loadItems();

    expect(result).toEqual(localData);
  });

  it('loadItems overwrites localStorage with file data when file returns data', async () => {
    const store = makeStore();
    const localData: TestItem[] = [{ id: 'local', name: 'local' }];
    localStorage.setItem('test-store:v1', JSON.stringify(localData));
    const fileData: TestItem[] = [{ id: 'file', name: 'file' }];
    mockApiGet.mockResolvedValue({
      ok: true,
      status: 200,
      text: () => Promise.resolve(JSON.stringify(fileData)),
    });

    const result = await store.loadItems();

    expect(result).toEqual(fileData);
    expect(localStorage.getItem('test-store:v1')).toBe(JSON.stringify(fileData));
  });

  it('saveItems in protected mode skips file write', async () => {
    const store = makeStore({ protectedMode: true });
    const items: TestItem[] = [{ id: '1', name: 'test' }];

    await store.saveItems(items);

    expect(localStorage.getItem('test-store:v1')).toBe(JSON.stringify(items));
    expect(mockApiMutate).not.toHaveBeenCalled();
  });

  it('flushItems in protected mode skips file write', () => {
    const store = makeStore({ protectedMode: true });
    const items: TestItem[] = [{ id: '1', name: 'test' }];

    store.flushItems(items);

    expect(localStorage.getItem('test-store:v1')).toBe(JSON.stringify(items));
    expect(mockApiMutateKeepalive).not.toHaveBeenCalled();
  });

  it('loadItems in protected mode returns localStorage only', async () => {
    const store = makeStore({ protectedMode: true });
    const localData: TestItem[] = [{ id: 'local', name: 'local' }];
    localStorage.setItem('test-store:v1', JSON.stringify(localData));
    mockApiGet.mockResolvedValue({
      ok: true,
      status: 200,
      text: () => Promise.resolve(JSON.stringify([{ id: 'file', name: 'file' }])),
    });

    const result = await store.loadItems();

    expect(result).toEqual(localData);
    expect(mockApiGet).not.toHaveBeenCalled();
  });

  it('clearItemsStorage in protected mode only clears localStorage', async () => {
    const store = makeStore({ protectedMode: true });
    localStorage.setItem('test-store:v1', JSON.stringify([{ id: '1', name: 'test' }]));

    await store.clearItemsStorage([]);

    expect(localStorage.getItem('test-store:v1')).toBeNull();
    expect(mockApiMutate).not.toHaveBeenCalled();
  });

  it('saveItems with fileSync: false skips file write', async () => {
    const store = createJsonStore<TestItem[]>({
      storageKey: 'sync-false:v1',
      apiPath: '/api/no-file',
      defaultValue: [],
      parse: (raw) => JSON.parse(raw),
      fileSync: false,
    });
    const items = [{ id: '1', name: 'no-file' }];

    await store.saveItems(items);

    expect(localStorage.getItem('sync-false:v1')).toBe(JSON.stringify(items));
    expect(mockApiMutate).not.toHaveBeenCalled();
  });

  it('loadItems with fileSync: false skips fetch', async () => {
    const store = createJsonStore<TestItem[]>({
      storageKey: 'sync-false:v1',
      apiPath: '/api/no-file',
      defaultValue: [],
      parse: (raw) => JSON.parse(raw),
      fileSync: false,
    });
    localStorage.setItem('sync-false:v1', JSON.stringify([{ id: 'local', name: 'local' }]));

    const result = await store.loadItems();

    expect(result).toEqual([{ id: 'local', name: 'local' }]);
    expect(mockApiGet).not.toHaveBeenCalled();
  });
});

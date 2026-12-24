import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  STORAGE_KEY,
  loadTrades,
  loadTradesLocal,
  saveTrades,
  flushTrades,
  clearTradesStorage,
} from '@/storage';
import { type Trade } from '@/types';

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

describe('storage', () => {
  beforeEach(() => {
    localStorage.clear();
    mockProtected.value = false;
    vi.clearAllMocks();
    mockApiMutate.mockResolvedValue(new Response(null, { status: 204 }));
    mockApiGet.mockResolvedValue(new Response(null, { status: 404 }));
  });

  function makeTrade(overrides: Partial<Trade> = {}): Trade {
    return {
      id: 't1',
      market: 'crypto',
      instrumentType: 'perp',
      asset: 'BTC',
      venue: 'Hyperliquid',
      dex: 'hyperliquid',
      side: 'long',
      entryDate: '2026-01-01',
      entryPrice: 100000,
      size: 0.01,
      quoteUnit: 'usd',
      ...overrides,
    };
  }

  it('STORAGE_KEY has correct value', () => {
    expect(STORAGE_KEY).toBe('trade-journal:v1');
  });

  it('loadTradesLocal returns empty when nothing stored', () => {
    expect(loadTradesLocal()).toEqual([]);
  });

  it('loadTradesLocal returns parsed trades', () => {
    const trades = [makeTrade(), makeTrade({ id: 't2', asset: 'ETH' })];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trades));
    expect(loadTradesLocal()).toEqual(trades);
  });

  it('saveTrades writes to localStorage and file', async () => {
    const trades = [makeTrade()];
    await saveTrades(trades);
    expect(localStorage.getItem(STORAGE_KEY)).toBe(JSON.stringify(trades));
    expect(mockApiMutate).toHaveBeenCalledWith('/api/journal', JSON.stringify(trades), 'POST', {
      allowEmpty: false,
    });
  });

  it('flushTrades writes to localStorage and keepalive', () => {
    const trades = [makeTrade()];
    flushTrades(trades);
    expect(localStorage.getItem(STORAGE_KEY)).toBe(JSON.stringify(trades));
    expect(mockApiMutateKeepalive).toHaveBeenCalledWith('/api/journal', JSON.stringify(trades), {
      allowEmpty: false,
    });
  });

  it('clearTradesStorage removes localStorage and resets file', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([makeTrade()]));
    await clearTradesStorage();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(mockApiMutate).toHaveBeenCalledWith('/api/journal', '[]', 'POST', { allowEmpty: true });
  });

  it('loadTrades falls back to localStorage when file returns 404', async () => {
    const trades = [makeTrade()];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trades));
    mockApiGet.mockResolvedValue({ ok: false, status: 404 });
    const result = await loadTrades();
    expect(result).toEqual(trades);
  });

  it('loadTrades merges file into localStorage when localStorage is empty', async () => {
    const fileTrades = [makeTrade({ id: 'file-trade' })];
    mockApiGet.mockResolvedValue({
      ok: true,
      status: 200,
      text: () => Promise.resolve(JSON.stringify(fileTrades)),
    });
    const result = await loadTrades();
    expect(result).toEqual(fileTrades);
    expect(localStorage.getItem(STORAGE_KEY)).toBe(JSON.stringify(fileTrades));
  });

  it('migrates legacy trade fields (volume/volumeUnit → quoteVolume/quoteUnit)', () => {
    const legacyJson = JSON.stringify([
      {
        id: 'legacy-1',
        market: 'crypto',
        asset: 'BTC',
        entryDate: '2026-01-01',
        entryPrice: 100,
        size: 0.5,
        volume: 50000,
        volumeUnit: 'usd',
        side: 'long',
        venue: '',
        dex: '',
      },
    ]);
    localStorage.setItem(STORAGE_KEY, legacyJson);
    const trades = loadTradesLocal();
    const migrated = trades.find((t: Trade) => t.id === 'legacy-1');
    expect(migrated).toBeDefined();
    expect(migrated?.quoteVolume).toBe(50000);
    expect(migrated?.quoteUnit).toBe('usd');
    expect(migrated?.instrumentType).toBe('perp');
  });

  it('migrates crypto spot via quoteUnit=usdc', () => {
    const legacyJson = JSON.stringify([
      {
        id: 'spot-1',
        market: 'crypto',
        asset: 'ETH',
        entryDate: '2026-01-01',
        entryPrice: 2000,
        size: 1,
        quoteUnit: 'usdc',
        side: 'long',
        venue: '',
        dex: '',
      },
    ]);
    localStorage.setItem(STORAGE_KEY, legacyJson);
    const trades = loadTradesLocal();
    const migrated = trades.find((t: Trade) => t.id === 'spot-1');
    expect(migrated?.instrumentType).toBe('spot');
  });
});

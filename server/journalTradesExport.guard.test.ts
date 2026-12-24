import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  live: vi.fn(),
  document: vi.fn(),
  message: vi.fn(),
  writeConfig: vi.fn(),
}));

vi.mock('./journalTradesExportPositions.ts', () => ({
  fetchTradesExportLivePositions: mocks.live,
}));
vi.mock('./telegramBot.ts', () => ({
  sendTelegramDocument: mocks.document,
  sendTelegramMessage: mocks.message,
}));
vi.mock('./telegramBotsDisk.ts', () => ({
  loadTelegramBotsFromDisk: vi.fn(() => [{
    id: 'bot',
    botToken: 'test-token',
    chatId: '123',
  }]),
}));
vi.mock('./journalWalletLabelsDisk.ts', () => ({
  readJournalWalletLabels: vi.fn(() => ({})),
}));
vi.mock('./atomicFile.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./atomicFile.ts')>();
  return { ...actual, writeFileAtomic: vi.fn((filePath: string, data: string | Buffer) => {
    if (String(filePath).endsWith('journal-telegram-trades-export.json')) mocks.writeConfig();
    return actual.writeFileAtomic(filePath, data);
  }) };
});

afterEach(() => {
  vi.useRealTimers();
});

import { deliverJournalTradesExport } from './journalTradesExport.ts';
import { DEFAULT_JOURNAL_TRADES_EXPORT } from '../src/journalTradesExportTypes.ts';

const config = {
  ...DEFAULT_JOURNAL_TRADES_EXPORT,
  enabled: true,
  botId: 'bot',
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-14T10:00:00Z'));
  mocks.live.mockReset();
  mocks.document.mockReset();
  mocks.message.mockReset();
  mocks.writeConfig.mockReset();
  mocks.document.mockResolvedValue({ ok: true });
  mocks.message.mockResolvedValue({ ok: true });
});

describe('journal Telegram trades export guard', () => {
  it('does not send a document or config on all-source failure', async () => {
    mocks.live.mockResolvedValue({
      ok: false,
      error: 'all_sources_failed',
      walletCount: 2,
      incomplete: true,
      sources: [],
    });
    const result = await deliverJournalTradesExport(config, { force: true, touchSchedule: false });
    expect(result).toEqual({ ok: false, error: 'all_sources_failed' });
    expect(mocks.document).not.toHaveBeenCalled();
    expect(mocks.message).not.toHaveBeenCalled();
    expect(mocks.writeConfig).not.toHaveBeenCalled();
  });

  it('sends the fail notice once across repeated calls in a slot', async () => {
    mocks.live.mockResolvedValue({
      ok: false,
      error: 'all_sources_failed',
      walletCount: 2,
      incomplete: true,
      sources: [],
    });
    await deliverJournalTradesExport(config);
    await deliverJournalTradesExport(config);
    expect(mocks.document).not.toHaveBeenCalled();
    expect(mocks.message).toHaveBeenCalledTimes(1);
    expect(mocks.message.mock.calls[0]?.[2]).toBe('Не удалось получить позиции');
  });

  it('closes the slot on the 30th failed attempt', async () => {
    mocks.live.mockResolvedValue({
      ok: false,
      error: 'all_sources_failed',
      walletCount: 2,
      incomplete: true,
      sources: [],
    });
    for (let i = 0; i < 30; i += 1) {
      await deliverJournalTradesExport(config);
    }
    expect(mocks.writeConfig).toHaveBeenCalled();
  });

  it('sends partial documents with incomplete metadata', async () => {
    mocks.live.mockResolvedValue({
      ok: true,
      rows: [{ asset: 'BTC', side: 'long', size: 1, entry: 100, upnl: 1, venue: 'Hyperliquid' }],
      walletCount: 2,
      incomplete: true,
      sources: [{ source: 'w1:hl', status: 'failed', rows: 0 }],
    });
    const result = await deliverJournalTradesExport(config, { force: true, touchSchedule: false });
    expect(result.ok).toBe(true);
    expect(mocks.document).toHaveBeenCalled();
    const body = String(mocks.document.mock.calls[0]?.[3]);
    expect(body).toContain('"incomplete": true');
  });

  it('sends confirmed zero as a normal document', async () => {
    mocks.live.mockResolvedValue({
      ok: true,
      rows: [],
      walletCount: 1,
      incomplete: false,
      sources: [{ source: 'w1:hl', status: 'ok', rows: 0 }],
    });
    await deliverJournalTradesExport(config, { force: true, touchSchedule: false });
    expect(mocks.document).toHaveBeenCalled();
    const body = String(mocks.document.mock.calls[0]?.[3]);
    expect(body).toContain('"positions": []');
    expect(body).toContain('"incomplete": false');
  });

  it('allows fail notice retry when Telegram send fails', async () => {
    mocks.live.mockResolvedValue({
      ok: false,
      error: 'all_sources_failed',
      walletCount: 1,
      incomplete: true,
      sources: [],
    });
    mocks.message.mockResolvedValueOnce({ ok: false, error: 'telegram down' });
    await deliverJournalTradesExport(config);
    await deliverJournalTradesExport(config);
    expect(mocks.message).toHaveBeenCalledTimes(2);
  });
});

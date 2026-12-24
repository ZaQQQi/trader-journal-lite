import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  live: vi.fn(),
  send: vi.fn(),
}));

vi.mock('./journalDigestLivePositions.ts', () => ({
  fetchLiveExchangeOpenDigestTrades: mocks.live,
}));
vi.mock('./telegramBot.ts', () => ({ sendTelegramMessage: mocks.send }));
vi.mock('./telegramBotsDisk.ts', () => ({
  loadTelegramBotsFromDisk: vi.fn(() => [{
    id: 'bot',
    botToken: 'test-token',
    chatId: '123',
  }]),
}));

import { deliverJournalDigest } from './journalTelegramDigest.ts';
import { DEFAULT_JOURNAL_TELEGRAM_DIGEST } from '../src/journalDigestTypes.ts';
import { buildJournalDigestTelegramMessage } from './journalDigestMessage.ts';

const config = {
  ...DEFAULT_JOURNAL_TELEGRAM_DIGEST,
  enabled: true,
  botId: 'bot',
  scheduleMode: 'daily' as const,
  sendTimes: ['09:00'],
  sendTime: '09:00',
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-14T10:00:00Z'));
  mocks.live.mockReset();
  mocks.send.mockReset();
  mocks.send.mockResolvedValue({ ok: true });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('Telegram digest source guard', () => {
  it('keeps the normal confirmed-zero text snapshot byte-for-byte', () => {
    const text = buildJournalDigestTelegramMessage({
      includeOpenPositions: true,
      includeSummary: true,
      includeClosedPeriod: false,
      closedPeriodDays: 7,
      messageLocale: 'ru',
    }, [], new Date('2026-12-14T10:00:00Z'));
    expect(text).toBe('📒 Trader Journal\n\nСводка\nОткрыто: 0\n\nОткрытые позиции\nНет открытых позиций');
  });
  it('skips normal open summary on all-source failure and sends warning once', async () => {
    mocks.live.mockResolvedValue({
      trades: [],
      walletsResolved: true,
      incomplete: true,
      sources: [
        { source: 'w1:hl', status: 'failed', rows: 0 },
        { source: 'w1:aster', status: 'failed', rows: 0 },
      ],
    });
    await deliverJournalDigest(config);
    await deliverJournalDigest(config);
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(mocks.send.mock.calls[0]?.[2]).toContain('Не удалось получить открытые позиции');
  });

  it('closes the digest slot on the 30th failed attempt', async () => {
    mocks.live.mockResolvedValue({
      trades: [],
      walletsResolved: true,
      incomplete: true,
      sources: [{ source: 'w1:hl', status: 'failed', rows: 0 }],
    });
    for (let i = 0; i < 30; i += 1) await deliverJournalDigest(config);
    expect(mocks.send).toHaveBeenCalled();
  });

  it('marks partial cache positions and incomplete summary', async () => {
    mocks.live.mockResolvedValue({
      trades: [{
        id: 'cached',
        asset: 'BTC',
        side: 'long',
        entryDate: '',
        entryPrice: 100,
        size: 1,
        exchangeUnrealizedPnl: -1,
        venue: 'Hyperliquid',
        staleCache: true,
        walletAddress: '0x1111111111111111111111111111111111111111',
      }],
      walletsResolved: true,
      incomplete: true,
      sources: [
        { source: 'w1:hl', status: 'failed', rows: 0 },
        { source: 'w1:aster', status: 'ok', rows: 0 },
      ],
    });
    await deliverJournalDigest(config, { force: true, touchSchedule: false });
    const text = String(mocks.send.mock.calls[0]?.[2]);
    expect(text).toContain('нет свежих данных');
    expect(text).toContain('Данные неполные');
    expect(text).toContain('(неполные)');
  });

  it('shows incomplete warning without cache positions', async () => {
    mocks.live.mockResolvedValue({
      trades: [],
      walletsResolved: true,
      incomplete: true,
      sources: [
        { source: 'w1:hl', status: 'failed', rows: 0 },
        { source: 'w1:aster', status: 'ok', rows: 0 },
      ],
    });
    await deliverJournalDigest(config, { force: true, touchSchedule: false });
    const text = String(mocks.send.mock.calls[0]?.[2]);
    expect(text).toContain('Данные неполные');
    expect(text).toContain('(неполные)');
  });

  it('sends confirmed zero normally without incomplete warnings', async () => {
    mocks.live.mockResolvedValue({
      trades: [],
      walletsResolved: true,
      incomplete: false,
      sources: [
        { source: 'w1:hl', status: 'ok', rows: 0 },
        { source: 'w1:aster', status: 'ok', rows: 0 },
      ],
    });
    await deliverJournalDigest(config, { force: true, touchSchedule: false });
    const text = String(mocks.send.mock.calls[0]?.[2]);
    expect(text).not.toContain('Данные неполные');
    expect(text).not.toContain('(неполные)');
  });

  it('keeps walletUnknown behavior when addresses are unresolved', async () => {
    mocks.live.mockResolvedValue({
      trades: [],
      walletsResolved: false,
      incomplete: false,
      sources: [],
    });
    await deliverJournalDigest(config, { force: true, touchSchedule: false });
    const text = String(mocks.send.mock.calls[0]?.[2]);
    expect(text).toContain('Не удалось определить кошельки');
    expect(text).not.toContain('неполные');
  });

  it('never includes a full wallet address in the message', async () => {
    mocks.live.mockResolvedValue({
      trades: [],
      walletsResolved: true,
      incomplete: false,
      sources: [{ source: 'w1:hl', status: 'ok', rows: 0 }],
    });
    await deliverJournalDigest(config, { force: true, touchSchedule: false });
    expect(String(mocks.send.mock.calls[0]?.[2])).not.toMatch(/0x[a-f0-9]{40}/i);
  });
});

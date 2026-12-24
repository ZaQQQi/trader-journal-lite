import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  TELEGRAM_BOTS_CHANGED_EVENT,
  TELEGRAM_BOTS_STORAGE_KEY,
  ensureTelegramBotsFileSynced,
  saveTelegramBots,
} from '@/telegramBotStorage';

describe('telegramBotStorage bots-changed event', () => {
  afterEach(() => {
    localStorage.removeItem(TELEGRAM_BOTS_STORAGE_KEY);
  });

  it('dispatches TELEGRAM_BOTS_CHANGED_EVENT after saveTelegramBots', async () => {
    const spy = vi.fn();
    window.addEventListener(TELEGRAM_BOTS_CHANGED_EVENT, spy);
    try {
      await saveTelegramBots([]);
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener(TELEGRAM_BOTS_CHANGED_EVENT, spy);
    }
  });

  it('ensureTelegramBotsFileSynced does not re-dispatch (no save→event→reload loop)', async () => {
    localStorage.setItem(
      TELEGRAM_BOTS_STORAGE_KEY,
      JSON.stringify([
        {
          id: 'bot-1',
          name: 'Scanner',
          botToken: '123456:ABCDEFGHIJKLMNOPQRSTUVWX',
          chatId: '123456789',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ]),
    );
    const spy = vi.fn();
    window.addEventListener(TELEGRAM_BOTS_CHANGED_EVENT, spy);
    try {
      await ensureTelegramBotsFileSynced();
      await ensureTelegramBotsFileSynced();
      expect(spy).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener(TELEGRAM_BOTS_CHANGED_EVENT, spy);
    }
  });

  it('saveTelegramBots({ notify: false }) skips the event', async () => {
    const spy = vi.fn();
    window.addEventListener(TELEGRAM_BOTS_CHANGED_EVENT, spy);
    try {
      await saveTelegramBots([], { notify: false });
      expect(spy).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener(TELEGRAM_BOTS_CHANGED_EVENT, spy);
    }
  });
});

/** @vitest-environment node */
import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-tg-bots-'));
const tmpData = path.join(tmpRoot, 'data');
fs.mkdirSync(tmpData, { recursive: true });

vi.mock('./appDataPaths.ts', () => ({
  getProjectDataDir: () => tmpData,
  getTraderJournalAppDir: () => tmpRoot,
  getJournalChartsFilePath: () => path.join(tmpData, 'journal-charts.json'),
  getApiTokenFilePath: () => path.join(tmpData, '.api-token'),
}));

describe('telegramBotsDisk decrypt failures', () => {
  afterEach(() => {
    for (const name of fs.readdirSync(tmpData)) {
      fs.rmSync(path.join(tmpData, name), { recursive: true, force: true });
    }
    vi.resetModules();
  });

  it('keeps bots when token decrypt fails and does not rewrite a truncated list', async () => {
    const botsFile = path.join(tmpData, 'telegram-bots.json');
    const sealedPayload = JSON.stringify(
      [
        {
          id: 'bot-1',
          name: 'Alpha',
          botToken: 'enc:v1:aes:not-valid-ciphertext',
          chatId: '123',
          createdAt: '2024-01-01T00:00:00.000Z',
        },
        {
          id: 'bot-2',
          name: 'Beta',
          botToken: '123456:ABCDEFGHIJKLMNOPQRSTUVWX',
          chatId: '456',
          createdAt: '2024-01-02T00:00:00.000Z',
        },
      ],
      null,
      2,
    );
    fs.writeFileSync(botsFile, `${sealedPayload}\n`, 'utf8');

    const { decryptTelegramBotsJson, loadTelegramBotsFromDisk } = await import('./telegramBotsDisk.ts');

    const decoded = decryptTelegramBotsJson(fs.readFileSync(botsFile, 'utf8'));
    expect(decoded).toHaveLength(2);
    expect(decoded[0]?.tokenNeedsReentry).toBe(true);
    expect(decoded[0]?.botToken).toBe('');
    expect(decoded[0]?.name).toBe('Alpha');
    expect(decoded[1]?.tokenNeedsReentry).toBeUndefined();
    expect(decoded[1]?.botToken).toBeTruthy();

    const loaded = loadTelegramBotsFromDisk();
    expect(loaded).toHaveLength(2);
    expect(loaded[0]?.tokenNeedsReentry).toBe(true);

    const onDisk = JSON.parse(fs.readFileSync(botsFile, 'utf8')) as unknown[];
    expect(onDisk).toHaveLength(2);
  });
});

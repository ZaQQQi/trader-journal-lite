/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-secret-'));
const tmpData = path.join(tmpRoot, 'data');
fs.mkdirSync(tmpData, { recursive: true });

vi.mock('./appDataPaths.ts', () => ({
  getProjectDataDir: () => tmpData,
  getTraderJournalAppDir: () => tmpRoot,
  getJournalChartsFilePath: () => path.join(tmpData, 'journal-charts.json'),
  getApiTokenFilePath: () => path.join(tmpData, '.api-token'),
}));

describe('secretAtRest independent key', () => {
  beforeEach(() => {
    for (const name of fs.readdirSync(tmpData)) {
      fs.rmSync(path.join(tmpData, name), { recursive: true, force: true });
    }
    vi.resetModules();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('migrates AES secrets from legacy token key and survives rotateApiToken', async () => {
    const { writeFileAtomic } = await import('./atomicFile.ts');
    const token = crypto.randomBytes(16).toString('hex');
    writeFileAtomic(path.join(tmpData, '.api-token'), token);

    const {
      sealAesWithKey,
      legacyTokenDerivedAesKey,
      resetSecretAesKeyCacheForTests,
      openSecret,
      ensureSecretAesKey,
    } = await import('./secretAtRest.ts');
    resetSecretAesKeyCacheForTests();

    const legacyKey = legacyTokenDerivedAesKey(token);
    const sealedToken = sealAesWithKey('111111111:AAAAAAAAAAAAAAAAAAAAAA', legacyKey);
    const sealedAster = sealAesWithKey('0xabcprivate', legacyKey);

    writeFileAtomic(
      path.join(tmpData, 'telegram-bots.json'),
      `${JSON.stringify(
        [
          {
            id: 'b1',
            name: 'Bot',
            botToken: sealedToken,
            chatId: '42',
            createdAt: '2024-01-01T00:00:00.000Z',
          },
        ],
        null,
        2,
      )}\n`,
    );
    writeFileAtomic(
      path.join(tmpData, 'aster-credentials.enc.json'),
      `${JSON.stringify(
        {
          user: '0xuser',
          signer: '0xsigner',
          privateKeyEnc: sealedAster,
        },
        null,
        2,
      )}\n`,
    );

    const { migrateSecretsFromLegacyTokenKey } = await import('./secretAtRestMigrate.ts');
    const result = migrateSecretsFromLegacyTokenKey();
    expect(result.migrated).toBeGreaterThanOrEqual(1);
    expect(fs.existsSync(path.join(tmpData, '.secret-key'))).toBe(true);

    const { loadTelegramBotsFromDisk } = await import('./telegramBotsDisk.ts');
    const { loadAsterCredentialsFromDisk } = await import('./asterCredentialsDisk.ts');
    const { rotateApiToken } = await import('./localApiSecurity.ts');

    const botsBefore = loadTelegramBotsFromDisk();
    expect(botsBefore).toHaveLength(1);
    expect(botsBefore[0]?.botToken).toBe('111111111:AAAAAAAAAAAAAAAAAAAAAA');

    const asterBefore = loadAsterCredentialsFromDisk();
    expect(asterBefore?.privateKey).toBe('0xabcprivate');

    rotateApiToken();
    resetSecretAesKeyCacheForTests();
    ensureSecretAesKey();

    const botsAfter = loadTelegramBotsFromDisk();
    expect(botsAfter[0]?.botToken).toBe('111111111:AAAAAAAAAAAAAAAAAAAAAA');
    const asterAfter = loadAsterCredentialsFromDisk();
    expect(asterAfter?.privateKey).toBe('0xabcprivate');

    // New seals use independent key, not token.
    const { sealSecret } = await import('./secretAtRest.ts');
    const anew = sealSecret('fresh-secret');
    expect(openSecret(anew)).toBe('fresh-secret');
  });
});

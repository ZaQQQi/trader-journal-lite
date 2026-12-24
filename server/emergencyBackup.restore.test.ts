/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { zipSync, strToU8 } from 'fflate';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tj-restore-'));
const tmpData = path.join(tmpRoot, 'data');
const tmpAuto = path.join(tmpRoot, 'backups');
const tmpEmergency = path.join(tmpRoot, 'emergency-backups');

fs.mkdirSync(tmpData, { recursive: true });
fs.mkdirSync(tmpAuto, { recursive: true });
fs.mkdirSync(tmpEmergency, { recursive: true });

vi.mock('./appDataPaths.ts', () => ({
  getProjectDataDir: () => tmpData,
  getTraderJournalAppDir: () => tmpRoot,
  getJournalChartsFilePath: () => path.join(tmpData, 'journal-charts.json'),
  getProfileVaultDir: () => path.join(tmpData, 'profiles'),
  getProfileVaultFilePath: () => path.join(tmpData, 'profiles', 'profile-vault.json'),
  getApiTokenFilePath: () => path.join(tmpData, '.api-token'),
}));

vi.mock('./backupPathsConfig.ts', async () => {
  return {
    getAutoBackupDir: () => tmpAuto,
    getEmergencyBackupDir: () => tmpEmergency,
    readBackupPathsStatus: () => ({
      autoBackupDir: tmpAuto,
      emergencyBackupDir: tmpEmergency,
      defaultAutoBackupDir: tmpAuto,
      defaultEmergencyBackupDir: tmpEmergency,
    }),
  };
});

function writeMinimalValidZip(opts?: {
  slip?: boolean;
  bombFiles?: number;
  badJson?: boolean;
  tradesBody?: string;
}): string {
  const files: Record<string, Uint8Array> = {};
  const checksums: Record<string, string> = {};
  const add = (name: string, body: string) => {
    const bytes = strToU8(body);
    files[name] = bytes;
    if (name !== 'manifest.json') {
      checksums[name] = crypto.createHash('sha256').update(Buffer.from(bytes)).digest('hex');
    }
  };

  add('browser-localStorage.json', JSON.stringify({ k: 'v' }));
  add('app-data-backup.json', JSON.stringify({ version: 1 }));
  add('data/trades.json', opts?.tradesBody ?? '[{"id":"from-zip"}]');
  if (opts?.badJson) {
    add('data/holdings.json', '{not-json');
  }
  if (opts?.bombFiles) {
    for (let i = 0; i < opts.bombFiles; i += 1) {
      add(`data/pad-${i}.json`, '[]');
    }
  }
  if (opts?.slip) {
    files['../../evil.txt'] = strToU8('pwned');
  }

  const manifest = {
    format: 'trader-journal-emergency-zip-v1',
    exportedAt: new Date().toISOString(),
    username: 'test',
    fileChecksums: checksums,
  };
  files['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2));

  const filename = `trader-journal-emergency-test-${Date.now()}-${Math.random().toString(16).slice(2)}.zip`;
  const filePath = path.join(tmpEmergency, filename);
  fs.writeFileSync(filePath, Buffer.from(zipSync(files)));
  return filename;
}

describe('emergencyBackup safe restore', () => {
  beforeEach(() => {
    for (const dir of [tmpData, tmpAuto, tmpEmergency]) {
      for (const name of fs.readdirSync(dir)) {
        fs.rmSync(path.join(dir, name), { recursive: true, force: true });
      }
    }
    fs.writeFileSync(path.join(tmpData, 'trades.json'), '[{"id":"original"}]', 'utf8');
    fs.writeFileSync(path.join(tmpData, '.api-token'), 'token-before', 'utf8');
    fs.writeFileSync(path.join(tmpData, '.secret-key'), crypto.randomBytes(32).toString('hex'), 'utf8');
    vi.resetModules();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects zip-slip entries', async () => {
    const filename = writeMinimalValidZip({ slip: true });
    const { restoreEmergencyBackupArchive } = await import('./emergencyBackup.ts');
    const result = restoreEmergencyBackupArchive(filename);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.toLowerCase()).toMatch(/zip-slip|\.\./);
    expect(fs.readFileSync(path.join(tmpData, 'trades.json'), 'utf8')).toBe('[{"id":"original"}]');
    expect(fs.existsSync(path.join(tmpRoot, 'evil.txt'))).toBe(false);
  });

  it('rejects zip-bomb (too many files)', async () => {
    const mod = await import('./emergencyBackup.ts');
    const prev = mod.restoreLimits.maxFiles;
    mod.restoreLimits.maxFiles = 8;
    try {
      const filename = writeMinimalValidZip({ bombFiles: 10 });
      const result = mod.restoreEmergencyBackupArchive(filename);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.toLowerCase()).toMatch(/zip-bomb|too many/);
      expect(fs.readFileSync(path.join(tmpData, 'trades.json'), 'utf8')).toBe('[{"id":"original"}]');
    } finally {
      mod.restoreLimits.maxFiles = prev;
    }
  });

  it('rolls back to snapshot when restore validation fails', async () => {
    const filename = writeMinimalValidZip({ badJson: true });
    // badJson entry is added without updating checksum map correctly for holdings — also invalid JSON
    const { restoreEmergencyBackupArchive } = await import('./emergencyBackup.ts');
    const result = restoreEmergencyBackupArchive(filename);
    expect(result.ok).toBe(false);
    expect(fs.readFileSync(path.join(tmpData, 'trades.json'), 'utf8')).toBe('[{"id":"original"}]');
    expect(fs.readFileSync(path.join(tmpData, '.secret-key'), 'utf8').trim().length).toBeGreaterThan(0);
  });

  it('backup → delete key → restore (+ rotateApiToken) decrypts Telegram/Aster', async () => {
    const {
      resetSecretAesKeyCacheForTests,
      ensureSecretAesKey,
      sealAesWithKey,
      SECRET_KEY_FILENAME,
      SECRET_KEY_PORTABLE_FILENAME,
    } = await import('./secretAtRest.ts');
    resetSecretAesKeyCacheForTests();
    const key = ensureSecretAesKey();
    const portableHex = key.toString('hex');

    const tgSealed = sealAesWithKey('123456789:CCCCCCCCCCCCCCCCCCCCCC', key);
    const asterSealed = sealAesWithKey('0xdeadbeefprivate', key);
    fs.writeFileSync(
      path.join(tmpData, 'telegram-bots.json'),
      `${JSON.stringify(
        [
          {
            id: 'bot-restore',
            name: 'RestoreBot',
            botToken: tgSealed,
            chatId: '99',
            createdAt: '2024-01-01T00:00:00.000Z',
          },
        ],
        null,
        2,
      )}\n`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(tmpData, 'aster-credentials.enc.json'),
      `${JSON.stringify(
        { user: '0xuser', signer: '0xsigner', privateKeyEnc: asterSealed },
        null,
        2,
      )}\n`,
      'utf8',
    );
    fs.writeFileSync(path.join(tmpData, 'trades.json'), '[{"id":"pre-backup"}]', 'utf8');
    fs.writeFileSync(path.join(tmpData, SECRET_KEY_PORTABLE_FILENAME), `${portableHex}\n`, 'utf8');

    const { saveEmergencyBackupZip, restoreEmergencyBackupArchive, shouldSkipBackupEntry } =
      await import('./emergencyBackup.ts');
    expect(shouldSkipBackupEntry(SECRET_KEY_FILENAME)).toBe(false);
    expect(shouldSkipBackupEntry(SECRET_KEY_PORTABLE_FILENAME)).toBe(false);

    const password = 'test-backup-password-ok';
    const saved = saveEmergencyBackupZip({
      username: 'tester',
      password,
      browserStorage: { a: '1' },
      appDataBackupJson: JSON.stringify({ version: 1 }),
    });
    expect(fs.existsSync(saved.path)).toBe(true);
    expect(saved.filename.endsWith('.tjbak')).toBe(true);
    // Plaintext bot token must not appear outside ciphertext.
    const encBytes = fs.readFileSync(saved.path);
    expect(encBytes.subarray(0, 4).toString('utf8')).toBe('TJBE');
    expect(encBytes.includes(Buffer.from('123456789:CCCCCCCCCCCCCCCCCCCCCC', 'utf8'))).toBe(false);

    // Wipe live key + secrets to simulate lost machine state (keep archive).
    for (const name of [
      SECRET_KEY_FILENAME,
      SECRET_KEY_PORTABLE_FILENAME,
      'telegram-bots.json',
      'aster-credentials.enc.json',
      'trades.json',
    ]) {
      try {
        fs.unlinkSync(path.join(tmpData, name));
      } catch {
        /* ignore */
      }
    }
    resetSecretAesKeyCacheForTests();

    const wrong = restoreEmergencyBackupArchive(saved.filename, 'wrong-password');
    expect(wrong.ok).toBe(false);
    expect(fs.readFileSync(path.join(tmpData, '.api-token'), 'utf8')).toBe('token-before');

    const result = restoreEmergencyBackupArchive(saved.filename, password);
    if (!result.ok) throw new Error(`restore failed: ${result.error}`);

    expect(fs.readFileSync(path.join(tmpData, '.api-token'), 'utf8').trim()).not.toBe('token-before');
    expect(fs.existsSync(path.join(tmpData, SECRET_KEY_FILENAME))).toBe(true);
    expect(fs.existsSync(path.join(tmpData, SECRET_KEY_PORTABLE_FILENAME))).toBe(true);

    resetSecretAesKeyCacheForTests();
    const { loadTelegramBotsFromDisk } = await import('./telegramBotsDisk.ts');
    const { loadAsterCredentialsFromDisk } = await import('./asterCredentialsDisk.ts');
    const bots = loadTelegramBotsFromDisk();
    expect(bots).toHaveLength(1);
    expect(bots[0]?.tokenNeedsReentry).toBeFalsy();
    expect(bots[0]?.botToken).toBe('123456789:CCCCCCCCCCCCCCCCCCCCCC');
    const aster = loadAsterCredentialsFromDisk();
    expect(aster?.privateKey).toBe('0xdeadbeefprivate');
  });

  it('resolveSafeZipEntryPath blocks traversal', async () => {
    const { resolveSafeZipEntryPath } = await import('./emergencyBackup.ts');
    const root = path.join(tmpRoot, 'stage');
    fs.mkdirSync(root, { recursive: true });
    expect(() => resolveSafeZipEntryPath(root, '../../evil')).toThrow(/zip-slip/);
    expect(() => resolveSafeZipEntryPath(root, '/abs/path')).toThrow(/zip-slip/);
    expect(resolveSafeZipEntryPath(root, 'data/trades.json')).toBe(
      path.resolve(root, 'data', 'trades.json'),
    );
  });
});

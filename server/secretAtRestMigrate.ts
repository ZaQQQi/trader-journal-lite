import fs from 'node:fs';
import {
  ASTER_CREDENTIALS_FILE,
  loadAsterCredentialsFromDisk,
  saveAsterCredentialsToDisk,
} from './asterCredentialsDisk.ts';
import {
  getTelegramBotsFilePath,
  parseTelegramBotsFromDisk,
  saveTelegramBotsToDisk,
} from './telegramBotsDisk.ts';
import {
  aesPayloadFromSealed,
  ensureSecretAesKey,
  isAesSealedSecret,
  legacyTokenDerivedAesKey,
  openAesWithKey,
  openSecret,
} from './secretAtRest.ts';

/**
 * Re-seal AES secrets that still decrypt only with the legacy token-derived key
 * onto the independent `.secret-key` / current sealSecret scheme.
 */
export function migrateSecretsFromLegacyTokenKey(): { migrated: number; failed: number } {
  ensureSecretAesKey();
  let migrated = 0;
  let failed = 0;

  try {
    const botsFile = getTelegramBotsFilePath();
    if (fs.existsSync(botsFile)) {
      const raw = fs.readFileSync(botsFile, 'utf8');
      const diskBots = parseTelegramBotsFromDisk(raw);
      let needsRewrite = false;
      const opened = diskBots.map((bot) => {
        if (!isAesSealedSecret(bot.botToken)) {
          try {
            return { ...bot, botToken: openSecret(bot.botToken) };
          } catch {
            return bot;
          }
        }
        const payload = aesPayloadFromSealed(bot.botToken);
        if (!payload) return bot;
        try {
          const plain = openAesWithKey(payload, ensureSecretAesKey());
          return { ...bot, botToken: plain };
        } catch {
          try {
            const plain = openAesWithKey(payload, legacyTokenDerivedAesKey());
            needsRewrite = true;
            migrated += 1;
            return { ...bot, botToken: plain };
          } catch {
            failed += 1;
            return bot;
          }
        }
      });
      if (needsRewrite) {
        const writable = opened.filter((b) => b.botToken && !isAesSealedSecret(b.botToken));
        if (writable.length === opened.length) {
          saveTelegramBotsToDisk(writable);
        }
      }
    }
  } catch (err) {
    console.warn('[secretAtRest] telegram migration skipped:', err);
  }

  try {
    if (fs.existsSync(ASTER_CREDENTIALS_FILE)) {
      const raw = JSON.parse(fs.readFileSync(ASTER_CREDENTIALS_FILE, 'utf8')) as {
        privateKeyEnc?: string;
        user?: string;
        signer?: string;
      };
      const enc = typeof raw.privateKeyEnc === 'string' ? raw.privateKeyEnc : '';
      if (isAesSealedSecret(enc)) {
        const payload = aesPayloadFromSealed(enc);
        if (payload) {
          try {
            openAesWithKey(payload, ensureSecretAesKey());
          } catch {
            try {
              const plain = openAesWithKey(payload, legacyTokenDerivedAesKey());
              saveAsterCredentialsToDisk({
                user: String(raw.user ?? ''),
                signer: String(raw.signer ?? ''),
                privateKey: plain,
              });
              migrated += 1;
            } catch {
              failed += 1;
            }
          }
        }
      } else {
        const creds = loadAsterCredentialsFromDisk();
        if (creds) saveAsterCredentialsToDisk(creds);
      }
    }
  } catch (err) {
    console.warn('[secretAtRest] aster migration skipped:', err);
  }

  return { migrated, failed };
}

/** Call once at API startup. */
export function ensureSecretAtRestReady(): void {
  ensureSecretAesKey();
  try {
    migrateSecretsFromLegacyTokenKey();
  } catch (err) {
    console.warn('[secretAtRest] migration error:', err);
  }
}

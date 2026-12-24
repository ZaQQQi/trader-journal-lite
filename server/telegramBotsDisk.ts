import fs from 'node:fs';
import path from 'node:path';
import { getProjectDataDir } from './appDataPaths.ts';
import { readTextFileWithBackup, writeFileAtomic } from './atomicFile.ts';
import { openSecret, sealSecret } from './secretAtRest.ts';
import type { TelegramBotConfig } from '../src/priceAlertTypes.ts';

/** Resolved at call time so TJ_APP_DIR / smoke temp dirs are never stale from import. */
export function getTelegramBotsFilePath(): string {
  return path.join(getProjectDataDir(), 'telegram-bots.json');
}

function sealBot(bot: TelegramBotConfig): TelegramBotConfig {
  return {
    id: bot.id,
    name: bot.name,
    botToken: sealSecret(bot.botToken),
    chatId: bot.chatId,
    createdAt: bot.createdAt,
  };
}

function openBot(bot: TelegramBotConfig): TelegramBotConfig {
  try {
    return {
      id: bot.id,
      name: bot.name,
      botToken: openSecret(bot.botToken),
      chatId: bot.chatId,
      createdAt: bot.createdAt,
    };
  } catch {
    // Keep the row; mark for re-entry. Do not drop from the list or rewrite disk.
    return {
      id: bot.id,
      name: bot.name,
      botToken: '',
      chatId: bot.chatId,
      createdAt: bot.createdAt,
      tokenNeedsReentry: true,
    };
  }
}

/** Parse disk JSON without applying decrypt filters. */
export function parseTelegramBotsFromDisk(raw: string): TelegramBotConfig[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: TelegramBotConfig[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const row = item as Record<string, unknown>;
      const id = typeof row.id === 'string' ? row.id : '';
      const name = typeof row.name === 'string' ? row.name.trim() : '';
      const botToken = typeof row.botToken === 'string' ? row.botToken.trim() : '';
      const chatId = typeof row.chatId === 'string' ? row.chatId.trim() : '';
      const createdAt = typeof row.createdAt === 'string' ? row.createdAt : '';
      if (!id || !name || !chatId || !botToken) continue;
      out.push({ id, name, botToken, chatId, createdAt });
    }
    return out;
  } catch {
    return [];
  }
}

/** Parse disk JSON and decrypt tokens (legacy plaintext still works). Never filters failed decrypts. */
export function decryptTelegramBotsJson(raw: string): TelegramBotConfig[] {
  return parseTelegramBotsFromDisk(raw).map(openBot);
}

/** Serialize bots with sealed tokens for disk. */
export function encryptTelegramBotsJson(bots: TelegramBotConfig[]): string {
  const sealed = bots.filter((b) => Boolean(b.botToken)).map(sealBot);
  return `${JSON.stringify(sealed, null, 2)}\n`;
}

/**
 * When the client posts bots with empty tokens + tokenNeedsReentry, keep sealed tokens from disk
 * so a failed decrypt never truncates the on-disk list.
 */
export function mergeTelegramBotsPreserveSealedTokens(
  incoming: TelegramBotConfig[],
): TelegramBotConfig[] {
  let diskById = new Map<string, string>();
  try {
    const botsFile = getTelegramBotsFilePath();
    if (fs.existsSync(botsFile)) {
      const raw = fs.readFileSync(botsFile, 'utf8');
      for (const bot of parseTelegramBotsFromDisk(raw)) {
        diskById.set(bot.id, bot.botToken);
      }
    }
  } catch {
    diskById = new Map();
  }

  return incoming
    .map((bot) => {
      if (bot.botToken) return { ...bot, tokenNeedsReentry: undefined };
      const prev = diskById.get(bot.id);
      if (prev) return { ...bot, botToken: prev, tokenNeedsReentry: undefined };
      return bot;
    })
    .filter((b) => Boolean(b.botToken));
}

/** Redacted copy for emergency backups (no usable tokens). */
export function redactTelegramBotsJson(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return '[]\n';
    const bots = parsed.map((item) => {
      if (!item || typeof item !== 'object') return item;
      return { ...(item as Record<string, unknown>), botToken: '[redacted]' };
    });
    return `${JSON.stringify(bots, null, 2)}\n`;
  } catch {
    return '[]\n';
  }
}

/** Read + decrypt bots without migrating/rewriting the file. */
export function readTelegramBotsFromDiskNoMigrate(): TelegramBotConfig[] {
  try {
    const read = readTextFileWithBackup(getTelegramBotsFilePath());
    if (!read) return [];
    return decryptTelegramBotsJson(read.raw);
  } catch {
    return [];
  }
}

export function loadTelegramBotsFromDisk(): TelegramBotConfig[] {
  try {
    const read = readTextFileWithBackup(getTelegramBotsFilePath());
    if (!read) return [];
    const bots = decryptTelegramBotsJson(read.raw);
    const canMigrate =
      bots.length > 0 &&
      bots.every((b) => !b.tokenNeedsReentry && b.botToken) &&
      !/"botToken"\s*:\s*"enc:v1:/.test(read.raw);
    // Migrate plaintext → sealed only when every token decrypted cleanly.
    // Never persist a truncated list after decrypt failures.
    if (canMigrate) {
      try {
        saveTelegramBotsToDisk(bots);
      } catch {
        /* ignore migrate failure */
      }
    }
    return bots;
  } catch {
    return [];
  }
}

export function saveTelegramBotsToDisk(bots: TelegramBotConfig[]): void {
  const botsFile = getTelegramBotsFilePath();
  fs.mkdirSync(path.dirname(botsFile), { recursive: true });
  writeFileAtomic(botsFile, encryptTelegramBotsJson(bots));
}

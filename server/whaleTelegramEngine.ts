import fs from 'node:fs';
import path from 'node:path';
import { fetchWhaleFeedSnapshot } from './hyperliquidWhaleFeed.ts';
import { sendTelegramMessage } from './telegramBot.ts';
import {
  appendSummaryEvents,
  cooldownKey,
  effectiveInstantMinUsd,
  feedMinUsdForPoll,
  isDailySummaryEnabled,
  isInstantScenarioEnabled,
  parseWhaleTelegramConfig,
  prepareWhaleTelegramBeforeSave,
  shouldSendWhaleDailySummaryNow,
  trimSentIds,
  activeTelegramFeedAddresses,
  whaleEventFingerprint,
  type WhaleTelegramConfig,
} from '../src/whaleTelegramTypes.ts';
import type { WhaleFeedEvent } from '../src/whaleFeedTypes.ts';
import type { TelegramBotConfig } from '../src/priceAlertTypes.ts';
import { getProjectDataDir } from './appDataPaths.ts';
import { readTextFileWithBackup, writeFileAtomic } from './atomicFile.ts';
import { loadTelegramBotsFromDisk } from './telegramBotsDisk.ts';
import {
  eventPassesInstantKinds,
  formatWhaleDailySummaryTelegramMessage,
  formatWhaleInstantTelegramMessage,
  formatWhaleTelegramTestMessage,
} from './whaleTelegramMessage.ts';
import { dateKeyInTimezone } from '../src/journalDigestTypes.ts';

const DATA_DIR = getProjectDataDir();
const CONFIG_FILE = path.join(DATA_DIR, 'whale-telegram.json');

const TICK_MS = 45_000;
let schedulerStarted = false;
let ticking = false;

function readJsonFile(filePath: string): string | null {
  return readTextFileWithBackup(filePath)?.raw ?? null;
}

function writeConfig(config: WhaleTelegramConfig): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const prepared = prepareWhaleTelegramBeforeSave(config);
  writeFileAtomic(CONFIG_FILE, `${JSON.stringify(prepared, null, 2)}\n`);
}

export function loadWhaleTelegramConfig(): WhaleTelegramConfig {
  const raw = readJsonFile(CONFIG_FILE);
  if (!raw) return parseWhaleTelegramConfig('{}');
  return parseWhaleTelegramConfig(raw);
}

function loadBots(): TelegramBotConfig[] {
  return loadTelegramBotsFromDisk();
}

function findBot(config: WhaleTelegramConfig): TelegramBotConfig | null {
  if (!config.botId) return null;
  return loadBots().find((b) => b.id === config.botId) ?? null;
}

function isOnCooldown(config: WhaleTelegramConfig, event: WhaleFeedEvent, now: Date): boolean {
  if (config.cooldownMinutes <= 0) return false;
  const key = cooldownKey(event);
  const until = config.cooldownUntil[key];
  if (!until) return false;
  const ms = Date.parse(until);
  return Number.isFinite(ms) && ms > now.getTime();
}

function setCooldown(config: WhaleTelegramConfig, event: WhaleFeedEvent, now: Date): void {
  if (config.cooldownMinutes <= 0) return;
  const key = cooldownKey(event);
  const until = new Date(now.getTime() + config.cooldownMinutes * 60_000);
  config.cooldownUntil[key] = until.toISOString();
}

function shouldSendInstant(config: WhaleTelegramConfig, event: WhaleFeedEvent, now: Date): boolean {
  if (!isInstantScenarioEnabled(config)) return false;
  // First snapshot after process start / new wallet — not a real open.
  if (event.bootstrap) return false;
  if (!eventPassesInstantKinds(event.kind, config.instantKinds)) return false;
  if (event.notionalUsd < effectiveInstantMinUsd(config)) return false;
  if (isOnCooldown(config, event, now)) return false;
  const fp = whaleEventFingerprint(event);
  if (config.sentEventIds.includes(fp)) return false;
  return true;
}

function realFeedEvents(events: WhaleFeedEvent[]): WhaleFeedEvent[] {
  return events.filter((e) => !e.bootstrap);
}

async function deliverInstant(
  config: WhaleTelegramConfig,
  bot: TelegramBotConfig,
  event: WhaleFeedEvent,
  now: Date,
): Promise<boolean> {
  const text = formatWhaleInstantTelegramMessage(config, event);
  const result = await sendTelegramMessage(bot.botToken, bot.chatId, text);
  if (!result.ok) return false;
  const fp = whaleEventFingerprint(event);
  config.sentEventIds = trimSentIds([...config.sentEventIds, fp]);
  setCooldown(config, event, now);
  return true;
}

export async function runWhaleTelegramTick(): Promise<void> {
  if (ticking) return;
  ticking = true;
  try {
    const config = loadWhaleTelegramConfig();
    if (!config.enabled || !config.botId) return;
    const feedAddresses = activeTelegramFeedAddresses(config);
    if (feedAddresses.length === 0 && !config.includeSeedAddresses) return;

    const bot = findBot(config);
    if (!bot) return;

    const now = new Date();
    const minUsd = feedMinUsdForPoll(config);
    const snapshot = await fetchWhaleFeedSnapshot({
      addresses: feedAddresses,
      minUsd,
      includeSeeds: config.includeSeedAddresses,
    });

    const newEvents = realFeedEvents(snapshot.events);

    if (!config.feedWarmedUp) {
      const fps = newEvents.map(whaleEventFingerprint);
      config.sentEventIds = trimSentIds([...config.sentEventIds, ...fps]);
      config.feedWarmedUp = true;
      writeConfig(config);
      return;
    }

    if (isDailySummaryEnabled(config)) {
      config.pendingSummaryEvents = appendSummaryEvents(config.pendingSummaryEvents, newEvents);
    }

    if (isInstantScenarioEnabled(config)) {
      for (const event of newEvents) {
        if (!shouldSendInstant(config, event, now)) continue;
        const ok = await deliverInstant(config, bot, event, now);
        if (!ok) break;
      }
    }

    if (shouldSendWhaleDailySummaryNow(config, now)) {
      const todayKey = dateKeyInTimezone(now, config.timezone);
      const text = formatWhaleDailySummaryTelegramMessage(
        config,
        config.pendingSummaryEvents,
        `За сутки до ${config.sendTime} (${config.timezone})`,
      );
      const result = await sendTelegramMessage(bot.botToken, bot.chatId, text);
      if (result.ok) {
        config.pendingSummaryEvents = [];
        config.lastSummaryDateKey = todayKey;
      }
    }

    writeConfig(config);
  } finally {
    ticking = false;
  }
}

export function ensureWhaleTelegramScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;
  // In-memory position baseline is empty after process restart — force a quiet warm-up
  // so existing positions are not blasted to Telegram as fake "opens".
  try {
    const config = loadWhaleTelegramConfig();
    if (config.feedWarmedUp) {
      writeConfig({ ...config, feedWarmedUp: false });
    }
  } catch {
    /* ignore */
  }
  setTimeout(() => void runWhaleTelegramTick(), 15_000);
  setInterval(() => void runWhaleTelegramTick(), TICK_MS);
}

export async function sendWhaleTelegramTest(): Promise<{ ok: boolean; error?: string }> {
  const config = loadWhaleTelegramConfig();
  const bot = findBot(config);
  if (!bot) return { ok: false, error: 'Bot not found' };
  const result = await sendTelegramMessage(
    bot.botToken,
    bot.chatId,
    formatWhaleTelegramTestMessage(),
  );
  return result.ok ? { ok: true } : { ok: false, error: result.error };
}

export async function sendWhaleTelegramSummaryNow(): Promise<{ ok: boolean; error?: string }> {
  const config = loadWhaleTelegramConfig();
  if (!config.botId) return { ok: false, error: 'No bot selected' };
  const bot = findBot(config);
  if (!bot) return { ok: false, error: 'Bot not found' };

  const text = formatWhaleDailySummaryTelegramMessage(
    config,
    config.pendingSummaryEvents,
    'Сводка (ручная отправка)',
  );
  const result = await sendTelegramMessage(bot.botToken, bot.chatId, text);
  if (!result.ok) return { ok: false, error: result.error };

  const next = prepareWhaleTelegramBeforeSave({
    ...config,
    pendingSummaryEvents: [],
    lastSummaryDateKey: dateKeyInTimezone(new Date(), config.timezone),
  });
  writeConfig(next);
  return { ok: true };
}

import fs from 'node:fs';
import path from 'node:path';
import {
  dueJournalDigestSendSlot,
  nextJournalDigestStateAfterSend,
  parseJournalTelegramDigest,
  prepareJournalDigestBeforeSave,
  shouldSendJournalDigestNow,
  type JournalTelegramDigestConfig,
} from '../src/journalDigestTypes.ts';
import type { TelegramBotConfig } from '../src/priceAlertTypes.ts';
import { getProjectDataDir } from './appDataPaths.ts';
import { readTextFileWithBackup, writeFileAtomic } from './atomicFile.ts';
import { loadTelegramBotsFromDisk } from './telegramBotsDisk.ts';
import {
  buildJournalDigestTelegramMessage,
  mergeDigestTradesWithLiveOpens,
  parseDigestTrades,
} from './journalDigestMessage.ts';
import { fetchLiveExchangeOpenDigestTrades } from './journalDigestLivePositions.ts';
import { sendTelegramMessage } from './telegramBot.ts';

const DATA_DIR = getProjectDataDir();
const DIGEST_FILE = path.join(DATA_DIR, 'journal-telegram-digest.json');
const TRADES_FILE = path.join(DATA_DIR, 'trades.json');

const CHECK_MS = 60_000;
let schedulerStarted = false;
let ticking = false;
const digestFailedSlots = new Map<string, number>();
const digestNoticeSlots = new Set<string>();

function digestSlotKey(config: JournalTelegramDigestConfig, now: Date): string {
  const dueSlot =
    config.scheduleMode === 'daily' ? dueJournalDigestSendSlot(config, now) : null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: config.timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';
  const date = `${get('year')}-${get('month')}-${get('day')}`;
  const time = dueSlot ?? `${get('hour')}:${get('minute')}`;
  return `${date}:${time}`;
}

function readJsonFile(filePath: string): string | null {
  return readTextFileWithBackup(filePath)?.raw ?? null;
}

function writeDigest(config: JournalTelegramDigestConfig): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const prepared = prepareJournalDigestBeforeSave(config);
  writeFileAtomic(DIGEST_FILE, `${JSON.stringify(prepared, null, 2)}\n`);
}

export function loadJournalDigestConfig(): JournalTelegramDigestConfig {
  const raw = readJsonFile(DIGEST_FILE);
  if (!raw) return parseJournalTelegramDigest('{}');
  return parseJournalTelegramDigest(raw);
}

function loadBots(): TelegramBotConfig[] {
  return loadTelegramBotsFromDisk();
}

export async function deliverJournalDigest(
  config: JournalTelegramDigestConfig,
  options?: { force?: boolean; touchSchedule?: boolean },
): Promise<{ ok: boolean; error?: string }> {
  const now = new Date();
  if (!options?.force && !shouldSendJournalDigestNow(config, now)) {
    return { ok: false, error: 'Not due yet' };
  }
  if (!config.botId) return { ok: false, error: 'No bot selected' };

  const bot = loadBots().find((b) => b.id === config.botId);
  if (!bot) return { ok: false, error: 'Bot not found' };

  const tradesRaw = readJsonFile(TRADES_FILE);
  const fileTrades = tradesRaw ? parseDigestTrades(tradesRaw) : [];
  const live = await fetchLiveExchangeOpenDigestTrades(fileTrades);
  const allSourcesFailed =
    live.sources.length > 0 && live.sources.every((source) => source.status === 'failed');
  if (allSourcesFailed) {
    console.info(
      `digest sources ok=0 failed=${live.sources.length} fallbackCache=0 incomplete=true`,
    );
    if (options?.force || options?.touchSchedule === false) {
      return { ok: false, error: 'all_sources_failed' };
    }
    const slotKey = digestSlotKey(config, now);
    const attemptCount = (digestFailedSlots.get(slotKey) ?? 0) + 1;
    digestFailedSlots.set(slotKey, attemptCount);
    if (!digestNoticeSlots.has(slotKey)) {
      const warning =
        '⚠️ Не удалось получить открытые позиции (нет связи с биржами)';
      const sent = await sendTelegramMessage(bot.botToken, bot.chatId, warning);
      if (!sent.ok) return { ok: false, error: sent.error };
      digestNoticeSlots.add(slotKey);
    }
    if (attemptCount >= 30) {
      const dueSlot =
        config.scheduleMode === 'daily'
          ? dueJournalDigestSendSlot(config, now)
          : null;
      const next = nextJournalDigestStateAfterSend(config, now, dueSlot);
      writeDigest(next);
      digestFailedSlots.delete(slotKey);
      digestNoticeSlots.delete(slotKey);
    }
    return { ok: false, error: 'all_sources_failed' };
  }
  // Journal file opens always stay in the merge; live opens supplement / overlay uPnL.
  const trades = mergeDigestTradesWithLiveOpens(fileTrades, live.trades);
  const failedSourceCount = live.sources.filter((source) => source.status === 'failed').length;
  const fallbackCacheCount = live.trades.filter((trade) => trade.staleCache).length;
  console.info(
    `digest sources ok=${live.sources.length - failedSourceCount} failed=${failedSourceCount} fallbackCache=${fallbackCacheCount} incomplete=${live.incomplete}`,
  );
  const text = buildJournalDigestTelegramMessage(
    {
      includeOpenPositions: config.includeOpenPositions,
      includeSummary: config.includeSummary,
      includeClosedPeriod: config.includeClosedPeriod,
      closedPeriodDays: config.closedPeriodDays,
      messageLocale: config.messageLocale,
    },
    trades,
    now,
    {
      walletsUnknown: !live.walletsResolved,
      incomplete: live.incomplete,
      failedSourceCount,
      sourceCount: live.sources.length,
    },
  );
  const result = await sendTelegramMessage(bot.botToken, bot.chatId, text);
  if (!result.ok) return { ok: false, error: result.error };
  const slotKey = digestSlotKey(config, now);
  digestFailedSlots.delete(slotKey);
  digestNoticeSlots.delete(slotKey);

  const touchSchedule = options?.touchSchedule !== false;
  if (touchSchedule) {
    const sentSlot =
      config.scheduleMode === 'daily' ? dueJournalDigestSendSlot(config, now) : null;
    const next = nextJournalDigestStateAfterSend(config, now, sentSlot);
    writeDigest(next);
  }
  return { ok: true };
}

/** Тест из настроек: полный дайджест без сдвига расписания. */
export async function sendJournalDigestTest(): Promise<{ ok: boolean; error?: string }> {
  const config = loadJournalDigestConfig();
  if (!config.botId) return { ok: false, error: 'No bot selected' };
  return deliverJournalDigest(config, { force: true, touchSchedule: false });
}

export async function runJournalDigestTick(): Promise<void> {
  if (ticking) return;
  ticking = true;
  try {
    const config = loadJournalDigestConfig();
    if (!config.enabled) return;
    await deliverJournalDigest(config);
  } finally {
    ticking = false;
  }
}

export function ensureJournalDigestScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;
  setTimeout(() => void runJournalDigestTick(), 12_000);
  setInterval(() => void runJournalDigestTick(), CHECK_MS);
}

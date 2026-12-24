import fs from 'node:fs';
import path from 'node:path';
import {
  dueJournalTradesExportSendSlot,
  nextJournalTradesExportStateAfterSend,
  parseJournalTradesExport,
  prepareJournalTradesExportBeforeSave,
  shouldSendJournalTradesExportNow,
  type JournalTradesExportConfig,
} from '../src/journalTradesExportTypes.ts';
import type { TelegramBotConfig } from '../src/priceAlertTypes.ts';
import { getProjectDataDir, getTraderJournalAppDir } from './appDataPaths.ts';
import { readTextFileWithBackup, writeFileAtomic } from './atomicFile.ts';
import { loadTelegramBotsFromDisk } from './telegramBotsDisk.ts';
import { parseDigestTrades } from './journalDigestMessage.ts';
import {
  buildTradesExportFile,
  buildTradesExportFilename,
  tradesExportContainsFullAddress,
  type TradesExportOpenedAtHint,
} from './journalTradesExportBuild.ts';
import { fetchTradesExportLivePositions } from './journalTradesExportPositions.ts';
import { readJournalWalletLabels } from './journalWalletLabelsDisk.ts';
import { sendTelegramDocument, sendTelegramMessage } from './telegramBot.ts';
import {
  decideTradesExportDelivery,
  readTradesExportLastGood,
  writeTradesExportLastGood,
} from './journalTradesExportGuard.ts';

const DATA_DIR = getProjectDataDir();
const EXPORT_FILE = path.join(DATA_DIR, 'journal-telegram-trades-export.json');
const TRADES_FILE = path.join(DATA_DIR, 'trades.json');
const ASSISTANT_OPEN_FILE = path.join(getTraderJournalAppDir(), 'export', 'trades-open.json');

const CHECK_MS = 60_000;
const FAIL_TEXT = 'Не удалось получить позиции';

let schedulerStarted = false;
let ticking = false;
const failedSlots = new Map<string, number>();
const failNoticeSlots = new Set<string>();

function timezoneSlotKey(config: JournalTradesExportConfig, now: Date, slot: string): string {
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: config.timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  return `${date}:${slot}`;
}

function readJsonFile(filePath: string): string | null {
  return readTextFileWithBackup(filePath)?.raw ?? null;
}

function writeExportConfig(config: JournalTradesExportConfig): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const prepared = prepareJournalTradesExportBeforeSave(config);
  writeFileAtomic(EXPORT_FILE, `${JSON.stringify(prepared, null, 2)}\n`);
}

export function loadJournalTradesExportConfig(): JournalTradesExportConfig {
  const raw = readJsonFile(EXPORT_FILE);
  if (!raw) return parseJournalTradesExport('{}');
  return parseJournalTradesExport(raw);
}

function loadBots(): TelegramBotConfig[] {
  return loadTelegramBotsFromDisk();
}

function resolveChatId(config: JournalTradesExportConfig, bot: TelegramBotConfig): string {
  const override = config.chatId.trim();
  if (override) return override;
  return bot.chatId.trim();
}

/** Same asset+side → entryDate mapping as assistant trades-open.json. */
function loadOpenedAtHints(): TradesExportOpenedAtHint[] {
  const hints: TradesExportOpenedAtHint[] = [];
  const tradesRaw = readJsonFile(TRADES_FILE);
  if (tradesRaw) {
    for (const t of parseDigestTrades(tradesRaw)) {
      if (t.exitPrice != null) continue;
      hints.push({ asset: t.asset, side: t.side, entryDate: t.entryDate });
    }
  }
  if (hints.length > 0) return hints;
  try {
    if (!fs.existsSync(ASSISTANT_OPEN_FILE)) return hints;
    const parsed = JSON.parse(fs.readFileSync(ASSISTANT_OPEN_FILE, 'utf8')) as {
      positions?: Array<{ asset?: string; side?: string; entryDate?: string }>;
    };
    for (const p of parsed.positions ?? []) {
      if (!p?.asset) continue;
      const side = p.side === 'short' ? 'short' : 'long';
      hints.push({ asset: p.asset, side, entryDate: p.entryDate });
    }
  } catch {
    /* ignore */
  }
  return hints;
}

export async function deliverJournalTradesExport(
  config: JournalTradesExportConfig,
  options?: { force?: boolean; touchSchedule?: boolean },
): Promise<{ ok: boolean; error?: string }> {
  const now = new Date();
  if (!options?.force && !shouldSendJournalTradesExportNow(config, now)) {
    return { ok: false, error: 'Not due yet' };
  }
  if (!config.botId) return { ok: false, error: 'No bot selected' };

  const bot = loadBots().find((b) => b.id === config.botId);
  if (!bot) return { ok: false, error: 'Bot not found' };
  if (!bot.botToken) return { ok: false, error: 'Bot token missing' };
  const botToken = bot.botToken;

  const chatId = resolveChatId(config, bot);
  if (!chatId) return { ok: false, error: 'No chat id' };
  const resolvedChatId = chatId;

  // Fresh exchange poll (server-side equivalent of «Обновить»).
  const live = await fetchTradesExportLivePositions();
  const dueSlot = dueJournalTradesExportSendSlot(config, now);
  const sentSlot = timezoneSlotKey(config, now, dueSlot ?? 'unscheduled');
  const lastGood = readTradesExportLastGood();
  const decision = decideTradesExportDelivery(live, lastGood);
  if (decision.action === 'skip') {
    console.info(`[journal-trades-export] skip reason=${decision.reason}`);
    console.info(
      `[journal-trades-export] send fail-notice reason=${decision.reason} wallets=${live.walletCount}`,
    );
    if (options?.force || options?.touchSchedule === false) {
      return { ok: false, error: decision.reason };
    }
    const attemptCount = (failedSlots.get(sentSlot) ?? 0) + 1;
    failedSlots.set(sentSlot, attemptCount);
    if (!failNoticeSlots.has(sentSlot)) {
      const failSend = await sendTelegramMessage(botToken, resolvedChatId, FAIL_TEXT);
      if (!failSend.ok) return { ok: false, error: failSend.error };
      failNoticeSlots.add(sentSlot);
    }
    if (attemptCount >= 30) {
      const next = nextJournalTradesExportStateAfterSend(config, now, dueSlot);
      writeExportConfig(next);
      failedSlots.delete(sentSlot);
      failNoticeSlots.delete(sentSlot);
    }
    return { ok: false, error: decision.reason };
  }
  if (decision.zeroAfterNonzero) {
    console.info('[journal-trades-export] zero_after_nonzero');
  }
  if (!live.ok) return { ok: false, error: live.error };
  {
    const labels = readJournalWalletLabels();
    const file = buildTradesExportFile(
      live.rows,
      labels,
      now,
      config.timezone,
      loadOpenedAtHints(),
      { incomplete: decision.incomplete, sources: live.sources },
    );
    if (tradesExportContainsFullAddress(file)) {
      console.info('[journal-trades-export] blocked: payload would contain address');
      const failSend = await sendTelegramMessage(botToken, resolvedChatId, FAIL_TEXT);
      if (!failSend.ok) return { ok: false, error: failSend.error };
    } else {
      const filename = buildTradesExportFilename(now, config.timezone);
      const body = `${JSON.stringify(file, null, 2)}\n`;
      console.info(
        `[journal-trades-export] sendDocument positions=${file.positions.length} wallets=${live.walletCount}`,
      );
      const doc = await sendTelegramDocument(botToken, resolvedChatId, filename, body);
      if (!doc.ok) return { ok: false, error: doc.error };
      failedSlots.delete(sentSlot);
      failNoticeSlots.delete(sentSlot);
      if (!decision.incomplete) {
        const perVenue: Record<string, number> = {};
        for (const row of live.rows) {
          const venue = row.venue || 'Unknown';
          perVenue[venue] = (perVenue[venue] ?? 0) + 1;
        }
        writeTradesExportLastGood({
          positionCount: live.rows.length,
          perVenue,
        });
      }
    }
  }

  const touchSchedule = options?.touchSchedule !== false;
  if (touchSchedule) {
    const sentSlot = dueJournalTradesExportSendSlot(config, now);
    const next = nextJournalTradesExportStateAfterSend(config, now, sentSlot);
    writeExportConfig(next);
  }
  return { ok: true };
}

export async function sendJournalTradesExportTest(): Promise<{ ok: boolean; error?: string }> {
  const config = loadJournalTradesExportConfig();
  if (!config.botId) return { ok: false, error: 'No bot selected' };
  return deliverJournalTradesExport(config, { force: true, touchSchedule: false });
}

/** Sanitized live rows for verify (no wallet addresses / secrets). */
export async function previewJournalTradesExportLivePositions(): Promise<{
  ok: boolean;
  error?: string;
  walletCount?: number;
  incomplete?: boolean;
  sources?: Array<{ source: string; status: string; rows: number }>;
  positions: Array<{
    venue: string;
    asset: string;
    side: string;
    entry: number;
    mark: number | null;
    size: number;
  }>;
}> {
  const live = await fetchTradesExportLivePositions();
  if (!live.ok) {
    return {
      ok: false,
      error: live.error,
      walletCount: live.walletCount,
      incomplete: live.incomplete,
      sources: live.sources,
      positions: [],
    };
  }
  return {
    ok: true,
    walletCount: live.walletCount,
    incomplete: live.incomplete,
    sources: live.sources,
    positions: live.rows.map((r) => ({
      venue: r.venue,
      asset: r.asset,
      side: r.side,
      entry: r.entry,
      mark: r.mark ?? null,
      size: r.size,
    })),
  };
}

export async function runJournalTradesExportTick(): Promise<void> {
  if (ticking) return;
  ticking = true;
  try {
    const config = loadJournalTradesExportConfig();
    if (!config.enabled) return;
    await deliverJournalTradesExport(config);
  } finally {
    ticking = false;
  }
}

export function ensureJournalTradesExportScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;
  setTimeout(() => void runJournalTradesExportTick(), 18_000);
  setInterval(() => void runJournalTradesExportTick(), CHECK_MS);
}

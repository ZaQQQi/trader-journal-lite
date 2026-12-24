import fs from 'node:fs';
import path from 'node:path';
import {
  parsePriceAlertRules,
  preparePriceAlertRulesBeforeSave,
  evaluatePriceAlertCrosses,
  nextPriceAlertStateAfterTick,
  quoteSnapshotTrustedForCrosses,
  type PriceAlertRule,
  type TelegramBotConfig,
} from '../src/priceAlertTypes.ts';
import { getProjectDataDir } from './appDataPaths.ts';
import { readTextFileWithBackup, writeFileAtomic } from './atomicFile.ts';
import { fetchPriceAlertQuotesBatch } from './priceAlertQuotes.ts';
import { formatPriceAlertTelegramMessage, sendTelegramMessage } from './telegramBot.ts';
import { loadTelegramBotsFromDisk } from './telegramBotsDisk.ts';

function getRulesFilePath(): string {
  return path.join(getProjectDataDir(), 'price-alerts.json');
}

const POLL_MS = 60_000;
let schedulerStarted = false;
let ticking = false;

function readJsonFile(filePath: string): string | null {
  return readTextFileWithBackup(filePath)?.raw ?? null;
}

function writeRules(rules: PriceAlertRule[]): void {
  const rulesFile = getRulesFilePath();
  fs.mkdirSync(path.dirname(rulesFile), { recursive: true });
  const prepared = preparePriceAlertRulesBeforeSave(rules);
  writeFileAtomic(rulesFile, `${JSON.stringify(prepared, null, 2)}\n`);
}

function loadBots(): TelegramBotConfig[] {
  return loadTelegramBotsFromDisk();
}

function loadRules(): PriceAlertRule[] {
  const raw = readJsonFile(getRulesFilePath());
  if (!raw) return [];
  return parsePriceAlertRules(raw);
}

function ruleQuoteKey(rule: PriceAlertRule): string {
  return `${rule.assetClass}:${rule.quoteId}`;
}

export async function runPriceAlertsTick(): Promise<void> {
  if (ticking) return;
  ticking = true;
  try {
    const bots = loadBots();
    const botById = new Map(bots.map((b) => [b.id, b]));
    let rules = loadRules();
    const active = rules.filter((r) => r.enabled);
    if (active.length === 0) return;

    const uniqueQuotes = new Map<string, { assetClass: PriceAlertRule['assetClass']; quoteId: string }>();
    for (const rule of active) {
      const key = ruleQuoteKey(rule);
      if (!uniqueQuotes.has(key)) {
        uniqueQuotes.set(key, { assetClass: rule.assetClass, quoteId: rule.quoteId });
      }
    }

    let priceMap = new Map<string, number>();
    try {
      const quoteIdToSymbol = new Map<string, string>();
      for (const rule of active) {
        const key = ruleQuoteKey(rule);
        if (!quoteIdToSymbol.has(key)) {
          quoteIdToSymbol.set(key, rule.displaySymbol);
        }
      }
      priceMap = await fetchPriceAlertQuotesBatch(
        [...uniqueQuotes.entries()].map(([key, meta]) => ({
          key,
          assetClass: meta.assetClass,
          quoteId: meta.quoteId,
          displaySymbol: quoteIdToSymbol.get(key),
        })),
        { bypassCache: true },
      );
    } catch (e) {
      console.warn('[priceAlerts] quote batch failed:', e);
    }

    let changed = false;
    const now = new Date();

    rules = await Promise.all(
      rules.map(async (rule) => {
      if (!rule.enabled) return rule;

      const price = priceMap.get(ruleQuoteKey(rule));
      if (price == null) return rule;

      if (rule.lastPrice == null || !Number.isFinite(rule.lastPrice)) {
        changed = true;
        return { ...rule, lastPrice: price };
      }

      const firedLevels = evaluatePriceAlertCrosses(rule, price, now.getTime());
      if (
        firedLevels.length > 0 &&
        !quoteSnapshotTrustedForCrosses(price, firedLevels, rule.condition)
      ) {
        console.warn(
          `[priceAlerts] ignore crosses for ${rule.displaySymbol}: suspicious quote $${price} vs levels ${firedLevels.join(', ')}`,
        );
        return rule;
      }
      const bot = botById.get(rule.botId);
      const deliveredLevels: number[] = [];

      if (firedLevels.length > 0) {
        if (!bot?.botToken || !bot.chatId) {
          console.warn(
            `[priceAlerts] skip Telegram for ${rule.displaySymbol}: bot missing in telegram-bots.json (id=${rule.botId}). Re-save bot in Settings.`,
          );
        } else {
          for (const level of firedLevels) {
            const send = await sendTelegramMessage(
              bot.botToken,
              bot.chatId,
              formatPriceAlertTelegramMessage({
                displaySymbol: rule.displaySymbol,
                condition: rule.condition,
                targetPrice: level,
                priceUsd: price,
                botName: bot.name,
              }),
            );
            if (send.ok) {
              deliveredLevels.push(level);
            } else {
              console.warn(
                `[priceAlerts] Telegram failed for ${rule.displaySymbol} @ ${level}: ${send.error}`,
              );
            }
          }
        }
      }

      const next = nextPriceAlertStateAfterTick(rule, price, deliveredLevels, now);
      if (
        next.lastPrice !== rule.lastPrice ||
        next.lastTriggeredAt !== rule.lastTriggeredAt ||
        next.enabled !== rule.enabled ||
        next.triggeredPrices.length !== rule.triggeredPrices.length
      ) {
        changed = true;
        return next;
      }
      return rule;
    }),
    );

    if (changed) writeRules(rules);
  } finally {
    ticking = false;
  }
}

export function ensurePriceAlertScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;
  setTimeout(() => void runPriceAlertsTick(), 8_000);
  setInterval(() => void runPriceAlertsTick(), POLL_MS);
}

export async function testTelegramBotDelivery(
  botToken: string,
  chatId: string,
): Promise<{ ok: boolean; error?: string }> {
  const result = await sendTelegramMessage(
    botToken,
    chatId,
    '✅ Trader Journal — тестовое сообщение. Оповещения по цене работают.',
  );
  return result.ok ? { ok: true } : { ok: false, error: result.error };
}

export function findTelegramBotById(botId: string): TelegramBotConfig | null {
  return loadBots().find((b) => b.id === botId) ?? null;
}

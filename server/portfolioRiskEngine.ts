import fs from 'node:fs';
import path from 'node:path';
import {
  parsePortfolioRiskConfig,
  portfolioRiskAlertBot,
  portfolioRiskCooldownUntilEqual,
  preparePortfolioRiskConfigBeforeSave,
  type PortfolioRiskConfig,
} from '../src/portfolioRisk/portfolioRiskTypes.ts';
import { evaluatePortfolioRisk, portfolioRiskViolationsForTelegram } from '../src/portfolioRisk/portfolioRiskEvaluate.ts';
import {
  portfolioRiskApplyCooldown,
  portfolioRiskIsOnCooldown,
  prunePortfolioRiskCooldowns,
} from '../src/portfolioRisk/portfolioRiskCooldown.ts';
import { formatPortfolioRiskTelegramAlert } from '../src/portfolioRisk/portfolioRiskAlertMessage.ts';
import { getProjectDataDir } from './appDataPaths.ts';
import { readTextFileWithBackup, writeFileAtomic } from './atomicFile.ts';
import { loadTelegramBotsFromDisk } from './telegramBotsDisk.ts';
import { sendTelegramMessage } from './telegramBot.ts';
import { readFreshPortfolioRiskTelemetry } from './portfolioRiskLive.ts';

const CONFIG_FILE = path.join(getProjectDataDir(), 'portfolio-risk.json');

const TICK_MS = 60_000;
let schedulerStarted = false;
let ticking = false;

function readJsonFile(filePath: string): string | null {
  return readTextFileWithBackup(filePath)?.raw ?? null;
}

function serializePortfolioRiskConfig(config: PortfolioRiskConfig): string {
  return `${JSON.stringify(preparePortfolioRiskConfigBeforeSave(config), null, 2)}\n`;
}

function writeConfig(config: PortfolioRiskConfig): void {
  fs.mkdirSync(getProjectDataDir(), { recursive: true });
  const next = serializePortfolioRiskConfig(config);
  try {
    if (fs.existsSync(CONFIG_FILE) && fs.readFileSync(CONFIG_FILE, 'utf8') === next) return;
  } catch {
    /* rewrite */
  }
  writeFileAtomic(CONFIG_FILE, next);
}

export function loadPortfolioRiskConfigFromDisk(): PortfolioRiskConfig {
  const raw = readJsonFile(CONFIG_FILE);
  if (!raw) return parsePortfolioRiskConfig('{}');
  return parsePortfolioRiskConfig(raw);
}

export async function runPortfolioRiskTick(): Promise<void> {
  if (ticking) return;
  ticking = true;
  try {
    const loaded = loadPortfolioRiskConfigFromDisk();
    let config = prunePortfolioRiskCooldowns(loaded);
    let needsWrite = !portfolioRiskCooldownUntilEqual(config.cooldownUntil, loaded.cooldownUntil);
    const telemetry = readFreshPortfolioRiskTelemetry();
    if (!telemetry || !config.enabled) {
      if (needsWrite) writeConfig(config);
      return;
    }

    const evaluation = evaluatePortfolioRisk(telemetry, config);
    const sendable = portfolioRiskViolationsForTelegram(evaluation);
    if (sendable.length === 0) {
      if (needsWrite) writeConfig(config);
      return;
    }

    const bot = portfolioRiskAlertBot(config, loadTelegramBotsFromDisk());
    if (!bot) {
      if (needsWrite) writeConfig(config);
      return;
    }

    const now = new Date();
    for (const violation of sendable) {
      if (portfolioRiskIsOnCooldown(config, violation, now)) continue;
      const text = formatPortfolioRiskTelegramAlert(violation);
      const result = await sendTelegramMessage(bot.botToken, bot.chatId, text);
      if (!result.ok) continue;
      config = portfolioRiskApplyCooldown(config, violation, now);
      needsWrite = true;
    }
    if (needsWrite) writeConfig(config);
  } finally {
    ticking = false;
  }
}

export function ensurePortfolioRiskScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;
  setTimeout(() => void runPortfolioRiskTick(), 12_000);
  setInterval(() => void runPortfolioRiskTick(), TICK_MS);
}
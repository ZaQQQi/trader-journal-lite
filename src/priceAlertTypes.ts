export type PriceAlertAssetClass = 'crypto' | 'stock' | 'commodity';

/** above/below — одностороннее пересечение; reach — приход к уровню (любое пересечение). */
export type PriceAlertCondition = 'above' | 'below' | 'reach';

export type TelegramBotConfig = {
  id: string;
  name: string;
  botToken: string;
  chatId: string;
  createdAt: string;
  /** Set when at-rest decrypt failed — keep the row, require user to re-enter the token. */
  tokenNeedsReentry?: boolean;
};

export type PriceAlertRule = {
  id: string;
  enabled: boolean;
  botId: string;
  assetClass: PriceAlertAssetClass;
  /** CoinGecko id or Yahoo symbol */
  quoteId: string;
  displaySymbol: string;
  condition: PriceAlertCondition;
  targetPrices: number[];
  /** Уровни, по которым уже отправляли оповещение */
  triggeredPrices: number[];
  cooldownMinutes: number;
  oneShot: boolean;
  lastPrice?: number | null;
  lastTriggeredAt?: string | null;
  createdAt: string;
  note?: string;
};

const TOKEN_RE = /^\d+:[A-Za-z0-9_-]{20,}$/;
const CHAT_ID_RE = /^-?\d{1,20}$/;
const MAX_TARGET_PRICES = 24;

export function normalizeTelegramBotToken(raw: string): string | null {
  const token = raw.trim();
  if (!TOKEN_RE.test(token)) return null;
  return token;
}

export function normalizeTelegramChatId(raw: string): string | null {
  const id = raw.trim();
  if (!CHAT_ID_RE.test(id)) return null;
  return id;
}

export function normalizeBotName(raw: string): string | null {
  const name = raw.trim();
  if (name.length < 1 || name.length > 48) return null;
  return name;
}

/** Парсит «88000, 77k» / построчно — список уровней USD. */
export function parseTargetPricesInput(raw: string): number[] | null {
  const parts = raw
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;
  const out: number[] = [];
  for (const part of parts) {
    const normalized = part.replace(/\s/g, '').replace(',', '.');
    const n = Number(normalized);
    if (!Number.isFinite(n) || n <= 0) return null;
    out.push(n);
  }
  const unique = [...new Set(out.map((n) => roundPriceLevel(n)))];
  unique.sort((a, b) => b - a);
  if (unique.length > MAX_TARGET_PRICES) return null;
  return unique;
}

function roundPriceLevel(n: number): number {
  return Math.round(n * 1e8) / 1e8;
}

export function formatTargetPricesList(prices: number[]): string {
  return [...prices]
    .sort((a, b) => b - a)
    .map((p) => p.toLocaleString('en-US', { maximumFractionDigits: 8 }))
    .join(', ');
}

export function parseTelegramBots(raw: string): TelegramBotConfig[] {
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
      const tokenNeedsReentry = row.tokenNeedsReentry === true;
      if (!id || !name || !chatId) continue;
      if (!botToken && !tokenNeedsReentry) continue;
      out.push({
        id,
        name,
        botToken,
        chatId,
        createdAt,
        ...(tokenNeedsReentry ? { tokenNeedsReentry: true } : {}),
      });
    }
    return out;
  } catch {
    return [];
  }
}

function normalizeTargetPricesFromRow(row: Record<string, unknown>): number[] | null {
  if (Array.isArray(row.targetPrices)) {
    const nums = row.targetPrices
      .map((v) => (typeof v === 'number' ? v : Number(String(v).replace(',', '.'))))
      .filter((n) => Number.isFinite(n) && n > 0)
      .map(roundPriceLevel);
    if (nums.length > 0) return [...new Set(nums)].sort((a, b) => b - a);
  }
  const legacy = typeof row.targetPrice === 'number' ? row.targetPrice : NaN;
  if (Number.isFinite(legacy) && legacy > 0) return [roundPriceLevel(legacy)];
  return null;
}

export function parsePriceAlertRules(raw: string): PriceAlertRule[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: PriceAlertRule[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const row = item as Record<string, unknown>;
      const id = typeof row.id === 'string' ? row.id : '';
      const botId = typeof row.botId === 'string' ? row.botId : '';
      const assetClass = row.assetClass;
      const quoteId = typeof row.quoteId === 'string' ? row.quoteId.trim() : '';
      const displaySymbol = typeof row.displaySymbol === 'string' ? row.displaySymbol.trim() : '';
      let condition: PriceAlertCondition = 'reach';
      if (row.condition === 'above' || row.condition === 'below' || row.condition === 'reach') {
        condition = row.condition;
      }
      const targetPrices = normalizeTargetPricesFromRow(row);
      if (
        !id ||
        !botId ||
        (assetClass !== 'crypto' && assetClass !== 'stock' && assetClass !== 'commodity') ||
        !quoteId ||
        !displaySymbol ||
        !targetPrices
      ) {
        continue;
      }
      const triggeredRaw = Array.isArray(row.triggeredPrices) ? row.triggeredPrices : [];
      const triggeredPrices = triggeredRaw
        .map((v) => (typeof v === 'number' ? v : Number(v)))
        .filter((n) => Number.isFinite(n))
        .map(roundPriceLevel)
        .filter((n) => targetPrices.includes(n));

      out.push({
        id,
        enabled: row.enabled !== false,
        botId,
        assetClass,
        quoteId,
        displaySymbol,
        condition,
        targetPrices,
        triggeredPrices,
        cooldownMinutes:
          typeof row.cooldownMinutes === 'number' && row.cooldownMinutes >= 0
            ? Math.min(row.cooldownMinutes, 24 * 60)
            : 60,
        oneShot: row.oneShot === true,
        lastPrice:
          typeof row.lastPrice === 'number' && Number.isFinite(row.lastPrice)
            ? row.lastPrice
            : row.lastPrice === null
              ? null
              : undefined,
        lastTriggeredAt:
          typeof row.lastTriggeredAt === 'string' || row.lastTriggeredAt === null
            ? (row.lastTriggeredAt as string | null)
            : undefined,
        createdAt: typeof row.createdAt === 'string' ? row.createdAt : new Date().toISOString(),
        note: typeof row.note === 'string' ? row.note.trim() : undefined,
      });
    }
    return out;
  } catch {
    return [];
  }
}

export function prepareTelegramBotsBeforeSave(bots: TelegramBotConfig[]): TelegramBotConfig[] {
  return bots.map((b) => ({
    id: b.id,
    name: b.name.trim(),
    botToken: b.botToken.trim(),
    chatId: b.chatId.trim(),
    createdAt: b.createdAt,
    ...(b.tokenNeedsReentry ? { tokenNeedsReentry: true as const } : {}),
  }));
}

export function preparePriceAlertRulesBeforeSave(rules: PriceAlertRule[]): PriceAlertRule[] {
  return rules.map((r) => ({
    ...r,
    quoteId: r.quoteId.trim(),
    displaySymbol: r.displaySymbol.trim().toUpperCase(),
    targetPrices: [...r.targetPrices].map(roundPriceLevel).sort((a, b) => b - a),
    triggeredPrices: r.triggeredPrices.map(roundPriceLevel),
  }));
}

function levelCrossed(
  condition: PriceAlertCondition,
  prev: number,
  now: number,
  level: number,
): boolean {
  if (condition === 'reach') {
    return (prev < level && now >= level) || (prev > level && now <= level);
  }
  if (condition === 'above') return prev < level && now >= level;
  return prev > level && now <= level;
}

function cooldownBlocks(
  lastTriggeredAt: string | null | undefined,
  cooldownMinutes: number,
  nowMs: number,
): boolean {
  if (!lastTriggeredAt) return false;
  const last = Date.parse(lastTriggeredAt);
  return Number.isFinite(last) && nowMs - last < cooldownMinutes * 60_000;
}

/** Уровни, пересечённые на этом тике (ещё не в triggeredPrices). */
export function evaluatePriceAlertCrosses(
  rule: Pick<
    PriceAlertRule,
    | 'condition'
    | 'targetPrices'
    | 'triggeredPrices'
    | 'lastPrice'
    | 'cooldownMinutes'
    | 'lastTriggeredAt'
  >,
  priceUsd: number,
  nowMs = Date.now(),
): number[] {
  if (!Number.isFinite(priceUsd) || priceUsd <= 0) return [];
  const prev = rule.lastPrice;
  if (prev == null || !Number.isFinite(prev)) return [];
  if (cooldownBlocks(rule.lastTriggeredAt, rule.cooldownMinutes, nowMs)) return [];

  const fired: number[] = [];
  for (const level of rule.targetPrices) {
    if (rule.triggeredPrices.includes(level)) continue;
    if (levelCrossed(rule.condition, prev, priceUsd, level)) fired.push(level);
  }
  return fired;
}

/** Цена в момент алерта должна быть рядом с уровнем (защита от битых котировок CG). */
export function isPlausibleTriggerSnapshot(
  priceUsd: number,
  level: number,
  condition: PriceAlertCondition,
): boolean {
  if (!Number.isFinite(priceUsd) || !Number.isFinite(level) || level <= 0 || priceUsd <= 0) {
    return false;
  }
  const rel = Math.abs(priceUsd - level) / level;
  if (condition === 'above') return priceUsd >= level * 0.995;
  if (condition === 'below') return priceUsd <= level * 1.005;
  return rel <= 0.15;
}

export function quoteSnapshotTrustedForCrosses(
  priceUsd: number,
  firedLevels: number[],
  condition: PriceAlertCondition,
): boolean {
  if (firedLevels.length === 0) return true;
  return firedLevels.some((level) => isPlausibleTriggerSnapshot(priceUsd, level, condition));
}

/** @deprecated use evaluatePriceAlertCrosses */
export function shouldTriggerPriceAlert(
  rule: Pick<
    PriceAlertRule,
    'condition' | 'targetPrices' | 'triggeredPrices' | 'lastPrice' | 'cooldownMinutes' | 'lastTriggeredAt'
  >,
  priceUsd: number,
  nowMs = Date.now(),
): boolean {
  return evaluatePriceAlertCrosses(rule, priceUsd, nowMs).length > 0;
}

export function nextPriceAlertStateAfterTick(
  rule: PriceAlertRule,
  priceUsd: number,
  firedLevels: number[],
  now = new Date(),
): PriceAlertRule {
  const triggeredPrices = [...new Set([...rule.triggeredPrices, ...firedLevels])];
  const allLevelsDone = rule.targetPrices.every((p) => triggeredPrices.includes(p));
  return {
    ...rule,
    lastPrice: priceUsd,
    triggeredPrices,
    lastTriggeredAt: firedLevels.length > 0 ? now.toISOString() : rule.lastTriggeredAt,
    enabled: rule.oneShot && allLevelsDone ? false : rule.enabled,
  };
}

export function countRulesForBot(rules: PriceAlertRule[], botId: string): number {
  return rules.filter((r) => r.botId === botId).length;
}

export function conditionLabelKey(condition: PriceAlertCondition): string {
  if (condition === 'reach') return 'priceAlerts.reach';
  if (condition === 'above') return 'priceAlerts.above';
  return 'priceAlerts.below';
}

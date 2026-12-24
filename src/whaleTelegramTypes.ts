import {
  dateKeyInTimezone,
  minutesSinceMidnightInTimezone,
  normalizeSendTime,
  normalizeTimezone,
  parseSendTimeMinutes,
} from './journalDigestTypes.ts';
import type { WhaleFeedEvent } from './whaleFeedTypes.ts';

function pruneTelegramTrackedAddresses(tracked: string[], watchAddresses: string[]): string[] {
  const watch = new Set(watchAddresses);
  return [...new Set(tracked.map((a) => a.trim().toLowerCase()).filter((a) => watch.has(a)))];
}

/** instant — каждое движение ≥ порога; large_and_daily — крупные сразу + сводка 1× в день */
export type WhaleTelegramScenario = 'instant' | 'large_and_daily';

export type WhaleTelegramInstantKinds = {
  open: boolean;
  close: boolean;
  increase: boolean;
  decrease: boolean;
};

export type WhaleTelegramConfig = {
  enabled: boolean;
  botId: string;
  scenario: WhaleTelegramScenario;
  watchAddresses: string[];
  walletNames: Record<string, string>;
  /** Подмножество watchAddresses — только они идут в Telegram */
  telegramTrackedAddresses: string[];
  includeSeedAddresses: boolean;
  instantMinNotionalUsd: number;
  largeInstantMinNotionalUsd: number;
  instantKinds: WhaleTelegramInstantKinds;
  cooldownMinutes: number;
  sendTime: string;
  timezone: string;
  summaryMinNotionalUsd: number;
  /** Уже отправленные в TG (fingerprint) */
  sentEventIds: string[];
  /** Для сводки за сутки */
  pendingSummaryEvents: WhaleFeedEvent[];
  lastSummaryDateKey: string | null;
  /** После первого тика не слать лавину «open» при старте */
  feedWarmedUp: boolean;
  cooldownUntil: Record<string, string>;
  updatedAt?: string;
};

export const DEFAULT_WHALE_TELEGRAM: WhaleTelegramConfig = {
  enabled: false,
  botId: '',
  scenario: 'instant',
  watchAddresses: [],
  walletNames: {},
  telegramTrackedAddresses: [],
  includeSeedAddresses: false,
  instantMinNotionalUsd: 50_000,
  largeInstantMinNotionalUsd: 100_000,
  instantKinds: { open: true, close: true, increase: true, decrease: true },
  cooldownMinutes: 10,
  sendTime: '09:00',
  timezone: 'Europe/Moscow',
  summaryMinNotionalUsd: 50_000,
  sentEventIds: [],
  pendingSummaryEvents: [],
  lastSummaryDateKey: null,
  feedWarmedUp: false,
  cooldownUntil: {},
};

const MAX_SENT_IDS = 400;
const MAX_SUMMARY_BUFFER = 120;

export function normalizeWhaleUsd(n: number, fallback: number): number {
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(50_000_000, Math.round(n));
}

export function normalizeCooldownMinutes(n: number): number {
  if (!Number.isFinite(n)) return 10;
  return Math.min(240, Math.max(0, Math.round(n)));
}

export function isInstantScenarioEnabled(config: WhaleTelegramConfig): boolean {
  return config.enabled && (config.scenario === 'instant' || config.scenario === 'large_and_daily');
}

export function isDailySummaryEnabled(config: WhaleTelegramConfig): boolean {
  return config.enabled && config.scenario === 'large_and_daily';
}

export function effectiveInstantMinUsd(config: WhaleTelegramConfig): number {
  return config.scenario === 'large_and_daily'
    ? config.largeInstantMinNotionalUsd
    : config.instantMinNotionalUsd;
}

export function activeTelegramFeedAddresses(config: WhaleTelegramConfig): string[] {
  const watch = new Set(config.watchAddresses);
  return pruneTelegramTrackedAddresses(config.telegramTrackedAddresses ?? [], [...watch]);
}

export function feedMinUsdForPoll(config: WhaleTelegramConfig): number {
  const parts: number[] = [];
  if (isInstantScenarioEnabled(config)) parts.push(effectiveInstantMinUsd(config));
  if (isDailySummaryEnabled(config)) parts.push(config.summaryMinNotionalUsd);
  if (parts.length === 0) return 50_000;
  return Math.min(...parts);
}

export function whaleEventFingerprint(event: WhaleFeedEvent): string {
  const d = Math.round(event.notionalUsd * 100) / 100;
  const delta = Math.round(event.sizeDelta * 1e6) / 1e6;
  return `${event.address}|${event.coin}|${event.kind}|${delta}|${d}|${event.at}`;
}

export function cooldownKey(event: WhaleFeedEvent): string {
  return `${event.address}|${event.coin}|${event.kind}`;
}

export function prepareWhaleTelegramBeforeSave(
  config: WhaleTelegramConfig,
): WhaleTelegramConfig {
  const watchAddresses = [
    ...new Set(
      config.watchAddresses.map((a) => a.trim().toLowerCase()).filter((a) => /^0x[a-f0-9]{40}$/.test(a)),
    ),
  ].slice(0, 32);
  const walletNames: Record<string, string> = {};
  for (const [k, v] of Object.entries(config.walletNames ?? {})) {
    const addr = k.trim().toLowerCase();
    const name = typeof v === 'string' ? v.trim().slice(0, 48) : '';
    if (addr && name) walletNames[addr] = name;
  }
  const telegramTrackedAddresses = pruneTelegramTrackedAddresses(
    config.telegramTrackedAddresses ?? [],
    watchAddresses,
  );
  return {
    ...config,
    botId: config.botId.trim(),
    scenario: config.scenario === 'large_and_daily' ? 'large_and_daily' : 'instant',
    watchAddresses,
    walletNames,
    telegramTrackedAddresses,
    includeSeedAddresses: Boolean(config.includeSeedAddresses),
    instantMinNotionalUsd: normalizeWhaleUsd(
      config.instantMinNotionalUsd,
      DEFAULT_WHALE_TELEGRAM.instantMinNotionalUsd,
    ),
    largeInstantMinNotionalUsd: normalizeWhaleUsd(
      config.largeInstantMinNotionalUsd,
      DEFAULT_WHALE_TELEGRAM.largeInstantMinNotionalUsd,
    ),
    summaryMinNotionalUsd: normalizeWhaleUsd(
      config.summaryMinNotionalUsd,
      DEFAULT_WHALE_TELEGRAM.summaryMinNotionalUsd,
    ),
    cooldownMinutes: normalizeCooldownMinutes(config.cooldownMinutes),
    sendTime: normalizeSendTime(config.sendTime) ?? DEFAULT_WHALE_TELEGRAM.sendTime,
    timezone: normalizeTimezone(config.timezone) ?? DEFAULT_WHALE_TELEGRAM.timezone,
    instantKinds: {
      open: config.instantKinds?.open !== false,
      close: config.instantKinds?.close !== false,
      increase: config.instantKinds?.increase !== false,
      decrease: config.instantKinds?.decrease !== false,
    },
    sentEventIds: Array.isArray(config.sentEventIds)
      ? config.sentEventIds.slice(-MAX_SENT_IDS)
      : [],
    pendingSummaryEvents: Array.isArray(config.pendingSummaryEvents)
      ? config.pendingSummaryEvents.slice(-MAX_SUMMARY_BUFFER)
      : [],
    cooldownUntil:
      config.cooldownUntil && typeof config.cooldownUntil === 'object' ? config.cooldownUntil : {},
    updatedAt: new Date().toISOString(),
  };
}

export function parseWhaleTelegramConfig(raw: string): WhaleTelegramConfig {
  try {
    const parsed = JSON.parse(raw) as Partial<WhaleTelegramConfig>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ...DEFAULT_WHALE_TELEGRAM };
    }
    return prepareWhaleTelegramBeforeSave({
      ...DEFAULT_WHALE_TELEGRAM,
      ...parsed,
      enabled: Boolean(parsed.enabled),
      feedWarmedUp: Boolean(parsed.feedWarmedUp),
      instantKinds: { ...DEFAULT_WHALE_TELEGRAM.instantKinds, ...parsed.instantKinds },
    });
  } catch {
    return { ...DEFAULT_WHALE_TELEGRAM };
  }
}

export function shouldSendWhaleDailySummaryNow(
  config: WhaleTelegramConfig,
  now: Date = new Date(),
): boolean {
  if (!isDailySummaryEnabled(config) || !config.botId) return false;
  const todayKey = dateKeyInTimezone(now, config.timezone);
  if (config.lastSummaryDateKey === todayKey) return false;
  const nowMin = minutesSinceMidnightInTimezone(now, config.timezone);
  return nowMin >= parseSendTimeMinutes(config.sendTime);
}

export function whaleTelegramUsesBot(config: WhaleTelegramConfig, botId: string): boolean {
  return config.enabled && config.botId === botId;
}

export function trimSentIds(ids: string[]): string[] {
  return ids.slice(-MAX_SENT_IDS);
}

export function appendSummaryEvents(
  existing: WhaleFeedEvent[],
  incoming: WhaleFeedEvent[],
): WhaleFeedEvent[] {
  const seen = new Set(existing.map(whaleEventFingerprint));
  const out = [...existing];
  for (const e of incoming) {
    const fp = whaleEventFingerprint(e);
    if (seen.has(fp)) continue;
    seen.add(fp);
    out.push(e);
  }
  return out.slice(-MAX_SUMMARY_BUFFER);
}

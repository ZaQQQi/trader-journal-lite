import {
  type AppPreferences,
  type AppTheme,
  type AppLayoutId,
  type JournalGroupBy,
  type JournalTableColumnId,
  type TradeChecklistTemplateItem,
  DEFAULT_PREFERENCES,
  DEFAULT_JOURNAL_CHARTS,
  DEFAULT_CHECKLIST_TEMPLATE,
  DEFAULT_JOURNAL_TABLE_COLUMNS,
  APP_LAYOUT_IDS,
  JOURNAL_TABLE_COLUMN_IDS,
  AUTO_LOCK_OPTIONS,
  CALENDAR_ALERT_MINUTES,
  type JournalChartSettings,
} from '@/preferencesStorageTypes';
import { parseGoalsLimits } from '@/goalsLimits';
import { DEFAULT_GOALS_TELEGRAM, type GoalsTelegramConfig } from '@/goalsLimitsTypes';
import {
  defaultGoldDashboardLayout,
  normalizeGoldDashboardLayout,
  normalizeGoldDashboardWatchlist,
} from '@/goldDashboard/goldDashboardLayout';

function parseGoalsTelegram(raw: unknown): GoalsTelegramConfig {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_GOALS_TELEGRAM };
  const o = raw as Record<string, unknown>;
  let daySummaryTime = DEFAULT_GOALS_TELEGRAM.daySummaryTime;
  if (typeof o.daySummaryTime === 'string') {
    const m = o.daySummaryTime.trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
    if (m) daySummaryTime = `${m[1].padStart(2, '0')}:${m[2]}`;
  }
  return {
    notifyLimits: o.notifyLimits === true,
    notifyDaySummary: o.notifyDaySummary === true,
    daySummaryTime,
    botId: typeof o.botId === 'string' ? o.botId.trim() : '',
  };
}

function normalizeStringList(raw: unknown, max = 80): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const v = item.trim();
    if (!v || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase());
    out.push(v);
    if (out.length >= max) break;
  }
  return out;
}

function normalizeChecklistTemplate(raw: unknown): TradeChecklistTemplateItem[] {
  if (!Array.isArray(raw)) {
    return DEFAULT_CHECKLIST_TEMPLATE.map((item) => ({ ...item }));
  }
  const out: TradeChecklistTemplateItem[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const id = typeof (item as { id?: unknown }).id === 'string' ? (item as { id: string }).id.trim() : '';
    const label =
      typeof (item as { label?: unknown }).label === 'string'
        ? (item as { label: string }).label.trim()
        : '';
    if (!id || !label || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, label });
    if (out.length >= 40) break;
  }
  return out.length > 0 ? out : DEFAULT_CHECKLIST_TEMPLATE.map((item) => ({ ...item }));
}

/**
 * Нормализация темы приложения.
 */
export function normalizeLayout(raw: unknown): AppLayoutId {
  if (typeof raw === 'string' && (APP_LAYOUT_IDS as readonly string[]).includes(raw)) {
    return raw as AppLayoutId;
  }
  return 'classic';
}

export function normalizeJournalGroupBy(raw: unknown): JournalGroupBy {
  if (raw === 'wallet' || raw === 'venue' || raw === 'asset' || raw === 'none') return raw;
  return 'none';
}

export function normalizeJournalTableColumns(raw: unknown): JournalTableColumnId[] {
  if (!Array.isArray(raw)) return [...DEFAULT_JOURNAL_TABLE_COLUMNS];
  const allowed = new Set<string>(JOURNAL_TABLE_COLUMN_IDS);
  const out: JournalTableColumnId[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string' || !allowed.has(item) || seen.has(item)) continue;
    seen.add(item);
    out.push(item as JournalTableColumnId);
  }
  return out.length > 0 ? out : [...DEFAULT_JOURNAL_TABLE_COLUMNS];
}

export function normalizeTheme(theme: unknown): AppTheme {
  if (theme === 'win98') return 'win98';
  if (theme === 'glass') return 'glass';
  if (theme === 'bybit') return 'bybit';
  if (theme === 'okx') return 'okx';
  if (theme === 'ember') return 'ember';
  if (theme === 'gold-dark') return 'gold-dark';
  if (theme === 'metal' || theme === 'light') return 'metal';
  return 'slate';
}

/**
 * Нормализация списка Telegram-каналов.
 */
export function normalizeTelegramTickerChannels(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    let channel = item.trim();
    if (!channel) continue;
    const urlMatch = channel.match(/(?:https?:\/\/)?t\.me\/(?:s\/)?(@?[a-zA-Z0-9_]+)/i);
    if (urlMatch) channel = urlMatch[1].replace(/^@/, '');
    else if (channel.startsWith('@')) channel = channel.slice(1);
    channel = channel.toLowerCase();
    if (!/^[a-z][a-z0-9_]{3,31}$/.test(channel) || seen.has(channel)) continue;
    seen.add(channel);
    out.push(channel);
  }
  return out;
}

/**
 * Парсинг и нормализация настроек приложения.
 */
export function parsePreferences(raw: string): AppPreferences {
  try {
    const parsed = JSON.parse(raw) as Partial<AppPreferences>;
    const journalRaw = parsed.journalCharts as Partial<JournalChartSettings> | undefined;

    return {
      theme: normalizeTheme(parsed.theme),
      locale: parsed.locale === 'en' ? parsed.locale : 'ru',
      autoLockMinutes:
        typeof parsed.autoLockMinutes === 'number' &&
        (AUTO_LOCK_OPTIONS as readonly number[]).includes(parsed.autoLockMinutes)
          ? parsed.autoLockMinutes
          : DEFAULT_PREFERENCES.autoLockMinutes,
      journalCharts: {
        left:
          typeof journalRaw?.left === 'string' && journalRaw.left.trim()
            ? journalRaw.left.trim()
            : DEFAULT_JOURNAL_CHARTS.left,
        right:
          typeof journalRaw?.right === 'string' && journalRaw.right.trim()
            ? journalRaw.right.trim()
            : DEFAULT_JOURNAL_CHARTS.right,
        activeSlot: journalRaw?.activeSlot === 'right' ? 'right' : 'left',
        interval:
          typeof journalRaw?.interval === 'string' && journalRaw.interval.trim()
            ? journalRaw.interval.trim()
            : DEFAULT_JOURNAL_CHARTS.interval,
        leftInterval:
          typeof journalRaw?.leftInterval === 'string' && journalRaw.leftInterval.trim()
            ? journalRaw.leftInterval.trim()
            : undefined,
        rightInterval:
          typeof journalRaw?.rightInterval === 'string' && journalRaw.rightInterval.trim()
            ? journalRaw.rightInterval.trim()
            : undefined,
      },
      telegramTickerEnabled:
        typeof parsed.telegramTickerEnabled === 'boolean'
          ? parsed.telegramTickerEnabled
          : DEFAULT_PREFERENCES.telegramTickerEnabled,
      telegramTickerChannels: normalizeTelegramTickerChannels(parsed.telegramTickerChannels),
      priceTickerEnabled:
        typeof parsed.priceTickerEnabled === 'boolean'
          ? parsed.priceTickerEnabled
          : DEFAULT_PREFERENCES.priceTickerEnabled,
      uiSoundsEnabled:
        typeof parsed.uiSoundsEnabled === 'boolean'
          ? parsed.uiSoundsEnabled
          : DEFAULT_PREFERENCES.uiSoundsEnabled,
      calendarAlertsEnabled:
        typeof parsed.calendarAlertsEnabled === 'boolean'
          ? parsed.calendarAlertsEnabled
          : DEFAULT_PREFERENCES.calendarAlertsEnabled,
      calendarAlertMinutes:
        typeof parsed.calendarAlertMinutes === 'number' &&
        (CALENDAR_ALERT_MINUTES as readonly number[]).includes(parsed.calendarAlertMinutes)
          ? parsed.calendarAlertMinutes
          : DEFAULT_PREFERENCES.calendarAlertMinutes,
      rememberWindowSize:
        typeof parsed.rememberWindowSize === 'boolean'
          ? parsed.rememberWindowSize
          : DEFAULT_PREFERENCES.rememberWindowSize,
      tradeTagPresets: normalizeStringList(parsed.tradeTagPresets),
      tradeMistakePresets: normalizeStringList(parsed.tradeMistakePresets),
      tradeChecklistTemplate: normalizeChecklistTemplate(parsed.tradeChecklistTemplate),
      goalsLimits: parseGoalsLimits(parsed.goalsLimits),
      goalsTelegram: parseGoalsTelegram(parsed.goalsTelegram),
      layout: normalizeLayout(parsed.layout),
      journalGroupBy: normalizeJournalGroupBy(parsed.journalGroupBy),
      journalTableColumns: normalizeJournalTableColumns(parsed.journalTableColumns),
      assistantExportEnabled: parsed.assistantExportEnabled === true,
      assistantExportLastAt:
        typeof parsed.assistantExportLastAt === 'string' && parsed.assistantExportLastAt.trim()
          ? parsed.assistantExportLastAt.trim()
          : null,
      goldDashboardLayout: normalizeGoldDashboardLayout(parsed.goldDashboardLayout),
      goldDashboardWatchlist: normalizeGoldDashboardWatchlist(parsed.goldDashboardWatchlist),
      prefsWrittenAt:
        typeof parsed.prefsWrittenAt === 'number' &&
        Number.isFinite(parsed.prefsWrittenAt) &&
        parsed.prefsWrittenAt > 0
          ? parsed.prefsWrittenAt
          : undefined,
    };
  } catch {
    return {
      ...DEFAULT_PREFERENCES,
      journalCharts: { ...DEFAULT_JOURNAL_CHARTS },
      tradeChecklistTemplate: DEFAULT_CHECKLIST_TEMPLATE.map((item) => ({ ...item })),
      goalsLimits: { ...DEFAULT_PREFERENCES.goalsLimits },
      goalsTelegram: { ...DEFAULT_PREFERENCES.goalsTelegram },
      goldDashboardLayout: defaultGoldDashboardLayout(),
      goldDashboardWatchlist: null,
      journalTableColumns: [...DEFAULT_JOURNAL_TABLE_COLUMNS],
    };
  }
}

/**
 * Подготовка настроек перед сохранением.
 */
export function preparePreferencesBeforeSave(prefs: AppPreferences): AppPreferences {
  return prefs;
}

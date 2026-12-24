import type { GoalsLimitsConfig, GoalsTelegramConfig } from '@/goalsLimitsTypes';
import { DEFAULT_GOALS_LIMITS, DEFAULT_GOALS_TELEGRAM } from '@/goalsLimitsTypes';
import {
  defaultGoldDashboardLayout,
  type GoldDashboardLayoutPrefs,
} from '@/goldDashboard/goldDashboardLayout';

export type AppTheme =
  | 'slate'
  | 'metal'
  | 'win98'
  | 'glass'
  | 'bybit'
  | 'okx'
  | 'ember'
  | 'gold-dark';
export type AppLocale = 'ru' | 'en';
export type AppLayoutId =
  | 'classic'
  | 'pult'
  | 'risk'
  | 'feed'
  | 'terminal'
  | 'gold-dashboard';
export type JournalGroupBy = 'none' | 'wallet' | 'venue' | 'asset';

export const APP_LAYOUT_IDS = [
  'classic',
  'pult',
  'risk',
  'feed',
  'terminal',
  'gold-dashboard',
] as const;

export const JOURNAL_TABLE_COLUMN_IDS = [
  'deal',
  'time',
  'side',
  'instrument',
  'size',
  'entry',
  'exit',
  'stop',
  'take',
  'pnl',
  'pnlPct',
  'rr',
  'venue',
] as const;

export type JournalTableColumnId = (typeof JOURNAL_TABLE_COLUMN_IDS)[number];

export const DEFAULT_JOURNAL_TABLE_COLUMNS: JournalTableColumnId[] = [
  'deal',
  'side',
  'instrument',
  'size',
  'entry',
  'exit',
  'stop',
  'take',
  'pnl',
  'pnlPct',
  'rr',
  'time',
];
export type JournalChartSlot = 'left' | 'right';

export type { GoalsLimitsConfig, GoalsTelegramConfig };

export type JournalChartSettings = {
  left: string;
  right: string;
  activeSlot: JournalChartSlot;
  /** Общий TF (legacy) — fallback для left/right */
  interval: string;
  leftInterval?: string;
  rightInterval?: string;
};

export type TradeChecklistTemplateItem = {
  id: string;
  label: string;
};

export type AppPreferences = {
  theme: AppTheme;
  locale: AppLocale;
  autoLockMinutes: number;
  journalCharts: JournalChartSettings;
  /** Бегущая строка с постами публичных Telegram-каналов. */
  telegramTickerEnabled: boolean;
  telegramTickerChannels: string[];
  /** Бегущая строка котировок (цены). */
  priceTickerEnabled: boolean;
  /** Звук щелчка при нажатии кнопок. */
  uiSoundsEnabled: boolean;
  /** Звук и уведомление перед high-событиями календаря. */
  calendarAlertsEnabled: boolean;
  /** За сколько минут предупреждать о high-событии. */
  calendarAlertMinutes: number;
  /** Запоминать размер и позицию окна приложения между запусками. */
  rememberWindowSize: boolean;
  /** Suggested trade tags (chips + settings). */
  tradeTagPresets: string[];
  /** Suggested trade mistake labels. */
  tradeMistakePresets: string[];
  /** Pre-entry checklist template (labels); trade stores {id, done}. */
  tradeChecklistTemplate: TradeChecklistTemplateItem[];
  /** Optional profit goals and risk limits (Settings → Goals). */
  goalsLimits: GoalsLimitsConfig;
  /** Telegram notifications for goals/limits (uses existing bots; never writes telegram-bots.json). */
  goalsTelegram: GoalsTelegramConfig;
  /** App-wide visual layout preset. Unregistered section views fall back to classic. */
  layout: AppLayoutId;
  /** Terminal journal: grouping for GroupedTable. */
  journalGroupBy: JournalGroupBy;
  /** Terminal journal: visible columns (column picker). */
  journalTableColumns: JournalTableColumnId[];
  /**
   * Auto-write read-only trades-open.json / trades-closed.json for the assistant
   * under %LOCALAPPDATA%\TraderJournal\export\ (off by default).
   */
  assistantExportEnabled: boolean;
  /** ISO timestamp of last successful assistant export write (client-side). */
  assistantExportLastAt: string | null;
  /** Gold Dashboard block order / visibility / size. */
  goldDashboardLayout: GoldDashboardLayoutPrefs;
  /**
   * Custom watchlist tickers for Gold Dashboard.
   * `null` = auto from journal trades (open first, then closed by frequency).
   */
  goldDashboardWatchlist: string[] | null;
  /**
   * Epoch ms of last durable preferences.json write.
   * Used so quit-flush does not rewind a newer on-disk mosaic with stale React state.
   */
  prefsWrittenAt?: number;
};

export const CALENDAR_ALERT_MINUTES = [5, 10, 15, 30] as const;

export const AUTO_LOCK_OPTIONS = [0, 5, 15, 30, 60, 120] as const;

export const DEFAULT_JOURNAL_CHARTS: JournalChartSettings = {
  left: 'BYBIT:BTCUSDT.P',
  right: 'BYBIT:ETHUSDT.P',
  activeSlot: 'left',
  interval: '60',
};

export const DEFAULT_CHECKLIST_TEMPLATE: TradeChecklistTemplateItem[] = [
  { id: 'plan', label: 'Есть торговый план' },
  { id: 'risk', label: 'Риск на сделку задан' },
  { id: 'levels', label: 'Стоп и тейк отмечены' },
];

export const DEFAULT_PREFERENCES: AppPreferences = {
  theme: 'slate',
  locale: 'ru',
  autoLockMinutes: 0,
  journalCharts: { ...DEFAULT_JOURNAL_CHARTS },
  telegramTickerEnabled: true,
  telegramTickerChannels: [],
  priceTickerEnabled: true,
  uiSoundsEnabled: true,
  calendarAlertsEnabled: true,
  calendarAlertMinutes: 15,
  rememberWindowSize: true,
  tradeTagPresets: [],
  tradeMistakePresets: [],
  tradeChecklistTemplate: DEFAULT_CHECKLIST_TEMPLATE.map((item) => ({ ...item })),
  goalsLimits: { ...DEFAULT_GOALS_LIMITS },
  goalsTelegram: { ...DEFAULT_GOALS_TELEGRAM },
  layout: 'classic',
  journalGroupBy: 'none',
  journalTableColumns: [...DEFAULT_JOURNAL_TABLE_COLUMNS],
  assistantExportEnabled: false,
  assistantExportLastAt: null,
  goldDashboardLayout: defaultGoldDashboardLayout(),
  goldDashboardWatchlist: null,
};

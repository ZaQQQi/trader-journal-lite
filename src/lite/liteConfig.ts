import type { AppView } from '@/appView';
import type { GoldDashBlockId } from '@/goldDashboard/goldDashboardLayout';
import type { MultiChartCount } from '@/multiChartsStorage';

export const LITE_MAX_TRADES = 10;
export const LITE_MAX_SPOT_PURCHASES = 10;
export const LITE_MAX_PRICE_ALERT_RULES = 2;
export const LITE_MAX_NOTEPAD_ENTRIES = 3;

export const LITE_FREE_MULTI_CHART_COUNTS: readonly MultiChartCount[] = [1, 2];

export const LITE_FREE_DASHBOARD_BLOCKS: readonly GoldDashBlockId[] = [
  'pnlByDays',
  'tradesRing',
  'recent',
  'chart',
];

/** Nav views that open ProFeatureGate instead of real Pro code. */
export const LITE_PRO_VIEWS: readonly AppView[] = [
  'walletOrders',
  'exchangeImport',
  'myWallet',
  'hyperWallet',
  'monitorDash',
  'whiteBird',
  'walletActivity',
  'whaleMonitor',
  'cashflow',
  'landingMarkets',
  'liquidateFun',
  'observation',
  'paperBots',
];

export function isLiteProView(view: AppView): boolean {
  return (LITE_PRO_VIEWS as readonly string[]).includes(view);
}

export function isLiteFreeDashboardBlock(id: GoldDashBlockId): boolean {
  return (LITE_FREE_DASHBOARD_BLOCKS as readonly string[]).includes(id);
}

export function isLiteFreeMultiChartCount(count: MultiChartCount): boolean {
  return (LITE_FREE_MULTI_CHART_COUNTS as readonly number[]).includes(count);
}

export const LITE_DEMO_DISMISSED_KEY = 'trader-journal-lite:demo-dismissed:v1';
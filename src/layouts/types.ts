import type { AppLayoutId } from '@/preferencesStorageTypes';
import type { AppView } from '@/AppSidebar';

export type { AppLayoutId };

/** Sections that can register a layout component (mirrors AppView). */
export type LayoutSectionId = AppView;

export const LAYOUT_SECTION_IDS: readonly LayoutSectionId[] = [
  'dashboard',
  'journal',
  'portfolio',
  'notepad',
  'calculators',
  'markets',
  'analysis',
  'analytics',
  'multiCharts',
  'landingMarkets',
  'hyperWallet',
  'walletOrders',
  'spotTrading',
  'myWallet',
  'monitorDash',
  'exchangeImport',
  'cashflow',
  'walletActivity',
  'whaleMonitor',
  'whiteBird',
  'calendar',
  'priceAlerts',
  'liquidateFun',
  'observation',
  'paperBots',
] as const;

export type RiskLevel = 'critical' | 'high' | 'medium' | 'low' | 'unknown';

export const LAYOUT_META: Record<
  AppLayoutId,
  { nameKey: string; descKey: string }
> = {
  classic: { nameKey: 'layouts.classicName', descKey: 'layouts.classicDesc' },
  pult: { nameKey: 'layouts.pultName', descKey: 'layouts.pultDesc' },
  risk: { nameKey: 'layouts.riskName', descKey: 'layouts.riskDesc' },
  feed: { nameKey: 'layouts.feedName', descKey: 'layouts.feedDesc' },
  terminal: { nameKey: 'layouts.terminalName', descKey: 'layouts.terminalDesc' },
  'gold-dashboard': {
    nameKey: 'layouts.goldDashboardName',
    descKey: 'layouts.goldDashboardDesc',
  },
};

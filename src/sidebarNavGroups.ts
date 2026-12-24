import type { AppView } from '@/appView';

export type SidebarNavGroupId =
  | 'trading'
  | 'analysisCharts'
  | 'capital'
  | 'wallets'
  | 'botsMonitoring'
  | 'tools';

export const SIDEBAR_GROUPS_STORAGE_KEY = 'traderJournal.sidebar.groups.v1';

export type SidebarGroupLabelKey =
  | 'nav.groups.trading'
  | 'nav.groups.analysisCharts'
  | 'nav.groups.capital'
  | 'nav.groups.wallets'
  | 'nav.groups.botsMonitoring'
  | 'nav.groups.tools';

export type SidebarNavGroup = {
  id: SidebarNavGroupId;
  labelKey: SidebarGroupLabelKey;
  itemIds: AppView[];
};

/** Menu views in each collapsible group (TradingView is rendered separately in group 2). */
export const SIDEBAR_NAV_GROUPS: SidebarNavGroup[] = [
  {
    id: 'trading',
    labelKey: 'nav.groups.trading',
    itemIds: [
      'journal',
      'walletOrders',
      'spotTrading',
      'exchangeImport',
      'calendar',
      'priceAlerts',
    ],
  },
  {
    id: 'analysisCharts',
    labelKey: 'nav.groups.analysisCharts',
    itemIds: ['markets', 'analysis', 'analytics', 'multiCharts', 'liquidateFun'],
  },
  {
    id: 'capital',
    labelKey: 'nav.groups.capital',
    itemIds: ['portfolio', 'cashflow', 'walletActivity'],
  },
  {
    id: 'wallets',
    labelKey: 'nav.groups.wallets',
    itemIds: ['myWallet', 'hyperWallet', 'monitorDash', 'whiteBird'],
  },
  {
    id: 'botsMonitoring',
    labelKey: 'nav.groups.botsMonitoring',
    itemIds: ['paperBots', 'observation', 'whaleMonitor'],
  },
  {
    id: 'tools',
    labelKey: 'nav.groups.tools',
    itemIds: ['calculators', 'notepad', 'landingMarkets'],
  },
];

export const ALL_GROUP_IDS: SidebarNavGroupId[] = SIDEBAR_NAV_GROUPS.map((g) => g.id);

export function viewToSidebarGroup(view: AppView): SidebarNavGroupId | null {
  if (view === 'dashboard') return null;
  for (const group of SIDEBAR_NAV_GROUPS) {
    if (group.itemIds.includes(view)) return group.id;
  }
  return null;
}

export type SidebarGroupsExpanded = Record<SidebarNavGroupId, boolean>;

export function defaultSidebarGroupsExpanded(activeView: AppView): SidebarGroupsExpanded {
  const activeGroup = viewToSidebarGroup(activeView);
  const base = Object.fromEntries(ALL_GROUP_IDS.map((id) => [id, false])) as SidebarGroupsExpanded;
  base.trading = true;
  if (activeGroup && activeGroup !== 'trading') {
    base[activeGroup] = true;
  }
  return base;
}

export function parseSidebarGroupsExpanded(raw: string | null): SidebarGroupsExpanded | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const next = { ...defaultSidebarGroupsExpanded('dashboard') };
    for (const id of ALL_GROUP_IDS) {
      const value = (parsed as Record<string, unknown>)[id];
      if (typeof value === 'boolean') next[id] = value;
    }
    return next;
  } catch {
    return null;
  }
}

export function loadSidebarGroupsExpanded(activeView: AppView): SidebarGroupsExpanded {
  if (typeof window === 'undefined') return defaultSidebarGroupsExpanded(activeView);
  const stored = parseSidebarGroupsExpanded(window.localStorage.getItem(SIDEBAR_GROUPS_STORAGE_KEY));
  if (stored) return withActiveGroupExpanded(stored, activeView);
  return defaultSidebarGroupsExpanded(activeView);
}

export function saveSidebarGroupsExpanded(state: SidebarGroupsExpanded): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(SIDEBAR_GROUPS_STORAGE_KEY, JSON.stringify(state));
}

export function withActiveGroupExpanded(
  state: SidebarGroupsExpanded,
  activeView: AppView,
): SidebarGroupsExpanded {
  const activeGroup = viewToSidebarGroup(activeView);
  if (!activeGroup || state[activeGroup]) return state;
  return { ...state, [activeGroup]: true };
}
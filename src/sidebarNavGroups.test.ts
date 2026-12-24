import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import type { AppView } from '@/appView';
import {
  defaultSidebarGroupsExpanded,
  loadSidebarGroupsExpanded,
  parseSidebarGroupsExpanded,
  saveSidebarGroupsExpanded,
  SIDEBAR_GROUPS_STORAGE_KEY,
  SIDEBAR_NAV_GROUPS,
  viewToSidebarGroup,
  withActiveGroupExpanded,
} from '@/sidebarNavGroups';

const ALL_MENU_VIEWS: AppView[] = [
  'dashboard',
  'journal',
  'walletOrders',
  'spotTrading',
  'exchangeImport',
  'calendar',
  'priceAlerts',
  'markets',
  'analysis',
  'analytics',
  'multiCharts',
  'liquidateFun',
  'portfolio',
  'cashflow',
  'walletActivity',
  'myWallet',
  'hyperWallet',
  'monitorDash',
  'whiteBird',
  'paperBots',
  'observation',
  'whaleMonitor',
  'calculators',
  'notepad',
  'landingMarkets',
];

describe('sidebarNavGroups', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('assigns every menu view except dashboard to exactly one group', () => {
    const grouped = new Set<AppView>();
    for (const group of SIDEBAR_NAV_GROUPS) {
      for (const id of group.itemIds) {
        expect(grouped.has(id)).toBe(false);
        grouped.add(id);
      }
    }
    const withoutDashboard = ALL_MENU_VIEWS.filter((v) => v !== 'dashboard');
    expect([...grouped].sort()).toEqual([...withoutDashboard].sort());
    expect(viewToSidebarGroup('dashboard')).toBeNull();
  });

  it('defaults to trading open and active section group open', () => {
    const state = defaultSidebarGroupsExpanded('portfolio');
    expect(state.trading).toBe(true);
    expect(state.capital).toBe(true);
    expect(state.analysisCharts).toBe(false);
  });

  it('does not duplicate trading when active view is already in trading', () => {
    const state = defaultSidebarGroupsExpanded('journal');
    expect(state.trading).toBe(true);
    expect(state.capital).toBe(false);
  });

  it('persists expanded state in localStorage', () => {
    saveSidebarGroupsExpanded({
      ...defaultSidebarGroupsExpanded('dashboard'),
      tools: false,
      botsMonitoring: true,
    });
    const raw = localStorage.getItem(SIDEBAR_GROUPS_STORAGE_KEY);
    expect(raw).toBeTruthy();
    const parsed = parseSidebarGroupsExpanded(raw);
    expect(parsed?.tools).toBe(false);
    expect(parsed?.botsMonitoring).toBe(true);
    expect(loadSidebarGroupsExpanded('dashboard').botsMonitoring).toBe(true);

    const collapsed = { ...defaultSidebarGroupsExpanded('dashboard'), capital: false };
    saveSidebarGroupsExpanded(collapsed);
    expect(loadSidebarGroupsExpanded('portfolio').capital).toBe(true);
  });

  it('withActiveGroupExpanded opens only the group for the active view', () => {
    const closed = Object.fromEntries(
      SIDEBAR_NAV_GROUPS.map((g) => [g.id, false]),
    ) as ReturnType<typeof defaultSidebarGroupsExpanded>;
    const next = withActiveGroupExpanded(closed, 'observation');
    expect(next.botsMonitoring).toBe(true);
    expect(next.trading).toBe(false);
  });
});
/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import AppSidebar from '@/AppSidebar';
import type { AppView } from '@/appView';
import {
  ALL_GROUP_IDS,
  defaultSidebarGroupsExpanded,
  SIDEBAR_GROUPS_STORAGE_KEY,
  SIDEBAR_NAV_GROUPS,
  saveSidebarGroupsExpanded,
  viewToSidebarGroup,
} from '@/sidebarNavGroups';

const state = vi.hoisted(() => ({
  view: 'dashboard' as AppView,
  onViewChange: vi.fn<(view: AppView) => void>(),
}));

vi.mock('@/PreferencesContext', () => ({
  usePreferences: () => ({
    preferences: { layout: 'default' },
    t: (key: string) => key,
  }),
}));

function renderSidebar(view: AppView = state.view) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  flushSync(() => {
    root.render(
      createElement(AppSidebar, {
        view,
        onViewChange: state.onViewChange,
        onOpenDataStorage: vi.fn(),
        onOpenSettings: vi.fn(),
        onLockProfile: vi.fn(),
      }),
    );
  });
  return { root, host };
}

describe('AppSidebar grouped nav', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    flushSync(() => root?.unmount());
    root = null;
    host?.remove();
    host = null;
    state.onViewChange.mockClear();
    localStorage.clear();
  });

  it('renders dashboard, all nav test ids, TradingView and group toggles', () => {
    ({ root, host } = renderSidebar('journal'));
    expect(document.querySelector('[data-testid="nav-dashboard"]')).toBeTruthy();
    expect(document.querySelector('[data-testid="nav-openTradingView"]')).toBeTruthy();
    expect(document.querySelector('[data-testid="nav-group-toggle-trading"]')).toBeTruthy();
    expect(document.querySelector('[data-testid="nav-journal"]')).toBeTruthy();
    expect(document.querySelector('[data-testid="nav-landingMarkets"]')).toBeTruthy();
  });

  it('toggles group collapse and saves to localStorage', () => {
    saveSidebarGroupsExpanded({ ...defaultSidebarGroupsExpanded('journal'), tools: true });
    ({ root, host } = renderSidebar('journal'));
    const toggle = document.querySelector(
      '[data-testid="nav-group-toggle-tools"]',
    ) as HTMLButtonElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    flushSync(() => toggle.click());
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    const stored = JSON.parse(localStorage.getItem(SIDEBAR_GROUPS_STORAGE_KEY) ?? '{}');
    expect(stored.tools).toBe(false);
  });

  it('auto-expands the active section group on mount when collapsed in storage', () => {
    const collapsed = defaultSidebarGroupsExpanded('dashboard');
    for (const key of Object.keys(collapsed) as (keyof typeof collapsed)[]) {
      collapsed[key] = false;
    }
    saveSidebarGroupsExpanded(collapsed);
    ({ root, host } = renderSidebar('portfolio'));
    const capitalToggle = document.querySelector(
      '[data-testid="nav-group-toggle-capital"]',
    ) as HTMLButtonElement;
    expect(capitalToggle.getAttribute('aria-expanded')).toBe('true');
  });

  it('lists MonitorDash in the wallets group', () => {
    saveSidebarGroupsExpanded({
      ...defaultSidebarGroupsExpanded('dashboard'),
      wallets: true,
    });
    ({ root, host } = renderSidebar('dashboard'));
    expect(document.querySelector('[data-testid="nav-monitorDash"]')).toBeTruthy();
    expect(viewToSidebarGroup('monitorDash')).toBe('wallets');
  });

  it('renders bordered group cards with section counts and active-group accent', () => {
    saveSidebarGroupsExpanded({ ...defaultSidebarGroupsExpanded('portfolio'), capital: true });
    ({ root, host } = renderSidebar('portfolio'));
    expect(ALL_GROUP_IDS).toHaveLength(6);
    for (const groupId of ALL_GROUP_IDS) {
      expect(document.querySelector(`[data-testid="nav-group-card-${groupId}"]`)).toBeTruthy();
      expect(document.querySelector(`[data-testid="nav-group-count-${groupId}"]`)).toBeTruthy();
    }
    const tradingGroup = SIDEBAR_NAV_GROUPS.find((g) => g.id === 'trading');
    expect(tradingGroup).toBeTruthy();
    const tradingCount = document.querySelector('[data-testid="nav-group-count-trading"]');
    expect(tradingCount?.textContent).toContain(String(tradingGroup!.itemIds.length));
    const analysisCount = document.querySelector('[data-testid="nav-group-count-analysisCharts"]');
    const analysisGroup = SIDEBAR_NAV_GROUPS.find((g) => g.id === 'analysisCharts');
    expect(analysisCount?.textContent).toContain(String(analysisGroup!.itemIds.length + 1));
    const capitalCard = document.querySelector('[data-testid="nav-group-card-capital"]');
    expect(capitalCard?.className).toContain('border-accent/45');
    const tradingCard = document.querySelector('[data-testid="nav-group-card-trading"]');
    expect(tradingCard?.className).toContain('border-ink-800');
    expect(tradingCard?.className).not.toContain('border-accent/45');
  });

  it('keeps nav items in DOM when group is collapsed (narrow sidebar)', () => {
    saveSidebarGroupsExpanded({
      ...defaultSidebarGroupsExpanded('dashboard'),
      tools: false,
    });
    ({ root, host } = renderSidebar('dashboard'));
    expect(document.querySelector('[data-testid="nav-notepad"]')).toBeTruthy();
  });
});
import {
  type ComponentType,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  Activity,
  Radar,
  Briefcase,
  BarChart3,
  ChevronDown,
  ChevronRight,
  Code2,
  Database,
  Landmark,
  LayoutDashboard,
  LayoutList,
  LayoutGrid,
  Lock,
  ScrollText,
  Settings,
  Wallet,
  WalletCards,
  CircleDollarSign,
  LineChart,
  Bird,
  Calculator,
  CalendarDays,
  Bell,
  Globe,
  ArrowDownUp,
  History,
  CloudDownload,
  Eye,
  Bot,
} from 'lucide-react';
import { usePreferences } from '@/PreferencesContext';
import { getOpenTradingViewSymbol, tradingViewChartUrl } from '@/tradingViewSymbol';
import type { AppView } from '@/appView';
export type { AppView } from '@/appView';
import { isLiteProView } from '@/lite/liteConfig';
import {
  loadSidebarGroupsExpanded,
  saveSidebarGroupsExpanded,
  SIDEBAR_NAV_GROUPS,
  type SidebarGroupsExpanded,
  type SidebarNavGroup,
  type SidebarNavGroupId,
  viewToSidebarGroup,
  withActiveGroupExpanded,
} from '@/sidebarNavGroups';

type NavIcon = ComponentType<{ size?: number; className?: string }>;

type NavItem = {
  id: AppView;
  labelKey:
    | 'nav.dashboard'
    | 'nav.journal'
    | 'nav.notepad'
    | 'nav.calculators'
    | 'nav.portfolio'
    | 'nav.markets'
    | 'nav.analysis'
    | 'nav.analytics'
    | 'nav.multiCharts'
    | 'nav.landingMarkets'
    | 'nav.walletOrders'
    | 'nav.hyperWallet'
    | 'nav.spotTrading'
    | 'nav.myWallet'
    | 'nav.monitorDash'
    | 'nav.exchangeImport'
    | 'nav.cashflow'
    | 'nav.walletActivity'
    | 'nav.whaleMonitor'
    | 'nav.whiteBird'
    | 'nav.calendar'
    | 'nav.priceAlerts'
    | 'nav.liquidateFun'
    | 'nav.observation'
    | 'nav.paperBots';
  icon: NavIcon;
  badge?: string | number;
};

const NAV_ITEM_BY_ID: Record<AppView, NavItem> = {
  dashboard: { id: 'dashboard', labelKey: 'nav.dashboard', icon: LayoutDashboard },
  journal: { id: 'journal', labelKey: 'nav.journal', icon: LayoutList },
  walletOrders: { id: 'walletOrders', labelKey: 'nav.walletOrders', icon: ScrollText },
  spotTrading: { id: 'spotTrading', labelKey: 'nav.spotTrading', icon: CircleDollarSign },
  exchangeImport: { id: 'exchangeImport', labelKey: 'nav.exchangeImport', icon: CloudDownload },
  calendar: { id: 'calendar', labelKey: 'nav.calendar', icon: CalendarDays },
  priceAlerts: { id: 'priceAlerts', labelKey: 'nav.priceAlerts', icon: Bell },
  markets: { id: 'markets', labelKey: 'nav.markets', icon: BarChart3 },
  analysis: { id: 'analysis', labelKey: 'nav.analysis', icon: Activity },
  analytics: { id: 'analytics', labelKey: 'nav.analytics', icon: LineChart },
  multiCharts: { id: 'multiCharts', labelKey: 'nav.multiCharts', icon: LayoutGrid },
  liquidateFun: { id: 'liquidateFun', labelKey: 'nav.liquidateFun', icon: Globe },
  portfolio: { id: 'portfolio', labelKey: 'nav.portfolio', icon: Briefcase },
  cashflow: { id: 'cashflow', labelKey: 'nav.cashflow', icon: ArrowDownUp },
  walletActivity: { id: 'walletActivity', labelKey: 'nav.walletActivity', icon: History },
  myWallet: { id: 'myWallet', labelKey: 'nav.myWallet', icon: WalletCards },
  hyperWallet: { id: 'hyperWallet', labelKey: 'nav.hyperWallet', icon: Wallet },
  monitorDash: { id: 'monitorDash', labelKey: 'nav.monitorDash', icon: Radar },
  whiteBird: { id: 'whiteBird', labelKey: 'nav.whiteBird', icon: Bird },
  paperBots: { id: 'paperBots', labelKey: 'nav.paperBots', icon: Bot },
  observation: { id: 'observation', labelKey: 'nav.observation', icon: Eye },
  whaleMonitor: { id: 'whaleMonitor', labelKey: 'nav.whaleMonitor', icon: Activity },
  calculators: { id: 'calculators', labelKey: 'nav.calculators', icon: Calculator },
  notepad: { id: 'notepad', labelKey: 'nav.notepad', icon: Code2 },
  landingMarkets: { id: 'landingMarkets', labelKey: 'nav.landingMarkets', icon: Landmark },
};

const GROUP_FOCUS_RING =
  'outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-offset-0';

function sidebarGroupSectionCount(group: SidebarNavGroup): number {
  return group.itemIds.length + (group.id === 'analysisCharts' ? 1 : 0);
}

type Props = {
  view: AppView;
  onViewChange: (view: AppView) => void;
  onOpenDataStorage: () => void;
  onOpenSettings: () => void;
  profileName?: string;
  onLockProfile?: () => void;
  /** Optional count badges keyed by nav view id. */
  navBadges?: Partial<Record<AppView, string | number>>;
};

export default function AppSidebar({
  view,
  onViewChange,
  onOpenDataStorage,
  onOpenSettings,
  profileName,
  onLockProfile,
  navBadges,
}: Props) {
  const { t, preferences } = usePreferences();
  const goldDash = preferences.layout === 'gold-dashboard';

  const [groupsExpanded, setGroupsExpanded] = useState<SidebarGroupsExpanded>(() =>
    loadSidebarGroupsExpanded(view),
  );

  useEffect(() => {
    setGroupsExpanded((prev) => {
      const next = withActiveGroupExpanded(prev, view);
      if (next === prev) return prev;
      saveSidebarGroupsExpanded(next);
      return next;
    });
  }, [view]);

  const toggleGroup = useCallback((groupId: SidebarNavGroupId) => {
    setGroupsExpanded((prev) => {
      const next = { ...prev, [groupId]: !prev[groupId] };
      saveSidebarGroupsExpanded(next);
      return next;
    });
  }, []);

  const navItemMap = useMemo(() => {
    const map = { ...NAV_ITEM_BY_ID };
    for (const id of Object.keys(map) as AppView[]) {
      if (isLiteProView(id)) {
        map[id] = { ...map[id], badge: 'PRO' };
      }
    }
    if (navBadges) {
      for (const [id, badge] of Object.entries(navBadges) as [AppView, string | number][]) {
        map[id] = { ...map[id], badge };
      }
    }
    return map;
  }, [navBadges]);

  function renderNavBadge(badge: string | number | undefined) {
    if (badge === undefined || badge === '' || badge === 0) return null;
    return (
      <span
        data-testid="nav-item-badge"
        className="ml-auto hidden min-w-[1.25rem] rounded-full bg-accent/20 px-1.5 py-0.5 text-center text-[10px] font-semibold tabular-nums text-accent sm:inline"
      >
        {badge}
      </span>
    );
  }

  function renderNavItem(item: NavItem, nested = false) {
    const Icon = item.icon;
    const active = view === item.id;
    const label = t(item.labelKey);
    const nestedPad = nested ? 'sm:pl-0' : '';
    if (goldDash) {
      const sizeClass = nested
        ? 'rounded-md px-2 py-1.5 text-xs'
        : 'rounded-full px-2.5 py-2.5 text-sm';
      return (
        <li key={item.id}>
          <button
            type="button"
            data-testid={`nav-${item.id}`}
            onClick={() => onViewChange(item.id)}
            title={label}
            className={`gold-dash-nav-item ${GROUP_FOCUS_RING} flex w-full items-center gap-2 text-left transition ${sizeClass} ${nestedPad} ${
              active
                ? nested
                  ? 'gold-dash-nav-item--active border-l-2 border-accent bg-accent/15 font-semibold text-ink-100'
                  : 'gold-dash-nav-item--active font-medium text-ink-100'
                : nested
                  ? 'border-l-2 border-transparent text-ink-400 hover:bg-ink-850 hover:text-ink-200'
                  : 'text-ink-400 hover:bg-ink-850 hover:text-ink-200'
            } justify-center sm:justify-start`}
          >
            <Icon size={nested ? 15 : 16} className="shrink-0" />
            {isLiteProView(item.id) ? (
              <Lock size={12} className="hidden shrink-0 text-accent sm:inline" aria-hidden />
            ) : null}
            <span className="hidden min-w-0 flex-1 truncate sm:inline">{label}</span>
            {renderNavBadge(item.badge)}
            {!nested ? (
              <ChevronRight size={14} className="hidden shrink-0 opacity-50 sm:inline" />
            ) : null}
          </button>
        </li>
      );
    }
    const sizeClass = nested
      ? 'rounded-md px-2 py-1.5 text-[12.5px] sm:text-xs'
      : 'rounded-md py-2.5 text-sm';
    const paddingX = nested ? '' : 'justify-center px-0 sm:justify-start sm:px-2.5';
    return (
      <li key={item.id}>
        <button
          type="button"
          data-testid={`nav-${item.id}`}
          onClick={() => onViewChange(item.id)}
          title={label}
          className={`${GROUP_FOCUS_RING} flex w-full items-center gap-2 border-l-2 text-left transition ${sizeClass} ${paddingX} ${nestedPad} ${
            active
              ? 'border-accent bg-accent/15 font-semibold text-ink-100'
              : 'border-transparent text-ink-400 hover:bg-ink-850 hover:text-ink-200'
          } ${nested ? 'justify-center sm:justify-start' : ''}`}
        >
          <Icon size={nested ? 15 : 16} className="shrink-0" />
          {isLiteProView(item.id) ? (
            <Lock size={12} className="hidden shrink-0 text-accent sm:inline" aria-hidden />
          ) : null}
          <span className="hidden min-w-0 flex-1 truncate sm:inline">{label}</span>
          {renderNavBadge(item.badge)}
        </button>
      </li>
    );
  }

  function renderTradingViewItem(nested = false) {
    const label = t('nav.openTradingView');
    const nestedPad = nested ? 'sm:pl-0' : '';
    const nestedSize = nested ? 'rounded-md px-2 py-1.5 text-[12.5px] sm:text-xs' : '';
    return (
      <li>
        <button
          type="button"
          data-testid="nav-openTradingView"
          onClick={() =>
            window.open(
              tradingViewChartUrl(getOpenTradingViewSymbol()),
              '_blank',
              'noopener,noreferrer',
            )
          }
          title={label}
          className={
            goldDash
              ? `gold-dash-nav-item ${GROUP_FOCUS_RING} flex w-full items-center gap-2 text-left transition justify-center sm:justify-start ${nestedPad} ${
                  nested
                    ? `border-l-2 border-transparent text-ink-400 hover:bg-ink-850 hover:text-ink-200 ${nestedSize}`
                    : 'rounded-full px-2.5 py-2.5 text-sm text-ink-400 hover:bg-ink-850 hover:text-ink-200'
                }`
              : `${GROUP_FOCUS_RING} flex w-full items-center gap-2 border-l-2 border-transparent text-left text-ink-400 transition hover:bg-ink-850 hover:text-ink-200 justify-center sm:justify-start ${
                  nested
                    ? `rounded-md px-2 py-1.5 text-[12.5px] sm:text-xs ${nestedPad}`
                    : 'rounded-md py-2.5 text-sm px-0 sm:px-2.5'
                }`
          }
        >
          <LineChart size={nested ? 15 : 16} className="shrink-0" />
          <span className="hidden min-w-0 flex-1 truncate sm:inline">{label}</span>
          {goldDash && !nested ? (
            <ChevronRight size={14} className="hidden shrink-0 opacity-50 sm:inline" />
          ) : null}
        </button>
      </li>
    );
  }

  function groupItemsVisible(expanded: boolean) {
    return expanded ? 'block' : 'block sm:hidden';
  }

  function renderGroupCardShell(
    group: SidebarNavGroup,
    expanded: boolean,
    activeInGroup: boolean,
    groupLabel: string,
    sectionCount: number,
    children: ReactNode,
  ) {
    const cardBorder = activeInGroup ? 'border-accent/45' : 'border-ink-800';
    const headerText = activeInGroup
      ? 'text-accent-strong'
      : goldDash
        ? 'text-ink-200 hover:text-ink-100'
        : 'text-ink-100 hover:text-ink-200';
    const headerBg = activeInGroup ? 'bg-accent/10' : '';
    const headerDivider = expanded ? 'border-b border-ink-800' : '';

    return (
      <div
        data-testid={`nav-group-card-${group.id}`}
        className={`overflow-hidden rounded-[10px] border bg-ink-900/60 ${cardBorder}`}
      >
        <button
          type="button"
          data-testid={`nav-group-toggle-${group.id}`}
          aria-expanded={expanded}
          onClick={() => toggleGroup(group.id)}
          title={groupLabel}
          className={`${GROUP_FOCUS_RING} hidden w-full items-center gap-2 px-2.5 py-2 text-left text-xs font-bold uppercase tracking-wide transition sm:flex ${headerText} ${headerBg} ${headerDivider}`}
        >
          <span className="min-w-0 flex-1 truncate">{groupLabel}</span>
          <span
            data-testid={`nav-group-count-${group.id}`}
            className="flex shrink-0 items-center gap-0.5 tabular-nums text-[11px] font-semibold normal-case tracking-normal text-ink-400"
          >
            {sectionCount}
            <ChevronDown
              size={14}
              className={`shrink-0 transition-transform ${expanded ? '' : '-rotate-180'}`}
              aria-hidden
            />
          </span>
        </button>
        {children}
      </div>
    );
  }

  function renderNavGroup(group: (typeof SIDEBAR_NAV_GROUPS)[number]) {
    const expanded = groupsExpanded[group.id];
    const groupLabel = t(group.labelKey);
    const activeInGroup = viewToSidebarGroup(view) === group.id;
    const sectionCount = sidebarGroupSectionCount(group);
    const itemsList = (
      <ul className={`space-y-0.5 p-1.5 ${groupItemsVisible(expanded)}`}>
        {group.itemIds.map((itemId) => renderNavItem(navItemMap[itemId], true))}
        {group.id === 'analysisCharts' ? renderTradingViewItem(true) : null}
      </ul>
    );

    return (
      <li key={group.id} className="list-none" data-testid={`nav-group-${group.id}`}>
        {renderGroupCardShell(
          group,
          expanded,
          activeInGroup,
          groupLabel,
          sectionCount,
          itemsList,
        )}
      </li>
    );
  }

  return (
    <aside
      data-testid="app-sidebar"
      className={`flex h-full min-h-0 w-14 shrink-0 flex-col overflow-hidden border-r border-ink-800 bg-ink-900 sm:w-44 ${
        goldDash ? 'gold-dash-sidebar sm:w-52' : ''
      }`}
    >
      {goldDash && profileName ? (
        <div className="hidden shrink-0 border-b border-white/5 px-3 py-3 sm:block">
          <p className="truncate text-sm font-semibold text-ink-100">{profileName}</p>
          <p className="text-[11px] text-ink-500">{t('nav.profileProtected')}</p>
        </div>
      ) : null}
      <nav className="min-h-0 flex-1 overflow-y-auto p-1 sm:p-1.5">
        <p className="mb-1 hidden px-2 pb-0.5 text-[10px] font-medium uppercase tracking-wider text-ink-600 sm:block">
          {t('nav.sections')}
        </p>
        <ul className="flex flex-col gap-2">
          <li className="list-none">{renderNavItem(navItemMap.dashboard)}</li>
          {SIDEBAR_NAV_GROUPS.map(renderNavGroup)}
        </ul>
      </nav>

      <div className="shrink-0 border-t border-ink-800 p-1.5 sm:p-2">
        <p className="mb-1.5 hidden px-2 text-[10px] font-medium uppercase tracking-wider text-ink-600 sm:block">
          {t('nav.system')}
        </p>
        {!goldDash && profileName && (
          <div className="mb-1.5 hidden px-2 sm:block">
            <p className="truncate text-[11px] font-medium text-ink-300">{profileName}</p>
            <p className="text-[10px] text-ink-600">{t('nav.profileProtected')}</p>
          </div>
        )}
        <button
          type="button"
          data-testid="nav-settings"
          onClick={onOpenSettings}
          title={t('nav.settings')}
          className={
            goldDash
              ? 'gold-dash-nav-item fluent-focus flex w-full items-center gap-2 rounded-full px-2.5 py-2.5 text-left text-sm text-ink-400 transition hover:bg-ink-850 hover:text-ink-200 justify-center sm:justify-start'
              : 'fluent-focus flex w-full items-center gap-2 rounded-md border-l-2 border-transparent py-2.5 text-left text-sm text-ink-400 transition hover:bg-ink-850 hover:text-ink-200 justify-center px-0 sm:justify-start sm:px-2.5'
          }
        >
          <Settings size={16} className="shrink-0" />
          <span className="hidden min-w-0 flex-1 truncate sm:inline">{t('nav.settings')}</span>
          {goldDash ? <ChevronRight size={14} className="hidden shrink-0 opacity-50 sm:inline" /> : null}
        </button>
        <button
          type="button"
          onClick={onOpenDataStorage}
          title={t('nav.data')}
          className={
            goldDash
              ? 'gold-dash-nav-item fluent-focus flex w-full items-center gap-2 rounded-full px-2.5 py-2.5 text-left text-sm text-ink-400 transition hover:bg-ink-850 hover:text-ink-200 justify-center sm:justify-start'
              : 'fluent-focus flex w-full items-center gap-2 rounded-md border-l-2 border-transparent py-2.5 text-left text-sm text-ink-400 transition hover:bg-ink-850 hover:text-ink-200 justify-center px-0 sm:justify-start sm:px-2.5'
          }
        >
          <Database size={16} className="shrink-0" />
          <span className="hidden min-w-0 flex-1 truncate sm:inline">{t('nav.data')}</span>
          {goldDash ? <ChevronRight size={14} className="hidden shrink-0 opacity-50 sm:inline" /> : null}
        </button>
        {onLockProfile && (
          <button
            type="button"
            data-testid="nav-lock"
            onClick={onLockProfile}
            title={t('nav.lock')}
            className={
              goldDash
                ? 'gold-dash-nav-item fluent-focus flex w-full items-center gap-2 rounded-full px-2.5 py-2.5 text-left text-sm text-ink-400 transition hover:bg-ink-850 hover:text-ink-200 justify-center sm:justify-start'
                : 'fluent-focus flex w-full items-center gap-2 rounded-md border-l-2 border-transparent py-2.5 text-left text-sm text-ink-400 transition hover:bg-ink-850 hover:text-ink-200 justify-center px-0 sm:justify-start sm:px-2.5'
            }
          >
            <Lock size={16} className="shrink-0" />
            <span className="hidden min-w-0 flex-1 truncate sm:inline">{t('nav.lock')}</span>
            {goldDash ? <ChevronRight size={14} className="hidden shrink-0 opacity-50 sm:inline" /> : null}
          </button>
        )}
      </div>
    </aside>
  );
}
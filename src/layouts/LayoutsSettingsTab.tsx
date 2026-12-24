import { Check, RotateCcw } from 'lucide-react';
import { APP_LAYOUT_IDS, type AppLayoutId } from '@/preferencesStorageTypes';
import { usePreferences } from '@/PreferencesContext';
import { LAYOUT_META, LAYOUT_SECTION_IDS, type LayoutSectionId } from '@/layouts/types';
import { sectionsSupportingLayout } from '@/layouts/registry';
import type { MessageKey } from '@/i18n';
import { navigateAppView } from '@/appNavigation';

const SECTION_NAV_KEY: Record<LayoutSectionId, MessageKey> = {
  dashboard: 'nav.dashboard',
  journal: 'nav.journal',
  notepad: 'nav.notepad',
  calculators: 'nav.calculators',
  portfolio: 'nav.portfolio',
  markets: 'nav.markets',
  analysis: 'nav.analysis',
  analytics: 'nav.analytics',
  multiCharts: 'nav.multiCharts',
  landingMarkets: 'nav.landingMarkets',
  walletOrders: 'nav.walletOrders',
  hyperWallet: 'nav.hyperWallet',
  spotTrading: 'nav.spotTrading',
  myWallet: 'nav.myWallet',
  monitorDash: 'nav.monitorDash',
  exchangeImport: 'nav.exchangeImport',
  cashflow: 'nav.cashflow',
  walletActivity: 'nav.walletActivity',
  whaleMonitor: 'nav.whaleMonitor',
  whiteBird: 'nav.whiteBird',
  calendar: 'nav.calendar',
  priceAlerts: 'nav.priceAlerts',
  liquidateFun: 'nav.liquidateFun',
  observation: 'nav.observation',
  paperBots: 'nav.paperBots',
};

function Preview({ id }: { id: AppLayoutId }) {
  if (id === 'pult') {
    return (
      <div className="grid h-16 grid-cols-3 gap-0.5 rounded bg-ink-950 p-1">
        <div className="rounded-sm bg-success/30" />
        <div className="rounded-sm bg-success/20" />
        <div className="rounded-sm bg-danger/30" />
        <div className="col-span-3 grid grid-cols-3 gap-0.5">
          <div className="rounded-sm bg-ink-800" />
          <div className="rounded-sm bg-ink-800" />
          <div className="rounded-sm bg-ink-800" />
        </div>
      </div>
    );
  }
  if (id === 'risk') {
    return (
      <div className="flex h-16 gap-0.5 rounded bg-ink-950 p-1">
        <div className="flex flex-1 flex-col justify-center gap-0.5">
          <div className="h-1.5 rounded-sm bg-danger/50" />
          <div className="h-1.5 rounded-sm bg-warning/50" />
          <div className="h-1.5 rounded-sm bg-success/40" />
        </div>
        <div className="w-6 rounded-sm bg-ink-800" />
      </div>
    );
  }
  if (id === 'feed') {
    return (
      <div className="flex h-16 gap-0.5 rounded bg-ink-950 p-1">
        <div className="w-5 rounded-sm bg-ink-800" />
        <div className="flex flex-1 flex-col gap-0.5">
          <div className="h-4 rounded-sm bg-ink-700" />
          <div className="h-4 rounded-sm bg-ink-700" />
        </div>
      </div>
    );
  }
  if (id === 'terminal') {
    return (
      <div className="flex h-16 flex-col gap-0.5 rounded bg-ink-950 p-1">
        <div className="h-3 rounded-sm bg-ink-700" />
        <div className="h-2 rounded-sm bg-ink-800" />
        <div className="h-2 rounded-sm bg-ink-800" />
        <div className="h-2 rounded-sm bg-ink-800" />
      </div>
    );
  }
  if (id === 'gold-dashboard') {
    return (
      <div className="grid h-16 grid-cols-3 gap-0.5 rounded bg-ink-950 p-1">
        <div className="col-span-2 row-span-2 rounded-sm bg-accent/30" />
        <div className="rounded-sm bg-ink-700" />
        <div className="rounded-sm bg-ink-700" />
        <div className="rounded-sm bg-ink-800" />
        <div className="rounded-sm bg-ink-800" />
        <div className="rounded-sm bg-ink-800" />
      </div>
    );
  }
  return (
    <div className="flex h-16 flex-col gap-0.5 rounded bg-ink-950 p-1">
      <div className="h-3 rounded-sm bg-ink-700" />
      <div className="flex-1 rounded-sm bg-ink-800" />
    </div>
  );
}

export default function LayoutsSettingsTab() {
  const { t, preferences, updatePreferences } = usePreferences();
  const selected = preferences.layout;

  function select(id: AppLayoutId) {
    updatePreferences({ layout: id });
    // Mosaic is available under every layout; Gold layout still opens dashboard as home.
    if (id === 'gold-dashboard') navigateAppView('dashboard');
  }

  return (
    <div className="space-y-4" data-testid="settings-layouts-panel">
      <p className="text-sm text-ink-400">{t('layouts.tabHint')}</p>
      <div className="grid grid-cols-1 gap-2 min-[720px]:grid-cols-2 min-[900px]:grid-cols-3">
        {APP_LAYOUT_IDS.map((id) => {
          const active = selected === id;
          const sections = sectionsSupportingLayout(id);
          return (
            <button
              key={id}
              type="button"
              data-testid={`layout-card-${id}`}
              aria-pressed={active}
              onClick={() => select(id)}
              className={`fluent-focus rounded-xl border p-3 text-left transition ${
                active
                  ? 'border-accent/50 bg-accent/10'
                  : 'border-ink-800 bg-ink-900 hover:border-ink-700 hover:bg-ink-850'
              }`}
            >
              <div className="mb-2 flex items-start justify-between gap-2">
                <Preview id={id} />
                {active ? <Check size={14} className="shrink-0 text-accent" /> : null}
              </div>
              <p className="text-sm font-medium text-ink-100">
                {t(LAYOUT_META[id].nameKey as MessageKey)}
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-ink-500">
                {t(LAYOUT_META[id].descKey as MessageKey)}
              </p>
              <p className="mt-2 text-[10px] text-ink-600">
                {t('layouts.supportedSections')}:{' '}
                {id === 'classic' || id === 'gold-dashboard'
                  ? t('layouts.allSections')
                  : sections
                      .map((s) => t(SECTION_NAV_KEY[s]))
                      .join(', ')}
              </p>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        data-testid="layout-reset-classic"
        onClick={() => select('classic')}
        className="inline-flex items-center gap-1.5 rounded-lg border border-ink-700 px-3 py-2 text-xs text-ink-300 hover:bg-ink-850"
      >
        <RotateCcw size={13} />
        {t('layouts.resetClassic')}
      </button>
      <p className="text-[11px] text-ink-600">
        {t('layouts.fallbackNote')} ({LAYOUT_SECTION_IDS.length})
      </p>
    </div>
  );
}

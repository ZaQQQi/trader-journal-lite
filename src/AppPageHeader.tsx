import { useState } from 'react';
import { Bell, ChevronLeft, Download, Plus, Search, Settings, Trash2 } from 'lucide-react';
import CmcPortfolioCsvButton from '@/CmcPortfolioCsvButton';
import CsvImportButton from '@/CsvImportButton';
import SpotCsvImportButton from '@/SpotCsvImportButton';
import JournalExportModal from '@/JournalExportModal';
import { useAppData } from '@/AppDataContext';
import { usePreferences } from '@/PreferencesContext';
import type { AppView } from '@/AppSidebar';
import type { MessageKey } from '@/i18n';

const VIEW_TITLE_KEYS: Record<AppView, MessageKey> = {
  dashboard: 'views.dashboard',
  portfolio: 'views.portfolio',
  journal: 'views.journal',
  calendar: 'views.calendar',
  notepad: 'views.notepad',
  calculators: 'views.calculators',
  markets: 'views.markets',
  analysis: 'views.analysis',
  analytics: 'views.analytics',
  hyperWallet: 'views.hyperWallet',
  walletOrders: 'views.walletOrders',
  spotTrading: 'views.spotTrading',
  myWallet: 'views.myWallet',
  monitorDash: 'views.monitorDash',
  exchangeImport: 'views.exchangeImport',
  cashflow: 'views.cashflow',
  walletActivity: 'views.walletActivity',
  whaleMonitor: 'views.whaleMonitor',
  whiteBird: 'views.whiteBird',
  multiCharts: 'views.multiCharts',
  landingMarkets: 'views.landingMarkets',
  priceAlerts: 'views.priceAlerts',
  liquidateFun: 'views.liquidateFun',
  observation: 'views.observation',
  paperBots: 'views.paperBots',
};

const VIEW_SUBTITLE_KEYS: Record<AppView, MessageKey> = {
  dashboard: 'views.dashboardSub',
  portfolio: 'views.portfolioSub',
  journal: 'views.journalSub',
  calendar: 'views.calendarSub',
  notepad: 'views.notepadSub',
  calculators: 'views.calculatorsSub',
  markets: 'views.marketsSub',
  analysis: 'views.analysisSub',
  analytics: 'views.analyticsSub',
  hyperWallet: 'views.hyperWalletSub',
  walletOrders: 'views.walletOrdersSub',
  spotTrading: 'views.spotTradingSub',
  myWallet: 'views.myWalletSub',
  monitorDash: 'views.monitorDashSub',
  exchangeImport: 'views.exchangeImportSub',
  cashflow: 'views.cashflowSub',
  walletActivity: 'views.walletActivitySub',
  whaleMonitor: 'views.whaleMonitorSub',
  whiteBird: 'views.whiteBirdSub',
  multiCharts: 'views.multiChartsSub',
  landingMarkets: 'views.landingMarketsSub',
  priceAlerts: 'views.priceAlertsSub',
  liquidateFun: 'views.liquidateFunSub',
  observation: 'views.observationSub',
  paperBots: 'views.paperBotsSub',
};

export default function AppPageHeader() {
  const { t, preferences } = usePreferences();
  const [exportOpen, setExportOpen] = useState(false);
  const {
    view,
    trades,
    holdings,
    spotImportBusy,
    handleHoldingsImportLocal,
    openNewHolding,
    spotActions,
    handleTradeImportLocal,
    handleClearJournalLocal,
    openNewTrade,
    openSettings,
    setView,
  } = useAppData();

  if (view === 'multiCharts' || view === 'liquidateFun' || view === 'analysis') return null;

  const goldDash = preferences.layout === 'gold-dashboard';

  return (
    <>
    <header
      className={`mb-5 flex flex-wrap items-start justify-between gap-3 ${
        goldDash ? 'gold-dash-page-header' : ''
      }`}
    >
      <div className="flex min-w-0 items-start gap-2">
        {goldDash ? (
          <button
            type="button"
            className="fluent-focus mt-1 rounded-full border border-white/10 p-1.5 text-ink-400 hover:text-ink-100"
            onClick={() => setView(view === 'dashboard' ? 'journal' : 'dashboard')}
            title={t('nav.dashboard')}
          >
            <ChevronLeft size={18} />
          </button>
        ) : null}
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            {t(VIEW_TITLE_KEYS[view])}
          </h1>
          <p className="app-page-subtitle">{t(VIEW_SUBTITLE_KEYS[view])}</p>
        </div>
      </div>

      {goldDash ? (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            className="fluent-focus rounded-full border border-white/10 p-2 text-ink-400 hover:text-accent"
            title={t('nav.markets')}
            onClick={() => setView('markets')}
          >
            <Search size={16} />
          </button>
          <button
            type="button"
            className="fluent-focus rounded-full border border-white/10 p-2 text-ink-400 hover:text-accent"
            title={t('nav.priceAlerts')}
            onClick={() => setView('priceAlerts')}
          >
            <Bell size={16} />
          </button>
          <button
            type="button"
            className="fluent-focus rounded-full border border-white/10 p-2 text-ink-400 hover:text-accent"
            title={t('nav.settings')}
            onClick={openSettings}
          >
            <Settings size={16} />
          </button>
        </div>
      ) : null}

      {view === 'portfolio' && (
        <div className="flex flex-wrap items-center gap-2">
          <CmcPortfolioCsvButton holdings={holdings} onImport={handleHoldingsImportLocal} />
          <button
            type="button"
            onClick={openNewHolding}
            className="fluent-focus flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-ink-950 transition hover:bg-accent-strong active:scale-[0.98]"
          >
            <Plus size={16} strokeWidth={2.5} />
            <span className="hidden sm:inline">{t('common.add')}</span>
            <span className="sm:hidden">{t('common.add')}</span>
          </button>
        </div>
      )}

      {view === 'spotTrading' && (
        <div className="flex flex-wrap items-center gap-2">
          <SpotCsvImportButton
            disabled={spotImportBusy}
            onImport={(file) => void spotActions.handleSpotImport(file)}
          />
          <button
            type="button"
            onClick={() => spotActions.openNewSpot()}
            className="fluent-focus flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-ink-950 transition hover:bg-accent-strong active:scale-[0.98]"
          >
            <Plus size={16} strokeWidth={2.5} />
            <span>{t('common.add')}</span>
          </button>
        </div>
      )}

      {view === 'journal' && (
        <div className="flex flex-wrap items-center gap-2">
          <CsvImportButton onImport={handleTradeImportLocal} />
          <button
            type="button"
            data-testid="journal-export"
            onClick={() => setExportOpen(true)}
            title={t('export.title')}
            className="fluent-focus flex items-center gap-2 rounded-lg border border-ink-700 px-3 py-2 text-sm text-ink-200 transition hover:bg-ink-850"
          >
            <Download size={16} />
            <span className="hidden sm:inline">{t('export.short')}</span>
          </button>
          {trades.length > 0 && (
            <button
              type="button"
              onClick={handleClearJournalLocal}
              title={t('journal.clearTitle')}
              className="fluent-focus flex items-center gap-2 rounded-lg border border-danger/30 px-3 py-2 text-sm text-danger transition hover:bg-danger/10"
            >
              <Trash2 size={16} />
              <span className="hidden sm:inline">{t('common.clear')}</span>
            </button>
          )}
          <button
            data-testid="journal-new-trade"
            onClick={openNewTrade}
            className="fluent-focus flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-ink-950 transition hover:bg-accent-strong active:scale-[0.98]"
          >
            <Plus size={16} strokeWidth={2.5} />
            <span className="hidden sm:inline">{t('common.newTrade')}</span>
            <span className="sm:hidden">{t('common.trade')}</span>
          </button>
        </div>
      )}
    </header>
    {exportOpen && <JournalExportModal onClose={() => setExportOpen(false)} />}
    </>
  );
}

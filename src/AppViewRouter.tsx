import { lazy, Suspense, type ReactNode } from 'react';
import AppPageHeader from '@/AppPageHeader';
import JournalView from '@/JournalView';
import { useAppData } from '@/AppDataContext';
import { usePreferences } from '@/PreferencesContext';
import { ViewErrorBoundary } from '@/ViewErrorBoundary';
import SectionLayoutHost from '@/layouts/SectionLayoutHost';
import ProFeatureGate from '@/lite/ProFeatureGate';
import { isLiteProView } from '@/lite/liteConfig';
import DemoDataPrompt from '@/lite/DemoDataPrompt';

const MultiChartsView = lazy(() => import('@/MultiChartsView'));
const PortfolioView = lazy(() => import('@/PortfolioView'));
const AnalysisView = lazy(() => import('@/AnalysisView'));
const AnalyticsView = lazy(() => import('@/AnalyticsView'));
const MarketsView = lazy(() => import('@/MarketsView'));
const SpotTradingView = lazy(() => import('@/SpotTradingView'));
const NotepadView = lazy(() => import('@/NotepadView'));
const CalendarView = lazy(() => import('@/CalendarView'));
const PriceAlertsView = lazy(() => import('@/PriceAlertsView'));
const CalculatorsView = lazy(() => import('@/CalculatorsView'));
const GoldDashboardView = lazy(() => import('@/goldDashboard/GoldDashboardView'));

function ViewFallback({ label }: { label: string }) {
  const { t } = usePreferences();
  return <div className="py-16 text-center app-hint-sm">{t('views.loading', { label })}</div>;
}

function LazySection({
  label,
  section,
  children,
}: {
  label: string;
  section?: import('@/layouts/types').LayoutSectionId;
  children: ReactNode;
}) {
  const inner = (
    <ViewErrorBoundary label={label}>
      <Suspense fallback={<ViewFallback label={label} />}>{children}</Suspense>
    </ViewErrorBoundary>
  );
  if (!section) return inner;
  return <SectionLayoutHost section={section}>{inner}</SectionLayoutHost>;
}

export default function AppViewRouter() {
  const { t } = usePreferences();
  const {
    view,
    storageReady,
    trades,
    setTrades,
    holdings,
    spotPurchases,
    openChartAssets,
    journalLive,
    journalPrices,
    journalPricesUpdated,
    journalHasOpenLive,
    spotActions,
    handleEdit,
    handleTradeDeleteAction,
    handleClearClosedLocal,
    handleHoldingEdit,
    handleHoldingSave,
    handleHoldingDeleteLocal,
  } = useAppData();

  if (isLiteProView(view)) {
    return (
      <>
        <AppPageHeader />
        <div className="flex flex-1 items-center justify-center py-12">
          <ProFeatureGate view={view} />
        </div>
      </>
    );
  }

  return (
    <>
      <AppPageHeader />
      <DemoDataPrompt
        trades={trades}
        storageReady={storageReady}
        onLoadDemo={(demo) => setTrades(demo)}
      />

      {view === 'dashboard' ? (
        <LazySection label={t('views.dashboard')}>
          <GoldDashboardView />
        </LazySection>
      ) : null}

      {view === 'journal' ? (
        <SectionLayoutHost section="journal">
          <ViewErrorBoundary label={t('views.journal')}>
            <JournalView
              trades={trades}
              myWallets={[]}
              live={journalLive}
              prices={journalPrices}
              pricesLastUpdated={journalPricesUpdated}
              hasOpenLive={journalHasOpenLive}
              onEdit={handleEdit}
              onDelete={handleTradeDeleteAction}
              onClearClosed={handleClearClosedLocal}
            />
          </ViewErrorBoundary>
        </SectionLayoutHost>
      ) : null}

      {view === 'calendar' ? (
        <LazySection section="calendar" label={t('views.calendar')}>
          <CalendarView />
        </LazySection>
      ) : null}

      {view === 'priceAlerts' ? (
        <LazySection section="priceAlerts" label={t('views.priceAlerts')}>
          <PriceAlertsView />
        </LazySection>
      ) : null}

      {view === 'notepad' ? (
        <LazySection section="notepad" label={t('views.notepad')}>
          <NotepadView />
        </LazySection>
      ) : null}

      {view === 'calculators' ? (
        <LazySection section="calculators" label={t('views.calculators')}>
          <CalculatorsView />
        </LazySection>
      ) : null}

      {view === 'multiCharts' ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <LazySection section="multiCharts" label={t('views.multiCharts')}>
            <MultiChartsView openAssets={openChartAssets} />
          </LazySection>
        </div>
      ) : null}

      {view === 'portfolio' ? (
        <LazySection section="portfolio" label={t('views.portfolio')}>
          <PortfolioView
            holdings={holdings}
            wallets={[]}
            onEdit={handleHoldingEdit}
            onDelete={handleHoldingDeleteLocal}
            onSaveHolding={handleHoldingSave}
          />
        </LazySection>
      ) : view === 'spotTrading' ? (
        <LazySection section="spotTrading" label={t('views.spotTrading')}>
          <SpotTradingView
            purchases={spotPurchases}
            holdings={holdings}
            onEdit={spotActions.handleSpotEdit}
            onDelete={spotActions.handleSpotDeleteRequest}
            onAddSale={spotActions.handleSpotAddSale}
            onAddPurchase={spotActions.handleSpotAddPurchase}
            onAddTransfer={spotActions.handleSpotAddTransfer}
            onDraftTransfer={spotActions.handleSpotTransferDraft}
          />
        </LazySection>
      ) : view === 'markets' ? (
        <LazySection section="markets" label={t('views.markets')}>
          <MarketsView />
        </LazySection>
      ) : view === 'analysis' ? (
        <div className="flex h-full min-h-0 flex-1 flex-col">
          <LazySection section="analysis" label={t('views.analysis')}>
            <AnalysisView />
          </LazySection>
        </div>
      ) : view === 'analytics' ? (
        <LazySection section="analytics" label={t('views.analytics')}>
          <AnalyticsView />
        </LazySection>
      ) : null}
    </>
  );
}
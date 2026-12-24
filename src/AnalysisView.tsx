import { useCallback, useMemo, useState, type ReactNode } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ExternalLink,
  Flame,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import {
  ANALYSIS_INTERVALS,
  ANALYSIS_TOP_ASSETS,
  ANALYSIS_OVERVIEW_VENUES,
  ANALYSIS_VENUES,
  type AnalysisInterval,
  type AnalysisMetricTrends,
  type AnalysisTab,
  type AnalysisVenueId,
  type MetricChange,
  type VenueAssetMetrics,
} from '@/analysisTypes';
import {
  analysisTrendKey,
  coinglassHeatmapUrl,
  coinglassLongShortUrl,
  formatFundingRate8hCompact,
  fundingColor,
  liquidationMapUrl,
  metricsForAsset,
  metricsForVenue,
} from '@/derivativesAnalysis';
import { useDerivativesAnalysis } from '@/useDerivativesAnalysis';
import { formatCompactUsd } from '@/marketTypes';
import { usePreferences } from '@/PreferencesContext';
import {
  readAnalysisTabFromStorage,
  writeAnalysisTabToStorage,
} from '@/analysisTabStorage';
const VENUE_LABEL_KEYS: Record<AnalysisVenueId, 'analysisScreen.venueHyperliquid' | 'analysisScreen.venueBinance' | 'analysisScreen.venueBybit' | 'analysisScreen.venueOkx'> = {
  hyperliquid: 'analysisScreen.venueHyperliquid',
  binance: 'analysisScreen.venueBinance',
  bybit: 'analysisScreen.venueBybit',
  okx: 'analysisScreen.venueOkx',
};

const VENUE_SHORT_LABEL_KEYS: Record<
  AnalysisVenueId,
  'analysisScreen.venueHyperliquidShort' | 'analysisScreen.venueBinanceShort' | 'analysisScreen.venueBybitShort' | 'analysisScreen.venueOkxShort'
> = {
  hyperliquid: 'analysisScreen.venueHyperliquidShort',
  binance: 'analysisScreen.venueBinanceShort',
  bybit: 'analysisScreen.venueBybitShort',
  okx: 'analysisScreen.venueOkxShort',
};

const EMPTY_METRIC_CHANGE: MetricChange = { trend: null, pct: null };

function formatChangePct(pct: number | null): string | null {
  if (pct == null || !Number.isFinite(pct)) return null;
  const sign = pct >= 0 ? '+' : '';
  return `${sign}${pct.toFixed(1)}%`;
}

function MetricCell({
  children,
  valueClassName = '',
  change,
  changeTitleUp,
  changeTitleDown,
}: {
  children: ReactNode;
  valueClassName?: string;
  change?: MetricChange;
  changeTitleUp?: string;
  changeTitleDown?: string;
}) {
  const pctLabel = change ? formatChangePct(change.pct) : null;
  const pctColor =
    change?.trend === 'up'
      ? 'text-success'
      : change?.trend === 'down'
        ? 'text-danger'
        : 'text-ink-500';
  const title =
    change?.trend === 'up'
      ? changeTitleUp
      : change?.trend === 'down'
        ? changeTitleDown
        : undefined;

  return (
    <div className="analysis-metric-cell">
      <div className={`analysis-metric-value tabular-nums ${valueClassName}`}>{children}</div>
      <div
        className={`analysis-metric-change ${pctLabel ? pctColor : 'analysis-metric-change--empty'}`}
        title={title}
      >
        {pctLabel ? (
          <>
            <span>{pctLabel}</span>
            {change?.trend === 'up' && <ArrowUp size={10} className="shrink-0" aria-hidden />}
            {change?.trend === 'down' && <ArrowDown size={10} className="shrink-0" aria-hidden />}
          </>
        ) : (
          <span aria-hidden>—</span>
        )}
      </div>
    </div>
  );
}

function MetricWithTrend({
  value,
  change,
  trendTitleUp,
  trendTitleDown,
  valueClassName = 'text-ink-200',
}: {
  value: ReactNode;
  change: MetricChange;
  trendTitleUp?: string;
  trendTitleDown?: string;
  valueClassName?: string;
}) {
  return (
    <MetricCell
      valueClassName={valueClassName}
      change={change}
      changeTitleUp={trendTitleUp}
      changeTitleDown={trendTitleDown}
    >
      {value}
    </MetricCell>
  );
}

const INTERVAL_LABEL_KEYS: Record<
  AnalysisInterval,
  | 'analysisScreen.interval1h'
  | 'analysisScreen.interval4h'
  | 'analysisScreen.interval8h'
  | 'analysisScreen.interval24h'
  | 'analysisScreen.interval1w'
  | 'analysisScreen.interval1M'
> = {
  '1h': 'analysisScreen.interval1h',
  '4h': 'analysisScreen.interval4h',
  '8h': 'analysisScreen.interval8h',
  '24h': 'analysisScreen.interval24h',
  '1w': 'analysisScreen.interval1w',
  '1M': 'analysisScreen.interval1M',
};

function IntervalPicker({
  interval,
  onChange,
  t,
  refreshing,
}: {
  interval: AnalysisInterval;
  onChange: (interval: AnalysisInterval) => void;
  t: (key: string) => string;
  refreshing?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-ink-500">{t('analysisScreen.intervalLabel')}</span>
      <span className="hidden text-[11px] text-ink-600 sm:inline">{t('analysisScreen.intervalHint')}</span>
      {refreshing && <Loader2 size={14} className="animate-spin text-accent" />}
      <div className="flex flex-wrap gap-1.5">
        {ANALYSIS_INTERVALS.map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => onChange(value)}
            className={`fluent-focus rounded-lg border px-2.5 py-1 text-xs font-medium transition sm:px-3 sm:py-1.5 sm:text-sm ${
              interval === value
                ? 'border-accent/40 bg-accent/10 text-accent'
                : 'border-ink-700 text-ink-400 hover:border-ink-600 hover:text-ink-200'
            }`}
          >
            {t(INTERVAL_LABEL_KEYS[value])}
          </button>
        ))}
      </div>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`fluent-focus rounded-lg px-2 py-1.5 text-xs font-medium transition sm:px-2.5 sm:text-sm ${
        active
          ? 'bg-accent/15 text-accent'
          : 'text-ink-400 hover:bg-ink-850 hover:text-ink-200'
      }`}
    >
      {children}
    </button>
  );
}

export default function AnalysisView() {
  const { t } = usePreferences();
  const [interval, setAnalysisInterval] = useState<AnalysisInterval>('1h');
  const { snapshot, trends, loading, refreshing, error, refresh } = useDerivativesAnalysis(true, interval);
  const [tab, setTab] = useState<AnalysisTab>(() => readAnalysisTabFromStorage());
  const selectTab = useCallback((next: AnalysisTab) => {
    setTab(next);
    writeAnalysisTabToStorage(next);
  }, []);
  const [venueTab, setVenueTab] = useState<AnalysisVenueId>('hyperliquid');
  const [assetFilter, setAssetFilter] = useState('');
  const rows = useMemo(() => snapshot?.rows ?? [], [snapshot]);
  const venueErrors = snapshot?.errors ?? {};
  const intervalLabel = t(INTERVAL_LABEL_KEYS[interval]);
  const trendTitleUp = t('analysisScreen.trendUp', { interval: intervalLabel });
  const trendTitleDown = t('analysisScreen.trendDown', { interval: intervalLabel });

  const filteredAssets = useMemo(() => {
    const q = assetFilter.trim().toUpperCase();
    if (!q) return [...ANALYSIS_TOP_ASSETS];
    return ANALYSIS_TOP_ASSETS.filter((a) => a.includes(q));
  }, [assetFilter]);

  const venueRows = useMemo(() => metricsForVenue(rows, venueTab), [rows, venueTab]);

  const updatedLabel = snapshot?.fetchedAt
    ? new Date(snapshot.fetchedAt).toLocaleTimeString(undefined, {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  const analysisSubtitle = t('views.analysisSub');

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-2 sm:gap-3" data-testid="analysis-view">
      <div
        className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1.5"
        data-testid="analysis-toolbar"
      >
        <h1
          className="text-base font-semibold tracking-tight text-ink-100 sm:text-lg"
          title={analysisSubtitle}
        >
          {t('views.analysis')}
        </h1>
        <span
          className="hidden max-w-[14rem] truncate text-xs text-ink-500 xl:inline"
          title={analysisSubtitle}
        >
          {analysisSubtitle}
        </span>
        <div className="flex flex-wrap gap-1">
          <TabButton active={tab === 'overview'} onClick={() => selectTab('overview')}>
            {t('analysisScreen.tabOverview')}
          </TabButton>
          <TabButton active={tab === 'venues'} onClick={() => selectTab('venues')}>
            {t('analysisScreen.tabVenues')}
          </TabButton>
          <TabButton active={tab === 'liquidations'} onClick={() => selectTab('liquidations')}>
            {t('analysisScreen.tabLiquidations')}
          </TabButton>
        </div>
      </div>

      <section className="shrink-0 rounded-xl border border-accent/20 bg-accent/5 px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex gap-3">
              <Activity size={20} className="mt-0.5 shrink-0 text-accent" />
              <div>
                <h2 className="text-sm font-semibold text-ink-100">{t('analysisScreen.leadTitle')}</h2>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-400">
                  {t('analysisScreen.leadBody')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={loading}
              className="fluent-focus flex items-center gap-2 rounded-lg border border-ink-700 px-3 py-2 text-sm text-ink-300 transition hover:bg-ink-800 disabled:opacity-50"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
              {t('analysisScreen.refresh')}
            </button>
          </div>
          {updatedLabel && (
            <p className="mt-3 text-xs text-ink-500">
              {t('analysisScreen.updated', { time: updatedLabel })}
            </p>
          )}
        </section>

      {Object.keys(venueErrors).length > 0 && (
        <div className="shrink-0 rounded-xl border border-warning/30 bg-warning/5 px-4 py-3 text-sm text-warning">
          {ANALYSIS_VENUES.filter((v) => venueErrors[v]).map((v) => (
            <div key={v}>
              {t(VENUE_LABEL_KEYS[v])}: {venueErrors[v]}
            </div>
          ))}
        </div>
      )}

      {error && (
        <div className="shrink-0 rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
          {error}
        </div>
      )}

      <div
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto sm:gap-4"
        data-testid="analysis-scroll-content"
      >
          {(tab === 'overview' || tab === 'venues') && (
            <IntervalPicker
              interval={interval}
              onChange={setAnalysisInterval}
              t={t}
              refreshing={refreshing}
            />
          )}

          {loading && !snapshot ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-ink-800 py-16 app-hint-sm">
              <Loader2 size={20} className="animate-spin text-accent" />
              {t('analysisScreen.loading')}
            </div>
          ) : tab === 'overview' ? (
            <OverviewTab
              t={t}
              assets={filteredAssets}
              assetFilter={assetFilter}
              onAssetFilterChange={setAssetFilter}
              rows={rows}
              trends={trends}
              trendTitleUp={trendTitleUp}
              trendTitleDown={trendTitleDown}
            />
          ) : tab === 'venues' ? (
            <VenuesTab
              t={t}
              venue={venueTab}
              onVenueChange={setVenueTab}
              rows={venueRows}
              trends={trends}
              trendTitleUp={trendTitleUp}
              trendTitleDown={trendTitleDown}
            />
          ) : (
            <LiquidationsTab t={t} assets={filteredAssets} />
          )}
      </div>
    </div>
  );
}

function OverviewTab({
  t,
  assets,
  assetFilter,
  onAssetFilterChange,
  rows,
  trends,
  trendTitleUp,
  trendTitleDown,
}: {
  t: (key: string, params?: Record<string, string | number>) => string;
  assets: string[];
  assetFilter: string;
  onAssetFilterChange: (v: string) => void;
  rows: VenueAssetMetrics[];
  trends: AnalysisMetricTrends;
  trendTitleUp: string;
  trendTitleDown: string;
}) {
  const metricGroups = [
    { id: 'funding', titleKey: 'analysisScreen.funding8h' as const, hintKey: 'analysisScreen.fundingHint' as const },
    { id: 'oi', titleKey: 'analysisScreen.openInterest' as const, hintKey: 'analysisScreen.oiHint' as const },
    { id: 'volume', titleKey: 'analysisScreen.volume24h' as const, hintKey: 'analysisScreen.volumeHint' as const },
    { id: 'ls', titleKey: 'analysisScreen.longShort' as const, hintKey: 'analysisScreen.lsHint' as const },
  ] as const;

  function renderMetricCell(
    groupId: (typeof metricGroups)[number]['id'],
    venue: AnalysisVenueId,
    asset: string,
  ): ReactNode {
    const m = metricsForAsset(rows, asset).get(venue);
    if (groupId === 'funding') {
      return (
        <MetricCell valueClassName={fundingColor(m?.fundingRate8h)}>
          {formatFundingRate8hCompact(m?.fundingRate8h ?? null)}
        </MetricCell>
      );
    }
    if (groupId === 'oi') {
      const change = trends[analysisTrendKey(venue, asset)]?.openInterestUsd ?? EMPTY_METRIC_CHANGE;
      return (
        <MetricWithTrend
          change={change}
          trendTitleUp={trendTitleUp}
          trendTitleDown={trendTitleDown}
          value={
            m?.openInterestUsd != null ? formatCompactUsd(m.openInterestUsd) : '—'
          }
        />
      );
    }
    if (groupId === 'volume') {
      const change = trends[analysisTrendKey(venue, asset)]?.volume24hUsd ?? EMPTY_METRIC_CHANGE;
      return (
        <MetricWithTrend
          change={change}
          trendTitleUp={trendTitleUp}
          trendTitleDown={trendTitleDown}
          value={m?.volume24hUsd != null ? formatCompactUsd(m.volume24hUsd) : '—'}
        />
      );
    }
    if (m?.longShortRatio != null) {
      const ratio = m.longShortRatio;
      const color = ratio > 1 ? 'text-success' : ratio < 1 ? 'text-danger' : 'text-ink-400';
      return (
        <MetricCell valueClassName={color}>{ratio.toFixed(2)}</MetricCell>
      );
    }
    if (venue === 'hyperliquid') {
      return (
        <MetricCell valueClassName="text-accent">
          <a
            href={coinglassLongShortUrl(asset, venue)}
            target="_blank"
            rel="noopener noreferrer"
            title="Coinglass"
            className="hover:underline"
          >
            CG↗
          </a>
        </MetricCell>
      );
    }
    return <MetricCell valueClassName="text-ink-500">—</MetricCell>;
  }

  return (
    <div className="analysis-overview space-y-2">
      <input
        type="search"
        value={assetFilter}
        onChange={(e) => onAssetFilterChange(e.target.value)}
        placeholder={t('analysisScreen.assetFilter')}
        className="fluent-focus w-full max-w-[12rem] rounded-lg border border-ink-700 bg-ink-850 px-2.5 py-1.5 text-xs text-ink-100 placeholder:text-ink-600 focus:border-accent focus:outline-none"
      />

      <div className="analysis-overview-matrix w-full overflow-x-auto rounded-xl border border-ink-800">
        <table className="analysis-overview-table analysis-compact-table w-full text-xs leading-snug sm:text-sm">
          <colgroup>
            <col className="analysis-overview-col-asset" />
            {metricGroups.flatMap((group) =>
              ANALYSIS_OVERVIEW_VENUES.map((venue) => (
                <col key={`${group.id}-${venue}`} className="analysis-overview-col-data" />
              )),
            )}
          </colgroup>
          <thead>
            <tr className="border-b border-ink-800 bg-ink-900 text-[11px] font-semibold uppercase tracking-wide text-ink-400 sm:text-xs">
              <th
                rowSpan={2}
                className="analysis-overview-sticky-asset analysis-overview-head-asset border-r border-ink-800 normal-case text-ink-500"
              >
                {t('analysisScreen.asset')}
              </th>
              {metricGroups.map((group) => (
                <th
                  key={group.id}
                  colSpan={ANALYSIS_OVERVIEW_VENUES.length}
                  className="analysis-overview-group-head analysis-overview-group-start"
                  title={t(group.hintKey)}
                >
                  {t(group.titleKey)}
                </th>
              ))}
            </tr>
            <tr className="border-b border-ink-800 bg-ink-900/90 text-[11px] uppercase tracking-wide text-ink-500 sm:text-xs">
              {metricGroups.map((group) =>
                ANALYSIS_OVERVIEW_VENUES.map((venue, venueIdx) => (
                  <th
                    key={`${group.id}-${venue}`}
                    className={`analysis-overview-venue-head ${venueIdx === 0 ? 'analysis-overview-group-start' : ''}`}
                    title={t(VENUE_LABEL_KEYS[venue])}
                  >
                    {t(VENUE_SHORT_LABEL_KEYS[venue])}
                  </th>
                )),
              )}
            </tr>
          </thead>
          <tbody>
            {assets.map((asset) => (
              <tr key={asset} className="border-b border-ink-800/60 bg-ink-950/40 last:border-b-0">
                <td className="analysis-overview-sticky-asset analysis-overview-asset-cell border-r border-ink-800/80 font-semibold text-ink-100">
                  {asset}
                </td>
                {metricGroups.map((group) =>
                  ANALYSIS_OVERVIEW_VENUES.map((venue, venueIdx) => (
                    <td
                      key={`${asset}-${group.id}-${venue}`}
                      className={`analysis-overview-data-cell ${venueIdx === 0 ? 'analysis-overview-group-start' : ''}`}
                    >
                      {renderMetricCell(group.id, venue, asset)}
                    </td>
                  )),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function VenuesTab({
  t,
  venue,
  onVenueChange,
  rows,
  trends,
  trendTitleUp,
  trendTitleDown,
}: {
  t: (key: string) => string;
  venue: AnalysisVenueId;
  onVenueChange: (v: AnalysisVenueId) => void;
  rows: VenueAssetMetrics[];
  trends: AnalysisMetricTrends;
  trendTitleUp: string;
  trendTitleDown: string;
}) {
  return (
    <div className="analysis-venues space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {ANALYSIS_VENUES.map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => onVenueChange(v)}
            className={`fluent-focus rounded-lg border px-2.5 py-1 text-xs font-medium transition sm:px-3 sm:py-1.5 sm:text-sm ${
              venue === v
                ? 'border-accent/40 bg-accent/10 text-accent'
                : 'border-ink-700 text-ink-400 hover:border-ink-600 hover:text-ink-200'
            }`}
          >
            {t(VENUE_LABEL_KEYS[v])}
          </button>
        ))}
      </div>

      <div className="analysis-venues-matrix w-full overflow-x-auto rounded-xl border border-ink-800">
        <table className="analysis-venues-table analysis-compact-table w-full text-xs leading-snug sm:text-sm">
          <colgroup>
            <col className="analysis-venues-col-asset" />
            <col className="analysis-venues-col-metric" />
            <col className="analysis-venues-col-metric" />
            <col className="analysis-venues-col-metric" />
            <col className="analysis-venues-col-metric" />
            <col className="analysis-venues-col-metric" />
          </colgroup>
          <thead>
            <tr className="border-b border-ink-800 bg-ink-900 text-[11px] uppercase tracking-wide text-ink-500 sm:text-xs">
              <th>{t('analysisScreen.asset')}</th>
              <th>{t('analysisScreen.mark')}</th>
              <th>{t('analysisScreen.funding8h')}</th>
              <th>{t('analysisScreen.openInterest')}</th>
              <th>{t('analysisScreen.volume24h')}</th>
              <th>{t('analysisScreen.longShort')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-xs text-ink-500 sm:text-sm">
                  {t('analysisScreen.noData')}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.asset} className="border-b border-ink-800/60 bg-ink-950/40 last:border-b-0">
                  <td className="font-semibold text-ink-100">{row.asset}</td>
                  <td className="analysis-overview-data-cell">
                    <MetricCell valueClassName="text-ink-200">
                      {row.markPrice != null
                        ? row.markPrice.toLocaleString('ru-RU', { maximumFractionDigits: 2 })
                        : '—'}
                    </MetricCell>
                  </td>
                  <td className="analysis-overview-data-cell">
                    <MetricCell valueClassName={fundingColor(row.fundingRate8h)}>
                      {formatFundingRate8hCompact(row.fundingRate8h)}
                    </MetricCell>
                  </td>
                  <td className="analysis-overview-data-cell">
                    <MetricWithTrend
                      change={trends[analysisTrendKey(venue, row.asset)]?.openInterestUsd ?? EMPTY_METRIC_CHANGE}
                      trendTitleUp={trendTitleUp}
                      trendTitleDown={trendTitleDown}
                      value={
                        row.openInterestUsd != null ? formatCompactUsd(row.openInterestUsd) : '—'
                      }
                    />
                  </td>
                  <td className="analysis-overview-data-cell">
                    <MetricWithTrend
                      change={trends[analysisTrendKey(venue, row.asset)]?.volume24hUsd ?? EMPTY_METRIC_CHANGE}
                      trendTitleUp={trendTitleUp}
                      trendTitleDown={trendTitleDown}
                      value={row.volume24hUsd != null ? formatCompactUsd(row.volume24hUsd) : '—'}
                    />
                  </td>
                  <td className="analysis-overview-data-cell">
                    {row.longShortRatio != null ? (
                      <MetricCell
                        valueClassName={
                          row.longShortRatio > 1
                            ? 'text-success'
                            : row.longShortRatio < 1
                              ? 'text-danger'
                              : 'text-ink-400'
                        }
                      >
                        {row.longShortRatio.toFixed(2)}
                      </MetricCell>
                    ) : venue === 'hyperliquid' ? (
                      <MetricCell valueClassName="text-accent">
                        <a
                          href={coinglassLongShortUrl(row.asset, venue)}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Coinglass"
                          className="hover:underline"
                        >
                          CG↗
                        </a>
                      </MetricCell>
                    ) : (
                      <MetricCell valueClassName="text-ink-500">—</MetricCell>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function LiquidationsTab({
  t,
  assets,
}: {
  t: (key: string, params?: Record<string, string | number>) => string;
  assets: string[];
}) {
  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-ink-800 bg-ink-900 px-4 py-4">
        <div className="mb-2 flex items-center gap-2">
          <Flame size={16} className="text-warning" />
          <h3 className="text-sm font-semibold text-ink-200">{t('analysisScreen.liqMapsTitle')}</h3>
        </div>
        <p className="text-xs leading-relaxed text-ink-400">{t('analysisScreen.liqMapsHint')}</p>
        <a
          href={coinglassHeatmapUrl('BTC')}
          target="_blank"
          rel="noopener noreferrer"
          className="fluent-focus mt-3 inline-flex items-center gap-1.5 text-sm text-accent hover:underline"
        >
          Coinglass · {t('analysisScreen.liqHeatmap')}
          <ExternalLink size={13} />
        </a>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {assets.map((asset) => (
          <div
            key={asset}
            className="rounded-xl border border-ink-800 bg-ink-900/80 px-4 py-3"
          >
            <p className="mb-2 font-semibold text-ink-100">{asset}</p>
            <div className="flex flex-col gap-1.5">
              {ANALYSIS_OVERVIEW_VENUES.map((venue) => (
                <a
                  key={venue}
                  href={liquidationMapUrl(asset, venue)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="fluent-focus inline-flex items-center gap-1 text-xs text-accent hover:underline"
                >
                  {t(VENUE_LABEL_KEYS[venue])}
                  <ExternalLink size={11} />
                </a>
              ))}
              <a
                href={coinglassHeatmapUrl(asset)}
                target="_blank"
                rel="noopener noreferrer"
                className="fluent-focus inline-flex items-center gap-1 text-xs text-warning hover:underline"
              >
                {t('analysisScreen.liqHeatmap')}
                <ExternalLink size={11} />
              </a>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

import { memo, useCallback, useEffect, useRef, useState, type ReactNode, type RefCallback } from 'react';
import { createPortal } from 'react-dom';
import { AppWindow, ExternalLink, Lock, Maximize2, Minimize2 } from 'lucide-react';
import { isLiteFreeMultiChartCount } from '@/lite/liteConfig';
import ChartSymbolPicker from '@/ChartSymbolPicker';
import ChartIntervalPicker from '@/ChartIntervalPicker';
import ChartOpenPositionOverlay from '@/ChartOpenPositionOverlay';
import TradingViewWidget from '@/TradingViewWidget';
import BybitCandleChart from '@/BybitCandleChart';
import { isBybitExtendedInterval } from '@/bybitKline';
import { usePreferences } from '@/PreferencesContext';
import { useChartPickerCatalog } from '@/useChartPickerCatalog';
import { usePageVisible } from '@/usePageVisible';
import { useIntersectionMount } from '@/useIntersectionMount';
import { snapshotsForChart, type ChartPositionSnapshot } from '@/chartOpenPosition';
import { useJournalLivePositions } from '@/useJournalLivePositions';
import {
  loadMultiChartsLocal,
  multiChartInterval,
  MULTI_CHART_COUNT_OPTIONS,
  updateMultiChartCount,
  updateMultiChartInterval,
  updateMultiChartSymbol,
  type MultiChartCount,
  type MultiChartSettings,
} from '@/multiChartsStorage';
import { tradingViewChartUrl } from '@/tradingViewSymbol';
import {
  focusMultiChartsWindow,
  isMultiChartsPopupOpen,
  openMultiChartsWindow,
  dismissDetachedMultiCharts,
  subscribeMultiChartsPopup,
} from '@/multiChartsWindow';

function ChartsToolbarPortal({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<Element | null>(() =>
    typeof document === 'undefined' ? null : document.querySelector('[data-multi-charts-toolbar-slot]'),
  );
  useEffect(() => {
    if (slot) return;
    let raf = 0;
    const sync = () => {
      const el = document.querySelector('[data-multi-charts-toolbar-slot]');
      if (el) setSlot(el);
    };
    sync();
    raf = window.requestAnimationFrame(sync);
    const observer = new MutationObserver(() => {
      if (raf) window.cancelAnimationFrame(raf);
      raf = window.requestAnimationFrame(sync);
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [slot]);
  if (!slot) return null;
  return createPortal(children, slot);
}

/** В popup fullscreen берём корень с часами+тикером, иначе только секцию графиков. */
function resolveFullscreenTarget(section: HTMLElement | null, popupMode: boolean): HTMLElement | null {
  if (popupMode) {
    return document.querySelector<HTMLElement>('[data-multi-charts-fs-root]') ?? section;
  }
  return section;
}

/** Пауза между стартом загрузки соседних графиков — снижает пик RAM, все слоты в итоге активны. */
const CHART_MOUNT_INTERVAL_MS = 650;
/** Не гасим iframe сразу: Win virtual desktop тоже ставит document.hidden. */
const CHART_HIDE_DELAY_MS = 90_000;

type Props = {
  openAssets: string[];
  popupMode?: boolean;
};

function multiChartGridClass(count: MultiChartCount): string {
  switch (count) {
    case 1:
      return 'min-h-0 flex-1 grid-cols-1 grid-rows-1';
    case 2:
      return 'min-h-0 flex-1 grid-cols-1 grid-rows-2 sm:grid-cols-2 sm:grid-rows-1';
    case 4:
      return 'min-h-0 flex-1 grid-cols-2 grid-rows-2';
    case 6:
      return 'min-h-0 flex-1 grid-cols-2 grid-rows-3 sm:grid-cols-3 sm:grid-rows-2';
    case 8:
      return 'min-h-0 flex-1 grid-cols-2 grid-rows-4 lg:grid-cols-4 lg:grid-rows-2';
    default:
      return 'min-h-0 flex-1 grid-cols-2 grid-rows-5 lg:grid-cols-5 lg:grid-rows-2';
  }
}

const ChartTile = memo(function ChartTile({
  index,
  symbol,
  interval,
  catalog,
  catalogLoading,
  appTheme,
  locale,
  onSymbolChange,
  onIntervalChange,
  openLabel,
  slotLabel,
  chartMounted,
  pageVisible,
  loadingLabel,
  positions,
}: {
  index: number;
  symbol: string;
  interval: string;
  catalog: import('@/chartPickerCatalog').ChartPickerEntry[];
  catalogLoading: boolean;
  appTheme: import('@/preferencesStorage').AppTheme;
  locale: 'ru' | 'en';
  onSymbolChange: (index: number, tvSymbol: string) => void;
  onIntervalChange: (index: number, interval: string) => void;
  openLabel: string;
  slotLabel: string;
  chartMounted: boolean;
  pageVisible: boolean;
  loadingLabel: string;
  positions: ChartPositionSnapshot[];
}) {
  const { ref: tileRef, visible: inViewport } = useIntersectionMount('180px');
  const [wasVisible, setWasVisible] = useState(false);
  useEffect(() => {
    if (inViewport) setWasVisible(true);
  }, [inViewport]);
  const showChart = chartMounted && pageVisible && (inViewport || wasVisible);

  return (
    <div
      ref={tileRef as RefCallback<HTMLDivElement>}
      className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-ink-800 bg-ink-950/60"
    >
      <div className="flex shrink-0 items-center gap-1.5 border-b border-ink-800 px-2 py-1.5">
        <span className="shrink-0 rounded bg-ink-850 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-ink-500">
          {slotLabel}
        </span>
        <ChartSymbolPicker
          value={symbol}
          catalog={catalog}
          loading={catalogLoading}
          onChange={(tv) => onSymbolChange(index, tv)}
        />
        <ChartIntervalPicker value={interval} onChange={(iv) => onIntervalChange(index, iv)} />
        <a
          href={tradingViewChartUrl(symbol, interval)}
          target="_blank"
          rel="noopener noreferrer"
          title={openLabel}
          className="fluent-focus ml-auto inline-flex shrink-0 items-center rounded border border-ink-700 p-1 text-ink-400 transition hover:border-accent/30 hover:text-accent"
        >
          <ExternalLink size={11} />
        </a>
      </div>
      <ChartOpenPositionOverlay positions={positions} />
      <div className="multi-chart-tile-chart relative min-h-0 flex-1 p-0.5">
        {showChart ? (
          isBybitExtendedInterval(interval) ? (
            <BybitCandleChart tvSymbol={symbol} interval={interval} />
          ) : (
            <TradingViewWidget
              symbol={symbol}
              interval={interval}
              appTheme={appTheme}
              locale={locale}
              deferMount={false}
              fill
              active
              compact
              drawingTools={false}
              slotId={String(index)}
              className="h-full w-full"
            />
          )
        ) : (
          <div className="flex h-full min-h-[180px] items-center justify-center rounded-lg border border-ink-800 bg-ink-950 text-xs text-ink-500">
            {loadingLabel}
          </div>
        )}
      </div>
    </div>
  );
});

export default memo(function MultiChartsView({ openAssets, popupMode = false }: Props) {
  const { preferences, t } = usePreferences();
  const { catalog, loading: catalogLoading } = useChartPickerCatalog(openAssets);
  const sectionRef = useRef<HTMLDivElement>(null);
  const [settings, setSettings] = useState<MultiChartSettings>(() => loadMultiChartsLocal());
  const [fullscreen, setFullscreen] = useState(false);
  const [detachedWindow, setDetachedWindow] = useState(() => isMultiChartsPopupOpen());
  const [mountedCount, setMountedCount] = useState<number>(1);
  const pageVisible = usePageVisible({ hideDelayMs: CHART_HIDE_DELAY_MS });
  // Embedded view with popup open shows a placeholder — do not poll HL there.
  const showDetachedPlaceholder = !popupMode && detachedWindow;
  const journalLive = useJournalLivePositions(false);

  const chartCount = settings.chartCount;

  useEffect(() => {
    if (!popupMode && detachedWindow) return;
    setMountedCount(1);
  }, [chartCount, popupMode, detachedWindow]);

  useEffect(() => {
    if (!popupMode && detachedWindow) return;
    if (mountedCount >= chartCount) return;
    const id = window.setTimeout(
      () => setMountedCount((count) => Math.min(count + 1, chartCount)),
      CHART_MOUNT_INTERVAL_MS,
    );
    return () => window.clearTimeout(id);
  }, [chartCount, mountedCount, popupMode, detachedWindow]);

  useEffect(() => {
    const section = sectionRef.current;
    const onChange = () => {
      const target = resolveFullscreenTarget(section, popupMode);
      setFullscreen(Boolean(target && document.fullscreenElement === target));
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      const target = resolveFullscreenTarget(section, popupMode);
      if (target && document.fullscreenElement === target) {
        void document.exitFullscreen();
      }
    };
  }, [popupMode]);

  useEffect(() => {
    const sync = () => setSettings(loadMultiChartsLocal());
    window.addEventListener('app-data-restored', sync);
    window.addEventListener('multi-charts-changed', sync);
    return () => {
      window.removeEventListener('app-data-restored', sync);
      window.removeEventListener('multi-charts-changed', sync);
    };
  }, []);

  useEffect(() => {
    if (popupMode) return;
    const sync = () => setDetachedWindow(isMultiChartsPopupOpen());
    sync();
    return subscribeMultiChartsPopup(sync);
  }, [popupMode]);

  const toggleFullscreen = useCallback(async () => {
    const el = resolveFullscreenTarget(sectionRef.current, popupMode);
    if (!el) return;
    try {
      if (document.fullscreenElement === el) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
      }
    } catch {
      /* браузер заблокировал fullscreen */
    }
  }, [popupMode]);

  const handleSymbolChange = useCallback((index: number, tvSymbol: string) => {
    setSettings(updateMultiChartSymbol(index, tvSymbol));
  }, []);

  const handleIntervalChange = useCallback((index: number, interval: string) => {
    setSettings(updateMultiChartInterval(index, interval));
  }, []);

  const handleCountChange = useCallback(
    (nextCount: MultiChartCount) => {
      if (!isLiteFreeMultiChartCount(nextCount)) {
        window.alert(t('lite.pro.multiCharts'));
        return;
      }
      setSettings(updateMultiChartCount(nextCount));
    },
    [t],
  );

  const handleOpenWindow = useCallback(() => {
    setDetachedWindow(true);
    setMountedCount(0);
    window.requestAnimationFrame(() => {
      const opened = openMultiChartsWindow();
      if (!opened) {
        const stillOpen = isMultiChartsPopupOpen();
        setDetachedWindow(stillOpen);
        if (!stillOpen) setMountedCount(1);
      }
    });
  }, []);

  const handleShowHere = useCallback(() => {
    dismissDetachedMultiCharts();
    setDetachedWindow(false);
  }, []);

  const chartCountControls = (
    <div
      className="inline-flex items-center gap-0.5 rounded-md border border-ink-700 bg-ink-900/50 p-px"
      role="group"
      aria-label={t('multiCharts.chartCount')}
    >
      {MULTI_CHART_COUNT_OPTIONS.map((n) => {
        const proLocked = !isLiteFreeMultiChartCount(n);
        return (
          <button
            key={n}
            type="button"
            onClick={() => handleCountChange(n)}
            aria-pressed={chartCount === n}
            title={proLocked ? t('lite.pro.multiCharts') : `${t('multiCharts.chartCount')} ${n}`}
            className={`fluent-focus inline-flex min-w-[1.35rem] items-center justify-center rounded px-1 py-0.5 text-[10px] font-semibold leading-none tabular-nums transition ${
              chartCount === n
                ? 'bg-accent text-ink-950'
                : 'text-ink-400 hover:bg-ink-850 hover:text-ink-100'
            } ${proLocked ? 'opacity-70' : ''}`}
          >
            {proLocked ? <Lock size={10} aria-hidden /> : n}
          </button>
        );
      })}
    </div>
  );

  const fullscreenButton = !showDetachedPlaceholder ? (
    <button
      type="button"
      onClick={() => void toggleFullscreen()}
      title={fullscreen ? t('multiCharts.exitFullscreen') : t('multiCharts.fullscreen')}
      className="fluent-focus inline-flex items-center gap-1 rounded-md border border-ink-700 px-1.5 py-0.5 text-[10px] leading-none text-ink-300 transition hover:border-accent/30 hover:bg-ink-900 hover:text-ink-100"
    >
      {fullscreen ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
      {fullscreen ? t('multiCharts.exitFullscreen') : t('multiCharts.fullscreen')}
    </button>
  ) : null;

  const toolbarInline = (
    <div className="flex flex-nowrap items-center gap-1">
      {chartCountControls}
      {!popupMode && (
        <button
          type="button"
          onClick={handleOpenWindow}
          title={showDetachedPlaceholder ? t('multiCharts.focusWindow') : t('multiCharts.openWindow')}
          className={`fluent-focus inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] leading-none transition ${
            showDetachedPlaceholder
              ? 'border-accent/40 bg-accent/10 text-accent hover:bg-accent/15'
              : 'border-ink-700 text-ink-300 hover:border-accent/30 hover:bg-ink-900 hover:text-ink-100'
          }`}
        >
          <AppWindow size={12} />
          {showDetachedPlaceholder ? t('multiCharts.focusWindow') : t('multiCharts.openWindow')}
        </button>
      )}
      {fullscreenButton}
    </div>
  );

  return (
    <section
      ref={sectionRef}
      className={`multi-charts-section flex min-h-0 flex-1 flex-col gap-0 ${popupMode ? 'multi-charts-popup' : 'multi-charts-embedded'} ${fullscreen ? 'bg-ink-950' : ''}`}
    >
      <ChartsToolbarPortal>{toolbarInline}</ChartsToolbarPortal>

      {showDetachedPlaceholder ? (
        <div className="flex min-h-[420px] flex-1 flex-col items-center justify-center rounded-xl border border-ink-900 bg-black px-6 py-16 text-center sm:min-h-[520px]">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-ink-800 bg-ink-950 text-accent">
            <AppWindow size={28} />
          </div>
          <h3 className="text-lg font-semibold text-ink-100">{t('multiCharts.detachedTitle')}</h3>
          <p className="mt-2 max-w-md app-hint-sm">{t('multiCharts.detachedHint')}</p>
          <button
            type="button"
            onClick={() => focusMultiChartsWindow()}
            className="fluent-focus mt-6 inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-ink-950 transition hover:bg-accent-strong"
          >
            <AppWindow size={16} />
            {t('multiCharts.focusWindow')}
          </button>
          <button
            type="button"
            onClick={handleShowHere}
            className="fluent-focus mt-3 text-xs text-ink-400 underline-offset-2 transition hover:text-ink-200 hover:underline"
          >
            {t('multiCharts.showHere')}
          </button>
        </div>
      ) : (
        <div
          className={`multi-charts-grid relative z-0 grid min-h-0 flex-1 auto-rows-fr gap-2 overflow-hidden ${multiChartGridClass(chartCount)}`}
        >
          {Array.from({ length: chartCount }, (_, index) => (
            <ChartTile
              key={index}
              index={index}
              symbol={settings.symbols[index] ?? settings.symbols[0]}
              interval={multiChartInterval(settings, index)}
              catalog={catalog}
              catalogLoading={catalogLoading}
              appTheme={preferences.theme}
              locale={preferences.locale}
              onSymbolChange={handleSymbolChange}
              onIntervalChange={handleIntervalChange}
              openLabel={t('journal.openInTradingView')}
              slotLabel={t('multiCharts.slot', { n: index + 1 })}
              chartMounted={index < mountedCount}
              pageVisible={pageVisible}
              loadingLabel={t('multiCharts.loadingChart')}
              positions={snapshotsForChart(
                settings.symbols[index] ?? settings.symbols[0],
                journalLive.hlPositions,
                journalLive.asterPositions,
              )}
            />
          ))}
        </div>
      )}
    </section>
  );
});

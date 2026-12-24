import { useEffect, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  HistogramSeries,
  createChart,
  createSeriesMarkers,
  type CandlestickData,
  type HistogramData,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import { fetchBybitKlines, type BybitCandle } from '@/bybitKline';
import { readChartAccentColors } from '@/chartThemeColors';
import { toTradingViewSymbol } from '@/chartTvSymbol';
import type { GoldDashChartInterval } from '@/goldDashboard/goldDashboardLayout';
import { usePreferences } from '@/PreferencesContext';

const CHART_FONT = 'Poppins, "Segoe UI", sans-serif';

export type DashChartMarker = {
  kind: 'entry' | 'exit';
  at: string;
  price: number;
  side: string;
};

type Props = {
  asset: string;
  interval: GoldDashChartInterval;
  markers?: DashChartMarker[];
  /** When false, do not create the chart (hidden grid slots). */
  active?: boolean;
};

function bybitSymbolFromAsset(asset: string): string {
  const a = asset.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!a) return 'BTCUSDT';
  if (a.endsWith('USDT')) return a;
  return `${a}USDT`;
}

function hexToRgba(hex: string, alpha: number): string {
  const raw = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{3}$|^[0-9a-fA-F]{6}$/.test(raw)) {
    // Fallback when CSS var is not a hex (e.g. color-mix); callers pass theme tokens.
    return `rgba(156, 163, 175, ${alpha})`;
  }
  const full =
    raw.length === 3
      ? raw
          .split('')
          .map((c) => c + c)
          .join('')
      : raw;
  const r = Number.parseInt(full.slice(0, 2), 16);
  const g = Number.parseInt(full.slice(2, 4), 16);
  const b = Number.parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function toCandle(c: BybitCandle): CandlestickData {
  return {
    time: Math.floor(c.time / 1000) as UTCTimestamp,
    open: c.open,
    high: c.high,
    low: c.low,
    close: c.close,
  };
}

function toVolume(c: BybitCandle, upColor: string, downColor: string): HistogramData {
  const up = c.close >= c.open;
  return {
    time: Math.floor(c.time / 1000) as UTCTimestamp,
    value: c.volume,
    color: up ? upColor : downColor,
  };
}

function nearestCandleTime(candles: BybitCandle[], ms: number): UTCTimestamp {
  let best = candles[0]!;
  let bestDist = Math.abs(best.time - ms);
  for (const c of candles) {
    const d = Math.abs(c.time - ms);
    if (d < bestDist) {
      best = c;
      bestDist = d;
    }
  }
  return Math.floor(best.time / 1000) as UTCTimestamp;
}

function buildMarkers(
  candles: BybitCandle[],
  markers: DashChartMarker[],
  accent: string,
  success: string,
) {
  if (!candles.length || !markers.length) return [];
  const out: Array<{
    time: UTCTimestamp;
    position: 'belowBar' | 'aboveBar';
    color: string;
    shape: 'arrowUp' | 'arrowDown';
    text: string;
  }> = [];
  const seen = new Set<string>();
  for (const m of markers.slice(0, 16)) {
    const ms = Date.parse(m.at);
    if (!Number.isFinite(ms)) continue;
    const time = nearestCandleTime(candles, ms);
    const key = `${m.kind}-${time}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const longish = m.side.toLowerCase() !== 'short';
    if (m.kind === 'entry') {
      out.push({
        time,
        position: longish ? 'belowBar' : 'aboveBar',
        color: accent,
        shape: longish ? 'arrowUp' : 'arrowDown',
        text: `In ${m.price}`,
      });
    } else {
      out.push({
        time,
        position: longish ? 'aboveBar' : 'belowBar',
        color: success,
        shape: longish ? 'arrowDown' : 'arrowUp',
        text: `Out ${m.price}`,
      });
    }
  }
  return out.sort((a, b) => (a.time as number) - (b.time as number));
}

export default function GoldDashCandlePane({
  asset,
  interval,
  markers = [],
  active = true,
}: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const candlesRef = useRef<BybitCandle[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'empty' | 'error'>('loading');
  const [lastPrice, setLastPrice] = useState<number | null>(null);
  const { preferences, t } = usePreferences();

  useEffect(() => {
    if (!active) {
      chartRef.current?.remove();
      chartRef.current = null;
      candleRef.current = null;
      return;
    }
    const host = hostRef.current;
    if (!host) return;

    let cancelled = false;
    setStatus('loading');
    const accent = readChartAccentColors();
    const up = accent.success;
    const down = accent.danger;
    const volUp = hexToRgba(up, 0.45);
    const volDown = hexToRgba(down, 0.45);

    const chart = createChart(host, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: accent.text,
        fontFamily: CHART_FONT,
        fontSize: 11,
        attributionLogo: false,
      },
      grid: {
        vertLines: { color: accent.grid },
        horzLines: { color: accent.grid },
      },
      rightPriceScale: {
        borderVisible: false,
        entireTextOnly: true,
        ticksVisible: false,
        // Leave bottom band for volume so scale ticks stay above vol bars
        scaleMargins: { top: 0.08, bottom: 0.28 },
        minimumWidth: 64,
      },
      localization: {
        locale: preferences.locale === 'ru' ? 'ru-RU' : 'en-US',
        priceFormatter: (value: number) => {
          const abs = Math.abs(value);
          if (abs >= 1000) return value.toLocaleString('en-US', { maximumFractionDigits: 0 });
          if (abs >= 1) return value.toLocaleString('en-US', { maximumFractionDigits: 2 });
          return value.toLocaleString('en-US', { maximumFractionDigits: 4 });
        },
      },
      timeScale: {
        borderVisible: false,
        timeVisible: true,
        secondsVisible: false,
      },
      crosshair: { mode: 0 },
      handleScroll: true,
      handleScale: true,
    });
    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: up,
      downColor: down,
      borderVisible: false,
      wickUpColor: up,
      wickDownColor: down,
      // Axis badge overlaps nearby tick labels — show last price in a corner chip instead
      lastValueVisible: false,
      priceLineVisible: true,
      priceLineWidth: 1,
      priceLineColor: accent.line,
    });
    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
      lastValueVisible: false,
      priceLineVisible: false,
    });
    chart.priceScale('volume').applyOptions({
      scaleMargins: { top: 0.84, bottom: 0 },
      borderVisible: false,
      entireTextOnly: true,
    });

    chartRef.current = chart;
    candleRef.current = candleSeries;

    const symbol = bybitSymbolFromAsset(asset);
    void (async () => {
      try {
        const candles = await fetchBybitKlines(symbol, interval, 300);
        if (cancelled) return;
        if (!candles.length) {
          setStatus('empty');
          return;
        }
        candlesRef.current = candles;
        candleSeries.setData(candles.map(toCandle));
        volumeSeries.setData(candles.map((c) => toVolume(c, volUp, volDown)));
        createSeriesMarkers(candleSeries, buildMarkers(candles, markers, accent.line, accent.success));
        chart.timeScale().fitContent();
        chart.applyOptions({ layout: { attributionLogo: false, fontFamily: CHART_FONT } });
        setLastPrice(candles[candles.length - 1]?.close ?? null);
        setStatus('ready');
      } catch {
        if (!cancelled) {
          setLastPrice(null);
          setStatus('error');
        }
      }
    })();

    return () => {
      cancelled = true;
      chart.remove();
      if (chartRef.current === chart) {
        chartRef.current = null;
        candleRef.current = null;
      }
    };
    // Recreate on identity of pane; markers refreshed in the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, asset, interval, preferences.theme, preferences.locale]);

  useEffect(() => {
    if (!active || !candleRef.current || status !== 'ready') return;
    const accent = readChartAccentColors();
    createSeriesMarkers(
      candleRef.current,
      buildMarkers(candlesRef.current, markers, accent.line, accent.success),
    );
  }, [active, markers, status, preferences.theme]);

  if (!active) return null;

  const priceLabel =
    lastPrice == null
      ? null
      : Math.abs(lastPrice) >= 1000
        ? lastPrice.toLocaleString('en-US', { maximumFractionDigits: 0 })
        : Math.abs(lastPrice) >= 1
          ? lastPrice.toLocaleString('en-US', { maximumFractionDigits: 2 })
          : lastPrice.toLocaleString('en-US', { maximumFractionDigits: 4 });

  return (
    <div className="gold-dash-lw-chart relative min-h-0 flex-1 overflow-hidden rounded-lg border border-white/5 bg-ink-950">
      <div ref={hostRef} className="absolute inset-0" data-tv-symbol={toTradingViewSymbol(asset)} />
      {status === 'ready' && priceLabel ? (
        <div className="pointer-events-none absolute right-14 top-1.5 z-[1] rounded-md bg-accent px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-ink-950 shadow-sm">
          {priceLabel}
        </div>
      ) : null}
      {status !== 'ready' ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-[11px] text-ink-500">
          {status === 'loading' ? t('layouts.dashLoading') : t('layouts.dashNoData')}
        </div>
      ) : null}
    </div>
  );
}

import { useEffect, useRef } from 'react';
import {
  AreaSeries,
  ColorType,
  HistogramSeries,
  LineSeries,
  createChart,
  type IChartApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import { readChartAccentColors } from '@/chartThemeColors';
import type { DashBar, DashPoint } from '@/goldDashboard/goldDashboardModel';
import { usePreferences } from '@/PreferencesContext';

const CHART_FONT = 'Poppins, "Segoe UI", sans-serif';

function toUtc(ms: number): UTCTimestamp {
  return Math.floor(ms / 1000) as UTCTimestamp;
}

function dedupe<T extends { time: UTCTimestamp; value: number }>(rows: T[]): T[] {
  const map = new Map<number, T>();
  for (const row of rows) map.set(row.time as number, row);
  return [...map.values()].sort((a, b) => (a.time as number) - (b.time as number));
}

function formatAxisPrice(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1000) return value.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (abs >= 1) return value.toLocaleString('en-US', { maximumFractionDigits: 2 });
  return value.toLocaleString('en-US', { maximumFractionDigits: 4 });
}

function baseChartOptions(height: number, textColor: string, gridColor: string) {
  return {
    height,
    layout: {
      background: { type: ColorType.Solid as const, color: 'transparent' },
      textColor,
      fontFamily: CHART_FONT,
      fontSize: 11,
      attributionLogo: false,
    },
    grid: {
      vertLines: { color: gridColor },
      horzLines: { color: gridColor },
    },
    rightPriceScale: {
      borderVisible: false,
      entireTextOnly: true,
      ticksVisible: false,
      scaleMargins: { top: 0.12, bottom: 0.08 },
    },
    localization: {
      locale: 'en-US',
      priceFormatter: formatAxisPrice,
    },
    overlayPriceScales: {
      ticksVisible: false,
      borderVisible: false,
    },
    crosshair: { mode: 0 as const },
    handleScroll: false,
    handleScale: false,
  };
}

export function DashAreaChart({ points, height = 220 }: { points: DashPoint[]; height?: number }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const { preferences } = usePreferences();

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const accent = readChartAccentColors();
    const chart = createChart(host, {
      ...baseChartOptions(height, accent.text, accent.grid),
      timeScale: {
        borderVisible: false,
        fixLeftEdge: true,
        fixRightEdge: true,
      },
    });
    chartRef.current = chart;
    const series = chart.addSeries(AreaSeries, {
      lineColor: accent.line,
      topColor: accent.top,
      bottomColor: accent.bottom,
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });
    series.setData(dedupe(points.map((p) => ({ time: toUtc(p.timeMs), value: p.value }))));
    chart.timeScale().fitContent();
    chart.applyOptions({ layout: { attributionLogo: false, fontFamily: CHART_FONT } });
    const ro = new ResizeObserver(() => {
      if (!hostRef.current) return;
      chart.applyOptions({ width: hostRef.current.clientWidth, layout: { attributionLogo: false } });
      chart.timeScale().fitContent();
    });
    ro.observe(host);
    chart.applyOptions({ width: host.clientWidth });
    queueMicrotask(() => {
      host.querySelectorAll('a[href*="tradingview"]').forEach((el) => el.remove());
    });
    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
    };
  }, [points, height, preferences.theme]);

  return (
    <div className="gold-dash-lw-chart relative w-full overflow-hidden pb-1" style={{ height: height + 4 }}>
      <div ref={hostRef} className="h-full w-full" style={{ height }} />
    </div>
  );
}

export function DashLineChart({ points, height = 160 }: { points: DashPoint[]; height?: number }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const { preferences } = usePreferences();

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const accent = readChartAccentColors();
    const chart = createChart(host, {
      ...baseChartOptions(height, accent.text, accent.grid),
      timeScale: {
        borderVisible: false,
        fixLeftEdge: true,
        fixRightEdge: true,
      },
    });
    const series = chart.addSeries(LineSeries, {
      color: accent.line,
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });
    series.setData(dedupe(points.map((p) => ({ time: toUtc(p.timeMs), value: p.value }))));
    chart.timeScale().fitContent();
    chart.applyOptions({ layout: { attributionLogo: false, fontFamily: CHART_FONT } });
    const ro = new ResizeObserver(() => {
      if (!hostRef.current) return;
      chart.applyOptions({ width: hostRef.current.clientWidth, layout: { attributionLogo: false } });
      chart.timeScale().fitContent();
    });
    ro.observe(host);
    chart.applyOptions({ width: host.clientWidth });
    queueMicrotask(() => {
      host.querySelectorAll('a[href*="tradingview"]').forEach((el) => el.remove());
    });
    return () => {
      ro.disconnect();
      chart.remove();
    };
  }, [points, height, preferences.theme]);

  return (
    <div className="gold-dash-lw-chart relative w-full overflow-hidden pb-1" style={{ height: height + 4 }}>
      <div ref={hostRef} className="h-full w-full" style={{ height }} />
    </div>
  );
}

export function DashBarChart({
  bars,
  height = 160,
  showAllLabels = false,
}: {
  bars: DashBar[];
  height?: number;
  /** When true, show every bar label (venues). */
  showAllLabels?: boolean;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const { preferences } = usePreferences();

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const accent = readChartAccentColors();
    const chart = createChart(host, {
      ...baseChartOptions(height, accent.text, accent.grid),
      grid: {
        vertLines: { visible: false },
        horzLines: { color: accent.grid },
      },
      timeScale: { borderVisible: false, visible: false },
    });
    const series = chart.addSeries(HistogramSeries, {
      color: accent.bar,
      priceLineVisible: false,
      lastValueVisible: false,
    });
    const base = Math.floor(Date.now() / 1000) - bars.length * 86_400;
    series.setData(
      bars.map((b, i) => ({
        time: (base + i * 86_400) as UTCTimestamp,
        value: b.value,
        color: b.value >= 0 ? accent.bar : accent.danger,
      })),
    );
    chart.timeScale().fitContent();
    chart.applyOptions({ layout: { attributionLogo: false, fontFamily: CHART_FONT } });
    const ro = new ResizeObserver(() => {
      if (!hostRef.current) return;
      chart.applyOptions({ width: hostRef.current.clientWidth, layout: { attributionLogo: false } });
    });
    ro.observe(host);
    chart.applyOptions({ width: host.clientWidth });
    queueMicrotask(() => {
      host.querySelectorAll('a[href*="tradingview"]').forEach((el) => el.remove());
    });
    return () => {
      ro.disconnect();
      chart.remove();
    };
  }, [bars, height, preferences.theme]);

  const labelBars = showAllLabels
    ? bars
    : bars.filter((_, i) => {
        if (bars.length <= 6) return true;
        const step = Math.ceil(bars.length / 5);
        return i % step === 0 || i === bars.length - 1;
      });

  return (
    <div className="gold-dash-lw-chart relative w-full">
      <div ref={hostRef} className="w-full" style={{ height }} />
      {bars.length > 0 ? (
        <div
          className={`mt-1 gap-x-1 px-0.5 text-[9px] leading-tight text-ink-400 ${
            showAllLabels ? 'flex flex-wrap justify-start' : 'flex justify-between'
          }`}
        >
          {labelBars.map((b) => (
            <span
              key={b.id}
              className={showAllLabels ? 'mr-2 max-w-none whitespace-nowrap' : 'min-w-0 truncate'}
              title={b.label}
            >
              {b.label}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function DashDonut({
  wins,
  losses,
  breakeven,
  winsLabel,
  lossesLabel,
  beLabel,
}: {
  wins: number;
  losses: number;
  breakeven: number;
  winsLabel: string;
  lossesLabel: string;
  beLabel: string;
}) {
  const total = wins + losses + breakeven;
  const r = 42;
  const c = 2 * Math.PI * r;
  const segments = [
    { value: wins, color: 'var(--color-success)', label: winsLabel },
    { value: losses, color: 'var(--color-danger)', label: lossesLabel },
    { value: breakeven, color: 'var(--color-ink-600)', label: beLabel },
  ];
  let offset = 0;
  return (
    <div className="flex items-center gap-3">
      <svg viewBox="0 0 120 120" className="h-[4.5rem] w-[4.5rem] shrink-0" aria-hidden>
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke="color-mix(in srgb, var(--color-ink-100) 6%, transparent)"
          strokeWidth="14"
        />
        {total === 0 ? null : (
          segments.map((seg) => {
            if (seg.value <= 0) return null;
            const len = (seg.value / total) * c;
            const el = (
              <circle
                key={seg.label}
                cx="60"
                cy="60"
                r={r}
                fill="none"
                stroke={seg.color}
                strokeWidth="14"
                strokeDasharray={`${len} ${c - len}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 60 60)"
              />
            );
            offset += len;
            return el;
          })
        )}
        <text x="60" y="64" textAnchor="middle" className="fill-ink-100 text-[18px] font-semibold">
          {total}
        </text>
      </svg>
      <ul className="space-y-1 text-[11px] text-ink-400">
        {segments.map((seg) => (
          <li key={seg.label} className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full" style={{ background: seg.color }} />
            <span>
              {seg.label}: <span className="tabular-nums text-ink-100">{seg.value}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function DashGauge({
  score,
  minusLabel,
  plusLabel,
}: {
  score: number;
  minusLabel: string;
  plusLabel: string;
}) {
  const clamped = Math.max(0, Math.min(100, score));
  const angle = -90 + (clamped / 100) * 180;
  const { preferences } = usePreferences();
  const gradientId = `dash-gauge-${preferences.theme}`;
  return (
    <div className="gold-dash-gauge mx-auto flex w-full max-w-[240px] flex-col items-center">
      {/* Cropped viewBox — remove empty SVG space above the arc */}
      <svg viewBox="0 12 220 106" className="h-[5.25rem] w-full" aria-hidden>
        <path
          d="M22 108 A88 88 0 0 1 198 108"
          fill="none"
          stroke="color-mix(in srgb, var(--color-ink-100) 8%, transparent)"
          strokeWidth="16"
          strokeLinecap="round"
        />
        <path
          d="M22 108 A88 88 0 0 1 198 108"
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth="16"
          strokeLinecap="round"
          strokeDasharray={`${(clamped / 100) * 276.5} 276.5`}
        />
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--color-danger)" />
            <stop offset="50%" stopColor="var(--color-accent)" />
            <stop offset="100%" stopColor="var(--color-success)" />
          </linearGradient>
        </defs>
        <g transform={`rotate(${angle} 110 108)`}>
          <line
            x1="110"
            y1="108"
            x2="110"
            y2="38"
            stroke="var(--color-accent)"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <circle cx="110" cy="108" r="5" fill="var(--color-accent)" />
        </g>
        <text
          x="110"
          y="92"
          textAnchor="middle"
          fill="var(--color-ink-100)"
          fontSize="26"
          fontWeight="600"
        >
          {Math.round(clamped)}%
        </text>
      </svg>
      <div className="-mt-0.5 flex w-full justify-between px-1 text-[10px] leading-tight text-ink-500">
        <span className="max-w-[45%] truncate">{minusLabel}</span>
        <span className="max-w-[45%] truncate text-right">{plusLabel}</span>
      </div>
    </div>
  );
}

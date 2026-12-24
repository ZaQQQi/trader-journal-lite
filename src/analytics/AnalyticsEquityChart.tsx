import { useEffect, useRef } from 'react';
import {
  AreaSeries,
  ColorType,
  createChart,
  LineSeries,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { EquityPoint } from '@/analytics/types';
import { readChartAccentColors } from '@/chartThemeColors';
import { usePreferences } from '@/PreferencesContext';

export type AnalyticsWalletChartLine = {
  id: string;
  label: string;
  curve: EquityPoint[];
  color: string;
  visible: boolean;
};

type Props = {
  curve: EquityPoint[];
  walletLines?: AnalyticsWalletChartLine[];
  height?: number;
};

/** Equity (area) + drawdown (line) via project lightweight-charts. */
export default function AnalyticsEquityChart({ curve, walletLines = [], height = 280 }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const { preferences } = usePreferences();

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const accent = readChartAccentColors();
    const chart = createChart(host, {
      height,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: accent.text,
      },
      grid: {
        vertLines: { color: accent.grid },
        horzLines: { color: accent.grid },
      },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false },
      crosshair: { mode: 0 },
    });
    chartRef.current = chart;

    const equitySeries = chart.addSeries(AreaSeries, {
      lineColor: accent.line,
      topColor: accent.top,
      bottomColor: accent.bottom,
      lineWidth: 2,
      priceLineVisible: false,
    });
    const ddSeries = chart.addSeries(LineSeries, {
      color: '#f87171',
      lineWidth: 1,
      priceLineVisible: false,
      priceScaleId: 'dd',
    });
    chart.priceScale('dd').applyOptions({
      scaleMargins: { top: 0.75, bottom: 0 },
      borderVisible: false,
    });

    const walletSeries: ISeriesApi<'Line'>[] = [];
    for (const line of walletLines) {
      if (!line.visible) continue;
      const series = chart.addSeries(LineSeries, {
        color: line.color,
        lineWidth: 1,
        priceLineVisible: false,
      });
      walletSeries.push(series);
    }

    const dedupe = <T extends { time: UTCTimestamp; value: number }>(rows: T[]): T[] => {
      const map = new Map<number, T>();
      for (const row of rows) map.set(row.time as number, row);
      return [...map.values()].sort((a, b) => (a.time as number) - (b.time as number));
    };

    const toSeries = (points: EquityPoint[]) =>
      dedupe(
        points.map((p) => ({
          time: Math.floor(p.timeMs / 1000) as UTCTimestamp,
          value: p.equity,
        })),
      );

    const equityData = toSeries(curve);
    const ddData = dedupe(
      curve.map((p) => ({
        time: Math.floor(p.timeMs / 1000) as UTCTimestamp,
        value: p.drawdown,
      })),
    );
    equitySeries.setData(equityData);
    ddSeries.setData(ddData);

    let wi = 0;
    for (const line of walletLines) {
      if (!line.visible) continue;
      const series = walletSeries[wi];
      wi += 1;
      if (!series) continue;
      series.setData(toSeries(line.curve));
    }

    chart.timeScale().fitContent();

    const ro = new ResizeObserver(() => {
      if (!hostRef.current) return;
      chart.applyOptions({ width: hostRef.current.clientWidth });
    });
    ro.observe(host);
    chart.applyOptions({ width: host.clientWidth });

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
    };
  }, [curve, height, preferences.theme, walletLines]);

  return <div ref={hostRef} className="w-full" style={{ height }} />;
}
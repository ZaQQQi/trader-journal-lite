import {
  CandlestickSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  type CandlestickData,
  type UTCTimestamp,
} from 'lightweight-charts';
import { fetchBybitKlines } from '@/bybitKline';
import { readChartAccentColors } from '@/chartThemeColors';
import type { TradeAttachmentRef, TradeSide } from '@/types';
import { ingestTradeImageFile } from '@/tradeAttachmentStore';

function symbolFromAsset(asset: string): string {
  const a = asset.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!a) return 'BTCUSDT';
  if (a.endsWith('USDT')) return a;
  return `${a}USDT`;
}

function dayStartMs(isoDate: string): number {
  const d = new Date(`${isoDate.slice(0, 10)}T12:00:00Z`);
  return Number.isFinite(d.getTime()) ? d.getTime() : Date.now();
}

/**
 * Offscreen lightweight-charts snapshot for the trade asset with entry/exit markers.
 */
export async function captureTradeChartSnapshot(input: {
  asset: string;
  entryPrice: number;
  exitPrice?: number;
  side: TradeSide;
  entryDate?: string;
  exitDate?: string;
}): Promise<TradeAttachmentRef> {
  const symbol = symbolFromAsset(input.asset);
  let candles;
  try {
    candles = await fetchBybitKlines(symbol, '60', 200);
  } catch {
    candles = await fetchBybitKlines('BTCUSDT', '60', 200);
  }
  if (!candles.length) throw new Error('No candles for chart snapshot');

  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-9999px;top:0;width:900px;height:480px;';
  document.body.appendChild(host);

  try {
    const accent = readChartAccentColors();
    const chart = createChart(host, {
      width: 900,
      height: 480,
      layout: {
        background: { type: ColorType.Solid, color: '#0b0f14' },
        textColor: accent.text,
      },
      grid: {
        vertLines: { color: accent.grid },
        horzLines: { color: accent.grid },
      },
      rightPriceScale: { borderColor: accent.grid },
      timeScale: { borderColor: accent.grid, timeVisible: true },
      crosshair: { mode: 0 },
    });
    const series = chart.addSeries(CandlestickSeries, {
      upColor: '#089981',
      downColor: '#f23645',
      borderVisible: false,
      wickUpColor: '#089981',
      wickDownColor: '#f23645',
    });
    const data: CandlestickData[] = candles.map((c) => ({
      time: Math.floor(c.time / 1000) as UTCTimestamp,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    }));
    series.setData(data);

    const entryMs = input.entryDate ? dayStartMs(input.entryDate) : candles[candles.length - 40]!.time;
    const exitMs = input.exitDate
      ? dayStartMs(input.exitDate)
      : input.exitPrice != null
        ? candles[candles.length - 5]!.time
        : undefined;

    const nearest = (ms: number) => {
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
    };

    const markers = [
      {
        time: nearest(entryMs),
        position: (input.side === 'long' ? 'belowBar' : 'aboveBar') as 'belowBar' | 'aboveBar',
        color: accent.line,
        shape: (input.side === 'long' ? 'arrowUp' : 'arrowDown') as 'arrowUp' | 'arrowDown',
        text: `In ${input.entryPrice}`,
      },
    ];
    if (exitMs != null && input.exitPrice != null && input.exitPrice > 0) {
      markers.push({
        time: nearest(exitMs),
        position: (input.side === 'long' ? 'aboveBar' : 'belowBar') as 'belowBar' | 'aboveBar',
        color: '#a3e635',
        shape: (input.side === 'long' ? 'arrowDown' : 'arrowUp') as 'arrowUp' | 'arrowDown',
        text: `Out ${input.exitPrice}`,
      });
    }
    createSeriesMarkers(series, markers);
    chart.timeScale().fitContent();

    // Allow layout/paint
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    const canvas = chart.takeScreenshot(true);
    chart.remove();
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('screenshot empty'))), 'image/png');
    });
    return ingestTradeImageFile(blob, `${symbol}-snapshot.png`);
  } finally {
    host.remove();
  }
}

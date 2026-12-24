import { useEffect, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  HistogramSeries,
  createChart,
  type CandlestickData,
  type HistogramData,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import {
  BYBIT_LINEAR_WS,
  aggregateCandles,
  bybitKlineTopic,
  bybitLinearSymbol,
  fetchBybitKlines,
  foldFourHourIntoEight,
  parseBybitKlinePush,
  resolveBybitLinearSymbol,
  type BybitCandle,
} from '@/bybitKline';
import { fetchYahooHourly, yahooChartSymbol } from '@/yahooKline';
import {
  binanceKlineInterval,
  binanceKlineStream,
  binancePerpForTv,
  fetchBinanceKlines,
  parseBinanceKlinePush,
} from '@/binanceKline';
import { readChartAccentColors } from '@/chartThemeColors';
import { usePreferences } from '@/PreferencesContext';

type Props = {
  tvSymbol: string;
  interval: '480' | '720';
};

const EIGHT_HOURS_MS = 8 * 60 * 60 * 1000;
const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;

function toCandle(candle: BybitCandle): CandlestickData {
  return {
    time: Math.floor(candle.time / 1000) as UTCTimestamp,
    open: candle.open,
    high: candle.high,
    low: candle.low,
    close: candle.close,
  };
}

function toVolume(candle: BybitCandle): HistogramData {
  const up = candle.close >= candle.open;
  return {
    time: Math.floor(candle.time / 1000) as UTCTimestamp,
    value: candle.volume,
    color: up ? 'rgba(8, 153, 129, 0.5)' : 'rgba(242, 54, 69, 0.5)',
  };
}

function bucketMs(interval: '480' | '720'): number {
  return interval === '480' ? EIGHT_HOURS_MS : TWELVE_HOURS_MS;
}

export default function BybitCandleChart({ tvSymbol, interval }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const foursRef = useRef<Map<number, BybitCandle>>(new Map());
  const [status, setStatus] = useState<'loading' | 'ready' | 'empty' | 'unsupported' | 'error'>('loading');
  const { preferences } = usePreferences();

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let closed = false;
    foursRef.current = new Map();
    setStatus('loading');

    const accent = readChartAccentColors();
    const chart = createChart(host, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: accent.text,
      },
      grid: {
        vertLines: { color: accent.grid },
        horzLines: { color: accent.grid },
      },
      rightPriceScale: { borderColor: accent.grid },
      timeScale: {
        borderColor: accent.grid,
        timeVisible: true,
        secondsVisible: false,
      },
      crosshair: { mode: 0 },
      handleScroll: true,
      handleScale: true,
    });
    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#089981',
      downColor: '#f23645',
      borderVisible: false,
      wickUpColor: '#089981',
      wickDownColor: '#f23645',
    });
    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
    });
    chart.priceScale('volume').applyOptions({
      scaleMargins: { top: 0.78, bottom: 0 },
    });
    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;

    let lastTime = 0;
    const paint = (bar: BybitCandle) => {
      const time = Math.floor(bar.time / 1000);
      if (time < lastTime) return;
      lastTime = time;
      candleSeries.update(toCandle(bar));
      volumeSeries.update(toVolume(bar));
    };

    const showHistory = (candles: BybitCandle[]) => {
      if (closed) return false;
      if (candles.length === 0) {
        setStatus('empty');
        return false;
      }
      candleSeries.setData(candles.map(toCandle));
      volumeSeries.setData(candles.map(toVolume));
      lastTime = Math.floor(candles[candles.length - 1].time / 1000);
      chart.timeScale().scrollToRealTime();
      setStatus('ready');
      return true;
    };

    let socket: WebSocket | null = null;
    let pingTimer = 0;
    let reconnectTimer = 0;
    let pollTimer = 0;
    let historyReady = false;
    let yahooPoll: (() => void) | null = null;
    let bybitPing: (() => void) | null = null;

    const onVisibility = () => {
      if (document.hidden) {
        window.clearInterval(pingTimer);
        window.clearInterval(pollTimer);
        pingTimer = 0;
        pollTimer = 0;
        return;
      }
      if (bybitPing && pingTimer === 0) bybitPing();
      if (yahooPoll && pollTimer === 0) yahooPoll();
    };
    document.addEventListener('visibilitychange', onVisibility);

    const connectBinance = (symbol: string) => {
      const connect = () => {
        if (closed) return;
        socket = new WebSocket(binanceKlineStream(symbol, binanceKlineInterval(interval)));
        socket.onmessage = (event) => {
          if (!historyReady) return;
          const bar = parseBinanceKlinePush(String(event.data));
          if (bar) paint(bar);
        };
        socket.onclose = () => {
          if (!closed) reconnectTimer = window.setTimeout(connect, 1500);
        };
      };
      connect();
    };

    const connectBybit = (linear: string) => {
      const connect = () => {
        if (closed) return;
        socket = new WebSocket(BYBIT_LINEAR_WS);
        socket.onopen = () => {
          socket?.send(JSON.stringify({ op: 'subscribe', args: [bybitKlineTopic(linear, interval)] }));
          bybitPing = () => {
            window.clearInterval(pingTimer);
            if (document.hidden) return;
            pingTimer = window.setInterval(() => {
              if (document.hidden) return;
              if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ op: 'ping' }));
            }, 20_000);
          };
          bybitPing();
        };
        socket.onmessage = (event) => {
          if (!historyReady) return;
          const bar = parseBybitKlinePush(String(event.data));
          if (!bar) return;
          if (interval === '720') {
            paint(bar);
            return;
          }
          paint(foldFourHourIntoEight(foursRef.current, bar));
        };
        socket.onclose = () => {
          window.clearInterval(pingTimer);
          if (!closed) reconnectTimer = window.setTimeout(connect, 1500);
        };
      };
      connect();
    };

    void (async () => {
      const linear = bybitLinearSymbol(tvSymbol) ?? (await resolveBybitLinearSymbol(tvSymbol));
      if (closed) return;
      if (linear) {
        try {
          const candles =
            interval === '720'
              ? await fetchBybitKlines(linear, '720', 500)
              : await fetchBybitKlines(linear, '240', 1000).then((fours) => {
                  foursRef.current = new Map(fours.map((bar) => [bar.time, bar]));
                  return aggregateCandles(fours, EIGHT_HOURS_MS);
                });
          if (!showHistory(candles)) return;
          historyReady = true;
          connectBybit(linear);
        } catch {
          if (!closed) setStatus('error');
        }
        return;
      }

      const binance = binancePerpForTv(tvSymbol);
      if (binance) {
        try {
          const candles = await fetchBinanceKlines(binance, binanceKlineInterval(interval), 500);
          if (!showHistory(candles)) return;
          historyReady = true;
          connectBinance(binance);
        } catch {
          if (!closed) setStatus('error');
        }
        return;
      }

      const yahoo = yahooChartSymbol(tvSymbol);
      if (!yahoo) {
        setStatus('unsupported');
        return;
      }
      const loadYahoo = async (initial: boolean) => {
        const hourly = await fetchYahooHourly(yahoo);
        const candles = aggregateCandles(hourly, bucketMs(interval));
        if (initial) {
          if (!showHistory(candles)) return;
          historyReady = true;
          return;
        }
        const last = candles[candles.length - 1];
        if (last && historyReady) paint(last);
      };
      try {
        await loadYahoo(true);
        yahooPoll = () => {
          window.clearInterval(pollTimer);
          if (document.hidden) return;
          pollTimer = window.setInterval(() => {
            if (document.hidden) return;
            void loadYahoo(false).catch(() => undefined);
          }, 60_000);
        };
        yahooPoll();
      } catch {
        if (!closed) setStatus('error');
      }
    })();

    return () => {
      closed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(pingTimer);
      window.clearInterval(pollTimer);
      window.clearTimeout(reconnectTimer);
      socket?.close();
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
    };
  }, [tvSymbol, interval, preferences.theme]);

  return (
    <div className="relative h-full min-h-0 w-full">
      {status === 'loading' && (
        <div className="absolute inset-0 z-10 flex items-center justify-center text-xs text-ink-500">Загрузка…</div>
      )}
      {status === 'unsupported' ? (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black px-4 text-center text-xs text-ink-400">
          8ч и 12ч для этого символа нет. Откройте 4ч или 1Д.
        </div>
      ) : null}
      {status === 'error' || status === 'empty' ? (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black px-4 text-center text-xs text-ink-400">
          Не удалось загрузить свечи {interval === '480' ? '8ч' : '12ч'}.
        </div>
      ) : null}
      <div ref={hostRef} className="h-full w-full bg-black" />
    </div>
  );
}

import type { AnalysisInterval, AnalysisMetricTrends, AnalysisVenueId, MetricChange, MetricTrend } from '../src/analysisTypes.ts';
import { ANALYSIS_TOP_ASSETS } from '../src/analysisTypes.ts';

export function parseAnalysisInterval(raw: string | null | undefined): AnalysisInterval {
  if (raw === '4h' || raw === '8h' || raw === '24h' || raw === '1w' || raw === '1M') return raw;
  return '1h';
}

export function metricChange(prev: number | null, next: number | null): MetricChange {
  if (prev == null || next == null || !Number.isFinite(prev) || !Number.isFinite(next)) {
    return { trend: null, pct: null };
  }
  const delta = next - prev;
  const pct = prev !== 0 ? (delta / prev) * 100 : null;
  if (pct == null || !Number.isFinite(pct)) return { trend: null, pct: null };
  const trend: MetricTrend = Math.abs(pct) < 0.05 ? null : delta > 0 ? 'up' : 'down';
  return { trend, pct };
}

export function compareMetricTrend(prev: number | null, next: number | null): MetricTrend {
  return metricChange(prev, next).trend;
}

type Baseline = { openInterestUsd: number | null; volume24hUsd: number | null };

function trendKey(venue: AnalysisVenueId, asset: string): string {
  return `${venue}:${asset}`;
}

function intervalConfig(interval: AnalysisInterval): {
  oiPeriod: '1h' | '1d';
  oiBack: number;
  volBackHours: number;
  volBackDays: number;
  klineLimit: number;
} {
  switch (interval) {
    case '1h':
      return { oiPeriod: '1h', oiBack: 1, volBackHours: 1, volBackDays: 0, klineLimit: 26 };
    case '4h':
      return { oiPeriod: '1h', oiBack: 4, volBackHours: 4, volBackDays: 0, klineLimit: 29 };
    case '8h':
      return { oiPeriod: '1h', oiBack: 8, volBackHours: 8, volBackDays: 0, klineLimit: 33 };
    case '24h':
      return { oiPeriod: '1h', oiBack: 24, volBackHours: 24, volBackDays: 0, klineLimit: 49 };
    case '1w':
      return { oiPeriod: '1d', oiBack: 7, volBackHours: 0, volBackDays: 7, klineLimit: 10 };
    case '1M':
      return { oiPeriod: '1d', oiBack: 30, volBackHours: 0, volBackDays: 30, klineLimit: 33 };
  }
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return (await res.json()) as T;
}

function rollingQuoteVolume(klines: unknown[][], endIdx: number): number | null {
  if (endIdx < 23 || endIdx >= klines.length) return null;
  let sum = 0;
  for (let i = endIdx - 23; i <= endIdx; i++) {
    const qv = parseFloat(String(klines[i][7]));
    if (!Number.isFinite(qv)) return null;
    sum += qv;
  }
  return sum;
}

function rollingTurnover(rows: { turnover?: string }[], endIdx: number): number | null {
  if (endIdx < 23 || endIdx >= rows.length) return null;
  let sum = 0;
  for (let i = endIdx - 23; i <= endIdx; i++) {
    const qv = parseFloat(rows[i]?.turnover ?? '');
    if (!Number.isFinite(qv)) return null;
    sum += qv;
  }
  return sum;
}

function dailyQuoteVolume(klines: unknown[][], daysBack: number): number | null {
  const idx = klines.length - 1 - daysBack;
  if (idx < 0 || idx >= klines.length) return null;
  const qv = parseFloat(String(klines[idx][7]));
  return Number.isFinite(qv) ? qv : null;
}

function pastVolumeFromKlines(
  cfg: ReturnType<typeof intervalConfig>,
  hourlyKlines: unknown[][],
  dailyKlines?: unknown[][],
): number | null {
  if (cfg.volBackDays > 0) {
    return dailyKlines ? dailyQuoteVolume(dailyKlines, cfg.volBackDays) : null;
  }
  const endIdx = hourlyKlines.length - 1 - cfg.volBackHours;
  return rollingQuoteVolume(hourlyKlines, endIdx);
}

async function fetchBinanceBaselines(interval: AnalysisInterval): Promise<Map<string, Baseline>> {
  const map = new Map<string, Baseline>();
  const cfg = intervalConfig(interval);
  await Promise.all(
    ANALYSIS_TOP_ASSETS.map(async (asset) => {
      const symbol = `${asset}USDT`;
      try {
        const dailyNeeded = cfg.volBackDays > 0;
        const [oiHist, hourlyKlines, dailyKlines] = await Promise.all([
          fetchJson<{ sumOpenInterestValue: string }[]>(
            `https://fapi.binance.com/futures/data/openInterestHist?symbol=${symbol}&period=${cfg.oiPeriod}&limit=${cfg.oiBack + 1}`,
          ),
          cfg.volBackDays > 0
            ? Promise.resolve([] as unknown[][])
            : fetchJson<unknown[][]>(
                `https://fapi.binance.com/fapi/v1/klines?symbol=${symbol}&interval=1h&limit=${cfg.klineLimit}`,
              ),
          dailyNeeded
            ? fetchJson<unknown[][]>(
                `https://fapi.binance.com/fapi/v1/klines?symbol=${symbol}&interval=1d&limit=${cfg.klineLimit}`,
              )
            : Promise.resolve(undefined),
        ]);
        const oiPoint = oiHist.length > cfg.oiBack ? oiHist[oiHist.length - 1 - cfg.oiBack] : null;
        map.set(trendKey('binance', asset), {
          openInterestUsd: oiPoint ? parseFloat(oiPoint.sumOpenInterestValue) : null,
          volume24hUsd: pastVolumeFromKlines(cfg, hourlyKlines, dailyKlines),
        });
      } catch {
        /* no futures listing */
      }
    }),
  );
  return map;
}

async function fetchBybitBaselines(interval: AnalysisInterval): Promise<Map<string, Baseline>> {
  const map = new Map<string, Baseline>();
  const cfg = intervalConfig(interval);
  const oiInterval = cfg.oiPeriod === '1d' ? '1d' : '1h';
  await Promise.all(
    ANALYSIS_TOP_ASSETS.map(async (asset) => {
      const symbol = `${asset}USDT`;
      try {
        const dailyNeeded = cfg.volBackDays > 0;
        const [oiHist, hourlyKlines, dailyKlines, ticker] = await Promise.all([
          fetchJson<{ result?: { list?: { openInterest: string }[] } }>(
            `https://api.bybit.com/v5/market/open-interest?category=linear&symbol=${symbol}&intervalTime=${oiInterval}&limit=${cfg.oiBack + 1}`,
          ),
          cfg.volBackDays > 0
            ? Promise.resolve({ result: { list: [] as string[][] } })
            : fetchJson<{ result?: { list?: string[][] } }>(
                `https://api.bybit.com/v5/market/kline?category=linear&symbol=${symbol}&interval=60&limit=${cfg.klineLimit}`,
              ),
          dailyNeeded
            ? fetchJson<{ result?: { list?: string[][] } }>(
                `https://api.bybit.com/v5/market/kline?category=linear&symbol=${symbol}&interval=D&limit=${cfg.klineLimit}`,
              )
            : Promise.resolve(undefined),
          fetchJson<{ result?: { list?: { lastPrice?: string }[] } }>(
            `https://api.bybit.com/v5/market/tickers?category=linear&symbol=${symbol}`,
          ),
        ]);
        const oiRows = oiHist.result?.list ?? [];
        const oiPoint = oiRows.length > cfg.oiBack ? oiRows[cfg.oiBack] : null;
        const mark = parseFloat(ticker.result?.list?.[0]?.lastPrice ?? '');
        const oiBase = oiPoint ? parseFloat(oiPoint.openInterest) : NaN;
        const hourlyRows = (hourlyKlines.result?.list ?? []).slice().reverse().map((row) => ({
          turnover: row[6],
        }));
        let pastVol: number | null = null;
        if (cfg.volBackDays > 0 && dailyKlines) {
          const dailyRows = (dailyKlines.result?.list ?? []).slice().reverse();
          const idx = dailyRows.length - 1 - cfg.volBackDays;
          pastVol =
            idx >= 0 ? parseFloat(dailyRows[idx]?.[6] ?? '') || null : null;
        } else {
          const endIdx = hourlyRows.length - 1 - cfg.volBackHours;
          pastVol = rollingTurnover(hourlyRows, endIdx);
        }
        map.set(trendKey('bybit', asset), {
          openInterestUsd:
            Number.isFinite(oiBase) && Number.isFinite(mark) ? oiBase * mark : null,
          volume24hUsd: pastVol,
        });
      } catch {
        /* skip */
      }
    }),
  );
  return map;
}

async function fetchOkxBaselines(
  interval: AnalysisInterval,
): Promise<{ baselines: Map<string, Baseline>; currentVolume: Map<string, number> }> {
  const baselines = new Map<string, Baseline>();
  const currentVolume = new Map<string, number>();
  const cfg = intervalConfig(interval);
  await Promise.all(
    ANALYSIS_TOP_ASSETS.map(async (asset) => {
      try {
        const json = await fetchJson<{ data?: [string, string, string][] }>(
          `https://www.okx.com/api/v5/rubik/stat/contracts/open-interest-volume?ccy=${asset}&period=1H`,
        );
        const rows = json.data ?? [];
        const back = cfg.oiPeriod === '1d' ? cfg.oiBack * 24 : cfg.oiBack;
        const oiPoint = rows.length > back ? rows[back] : null;
        let currentVol: number | null = null;
        if (rows.length >= 24) {
          let sum = 0;
          for (let i = 0; i < 24; i++) {
            const v = parseFloat(rows[i][2]);
            if (!Number.isFinite(v)) {
              sum = NaN;
              break;
            }
            sum += v;
          }
          if (Number.isFinite(sum)) currentVol = sum;
        }
        let pastVol: number | null = null;
        if (cfg.volBackDays > 0) {
          const dayIdx = cfg.volBackDays * 24;
          if (rows.length > dayIdx + 23) {
            let sum = 0;
            for (let i = dayIdx; i <= dayIdx + 23; i++) {
              const v = parseFloat(rows[i][2]);
              if (!Number.isFinite(v)) {
                sum = NaN;
                break;
              }
              sum += v;
            }
            pastVol = Number.isFinite(sum) ? sum : null;
          }
        } else {
          const volEnd = back;
          if (volEnd + 23 < rows.length) {
            let sum = 0;
            for (let i = volEnd; i <= volEnd + 23; i++) {
              const v = parseFloat(rows[i][2]);
              if (!Number.isFinite(v)) {
                sum = NaN;
                break;
              }
              sum += v;
            }
            pastVol = Number.isFinite(sum) ? sum : null;
          }
        }
        const key = trendKey('okx', asset);
        baselines.set(key, {
          openInterestUsd: oiPoint ? parseFloat(oiPoint[1]) : null,
          volume24hUsd: pastVol,
        });
        if (currentVol != null) currentVolume.set(key, currentVol);
      } catch {
        /* skip */
      }
    }),
  );
  return { baselines, currentVolume };
}

export async function fetchAnalysisTrendBaselines(
  interval: AnalysisInterval,
): Promise<{ baselines: Map<string, Baseline>; currentVolume: Map<string, number> }> {
  const merged = new Map<string, Baseline>();
  const currentVolume = new Map<string, number>();
  const [binance, bybit, okx] = await Promise.all([
    fetchBinanceBaselines(interval),
    fetchBybitBaselines(interval),
    fetchOkxBaselines(interval),
  ]);
  for (const part of [binance, bybit]) {
    for (const [key, value] of part) merged.set(key, value);
  }
  for (const [key, value] of okx.baselines) merged.set(key, value);
  for (const [key, value] of okx.currentVolume) currentVolume.set(key, value);
  return { baselines: merged, currentVolume };
}

export function buildAnalysisTrends(
  rows: {
    venue: AnalysisVenueId;
    asset: string;
    openInterestUsd: number | null;
    volume24hUsd: number | null;
  }[],
  baselines: Map<string, Baseline>,
  currentVolume?: Map<string, number>,
): AnalysisMetricTrends {
  const out: AnalysisMetricTrends = {};
  for (const row of rows) {
    const key = trendKey(row.venue, row.asset);
    const base = baselines.get(key);
    if (!base) continue;
    const volNow = currentVolume?.get(key) ?? row.volume24hUsd;
    out[key] = {
      openInterestUsd: metricChange(base.openInterestUsd, row.openInterestUsd),
      volume24hUsd: metricChange(base.volume24hUsd, volNow),
    };
  }
  return out;
}

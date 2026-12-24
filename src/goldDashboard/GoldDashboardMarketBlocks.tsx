import { useEffect, useState } from 'react';
import { formatFundingRate8hCompact } from '@/derivativesAnalysis';
import GoldDashboardAssetPicker, {
  fetchHlUniverseAssets,
} from '@/goldDashboard/GoldDashboardAssetPicker';
import {
  fetchCommodityMovers,
  fetchCryptoGlobal,
  fetchCryptoMovers,
  fetchFearGreedIndex,
  fetchMarketFunding,
  fetchOpenInterest,
  fetchStockMovers,
  type CryptoGlobalSnapshot,
  type FearGreedSnapshot,
  type MarketFundingSnapshot,
  type MoversSnapshot,
  type OpenInterestSnapshot,
} from '@/goldDashboard/goldDashboardMarketData';
import { getAllMarketClockStates } from '@/marketClocks';
import { formatMoney, formatPct } from '@/types';
import { usePreferences } from '@/PreferencesContext';

function Empty({ text }: { text: string }) {
  return <p className="py-4 text-center text-sm text-ink-500">{text}</p>;
}

function formatCompactUsd(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1e12) return `${sign}$${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(2)}K`;
  return formatMoney(n);
}

export function FearGreedBlock() {
  const { t } = usePreferences();
  const [data, setData] = useState<FearGreedSnapshot | null>(null);
  useEffect(() => {
    void fetchFearGreedIndex().then(setData);
  }, []);
  if (!data?.now) return <Empty text={data?.error ? t('layouts.dashNoData') : t('layouts.dashLoading')} />;
  const v = data.now.value;
  return (
    <div className="space-y-2.5">
      <div className="relative h-2.5 overflow-hidden rounded-full bg-gradient-to-r from-danger via-[var(--color-warning)] to-success">
        <div
          className="absolute top-1/2 h-3.5 w-1 -translate-y-1/2 rounded bg-ink-100"
          style={{ left: `${Math.max(0, Math.min(100, v))}%` }}
        />
      </div>
      <p className="text-center text-2xl font-semibold tabular-nums text-ink-100">
        {v}{' '}
        <span className="text-sm font-normal text-ink-400">{data.now.classification}</span>
      </p>
      <div className="grid grid-cols-2 gap-2 text-[11px]">
        <div className="gold-dash-flat-tile px-2 py-1.5">
          <p className="text-ink-500">{t('layouts.dashYesterday')}</p>
          <p className="tabular-nums text-ink-100">{data.yesterday?.value ?? '—'}</p>
        </div>
        <div className="gold-dash-flat-tile px-2 py-1.5">
          <p className="text-ink-500">{t('layouts.dashWeekAgo')}</p>
          <p className="tabular-nums text-ink-100">{data.weekAgo?.value ?? '—'}</p>
        </div>
      </div>
    </div>
  );
}

export function BtcDominanceBlock() {
  const { t } = usePreferences();
  const [data, setData] = useState<CryptoGlobalSnapshot | null>(null);
  useEffect(() => {
    void fetchCryptoGlobal().then(setData);
  }, []);
  if (!data || (data.btcDominance == null && data.totalMarketCapUsd == null)) {
    return <Empty text={data?.error ? t('layouts.dashNoData') : t('layouts.dashLoading')} />;
  }
  const btc = data.btcDominance ?? 0;
  const ethKnown = data.ethDominance != null && Number.isFinite(data.ethDominance);
  const eth = ethKnown ? (data.ethDominance as number) : 0;
  const rest = Math.max(0, 100 - btc - eth);
  const mcap =
    data.totalMarketCapUsd != null ? `$${(data.totalMarketCapUsd / 1e12).toFixed(2)}T` : '—';
  const chg = data.marketCapChangePct24h;
  return (
    <div className="flex h-full min-h-0 flex-col justify-center gap-2">
      <p className="text-center text-3xl font-semibold tabular-nums text-ink-100">
        {data.btcDominance != null ? `${data.btcDominance.toFixed(1)}%` : '—'}
      </p>
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-white/10">
        <div className="h-full bg-accent" style={{ width: `${btc}%` }} title={`BTC ${btc.toFixed(1)}%`} />
        {ethKnown ? (
          <div
            className="h-full bg-accent-dim"
            style={{ width: `${eth}%` }}
            title={`ETH ${eth.toFixed(1)}%`}
          />
        ) : null}
        <div className="h-full bg-ink-600" style={{ width: `${rest}%` }} title={`Rest ${rest.toFixed(1)}%`} />
      </div>
      <div className="flex justify-between gap-1 text-[10px] text-ink-400">
        <span>BTC {btc.toFixed(1)}%</span>
        {ethKnown ? <span>ETH {eth.toFixed(1)}%</span> : null}
        <span>
          {t('layouts.dashOthers')} {rest.toFixed(1)}%
        </span>
      </div>
      <p className="text-center text-[11px] text-ink-300">
        {t('layouts.dashMktCap')} {mcap}
        {chg != null ? (
          <>
            {' · '}
            <span className={chg >= 0 ? 'text-success' : 'text-danger'}>
              {chg >= 0 ? '+' : ''}
              {chg.toFixed(2)}%
            </span>
            <span className="text-ink-500"> 24h</span>
          </>
        ) : null}
      </p>
    </div>
  );
}

export function MoversBlock() {
  const { t } = usePreferences();
  const [tab, setTab] = useState<'crypto' | 'stocks' | 'commodities'>('crypto');
  const [data, setData] = useState<MoversSnapshot | null>(null);
  useEffect(() => {
    setData(null);
    const load =
      tab === 'crypto'
        ? fetchCryptoMovers(6)
        : tab === 'stocks'
          ? fetchStockMovers(6)
          : fetchCommodityMovers(6);
    void load.then(setData);
  }, [tab]);
  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5">
      <div className="flex shrink-0 gap-1">
        {(
          [
            ['crypto', t('layouts.dashMoversCrypto')],
            ['stocks', t('layouts.dashMoversStocks')],
            ['commodities', t('layouts.dashMoversCmdty')],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`rounded-full border px-2 py-0.5 text-[10px] ${
              tab === id ? 'border-accent text-accent' : 'border-ink-700 text-ink-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {!data ? (
        <Empty text={t('layouts.dashLoading')} />
      ) : data.gainers.length === 0 && data.losers.length === 0 ? (
        <Empty text={data.error ? t('layouts.dashNoData') : t('layouts.dashEmpty')} />
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-2 gap-2 overflow-hidden text-[11px]">
          <ul className="min-h-0 space-y-1 overflow-y-auto pb-1">
            <li className="sticky top-0 bg-ink-800 text-[10px] font-medium text-success">
              {t('layouts.dashGainers')}
            </li>
            {data.gainers.map((r) => (
              <li key={`g-${r.symbol}`} className="flex justify-between gap-1 leading-snug">
                <span className="truncate text-ink-100">{r.symbol}</span>
                <span className="tabular-nums text-success">{formatPct(r.changePct)}</span>
              </li>
            ))}
          </ul>
          <ul className="min-h-0 space-y-1 overflow-y-auto pb-1">
            <li className="sticky top-0 bg-ink-800 text-[10px] font-medium text-danger">
              {t('layouts.dashLosers')}
            </li>
            {data.losers.map((r) => (
              <li key={`l-${r.symbol}`} className="flex justify-between gap-1 leading-snug">
                <span className="truncate text-ink-100">{r.symbol}</span>
                <span className="tabular-nums text-danger">{formatPct(r.changePct)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** HL funding is per 8h fraction → approximate APR %. */
function fundingAprPct(rate8h: number): number {
  return rate8h * 3 * 365 * 100;
}

function formatFundingApr(rate8h: number): string {
  const apr = fundingAprPct(rate8h);
  const sign = apr >= 0 ? '+' : '';
  return `${sign}${apr.toLocaleString('ru-RU', { maximumFractionDigits: 1 })}% APR`;
}

function FundingRow({
  asset,
  rate,
  tone,
}: {
  asset: string;
  rate: number;
  tone: string;
}) {
  return (
    <li className="flex items-start justify-between gap-1">
      <span className="text-ink-100">{asset}</span>
      <span className={`text-right tabular-nums ${tone}`}>
        <span className="block">{formatFundingRate8hCompact(rate)}</span>
        <span className="block text-[9px] text-ink-500">{formatFundingApr(rate)}</span>
      </span>
    </li>
  );
}

export function MarketFundingBlock() {
  const { t } = usePreferences();
  const [data, setData] = useState<MarketFundingSnapshot | null>(null);
  useEffect(() => {
    void fetchMarketFunding(5).then(setData);
  }, []);
  if (!data || (data.highest.length === 0 && data.lowest.length === 0)) {
    return <Empty text={data?.error ? t('layouts.dashNoData') : t('layouts.dashLoading')} />;
  }
  return (
    <div className="grid grid-cols-2 gap-2 text-[11px]">
      <ul className="space-y-1">
        <li className="text-[10px] font-medium text-success">{t('layouts.dashFundingHigh')}</li>
        {data.highest.map((r) => (
          <FundingRow key={`h-${r.asset}`} asset={r.asset} rate={r.fundingRate8h} tone="text-success" />
        ))}
      </ul>
      <ul className="space-y-1">
        <li className="text-[10px] font-medium text-danger">{t('layouts.dashFundingLow')}</li>
        {data.lowest.map((r) => (
          <FundingRow key={`l-${r.asset}`} asset={r.asset} rate={r.fundingRate8h} tone="text-danger" />
        ))}
      </ul>
    </div>
  );
}

export function OpenInterestBlock({
  defaultAsset,
  preferredAssets = [],
}: {
  defaultAsset?: string;
  preferredAssets?: string[];
}) {
  const { t } = usePreferences();
  const [asset, setAsset] = useState(defaultAsset || preferredAssets[0] || 'BTC');
  const [universe, setUniverse] = useState<string[]>([]);
  const [universeLoading, setUniverseLoading] = useState(true);
  const [data, setData] = useState<OpenInterestSnapshot | null>(null);

  useEffect(() => {
    let cancelled = false;
    setUniverseLoading(true);
    void fetchHlUniverseAssets()
      .then((list) => {
        if (!cancelled) setUniverse(list);
      })
      .finally(() => {
        if (!cancelled) setUniverseLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setData(null);
    void fetchOpenInterest(asset).then(setData);
  }, [asset]);

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <GoldDashboardAssetPicker
        value={asset}
        onChange={setAsset}
        preferred={preferredAssets}
        universe={universe}
        loading={universeLoading}
      />
      {!data ? (
        <Empty text={t('layouts.dashLoading')} />
      ) : data.unavailable || data.openInterestUsd == null ? (
        <Empty text={t('layouts.dashOiUnavailable')} />
      ) : (
        <div className="flex min-h-0 flex-col gap-1.5">
          <div className="gold-dash-mini-stat-grid">
            <div className="gold-dash-mini-stat">
              <div className="min-w-0 flex-1">
                <p className="gold-dash-mini-stat__label">{t('layouts.dashOiUsd')}</p>
                <p className="gold-dash-mini-stat__value tabular-nums text-ink-100">
                  {formatCompactUsd(data.openInterestUsd)}
                </p>
              </div>
            </div>
            <div className="gold-dash-mini-stat">
              <div className="min-w-0 flex-1">
                <p className="gold-dash-mini-stat__label">{t('layouts.dashOiCoins')}</p>
                <p className="gold-dash-mini-stat__value tabular-nums text-ink-100">
                  {data.openInterestCoins != null
                    ? data.openInterestCoins.toLocaleString('en-US', { maximumFractionDigits: 2 })
                    : '—'}
                </p>
              </div>
            </div>
          </div>
          <p className="text-[11px] text-ink-400">
            24h:{' '}
            {typeof data.changePct24h === 'number' && Number.isFinite(data.changePct24h) ? (
              <span className={data.changePct24h >= 0 ? 'text-success' : 'text-danger'}>
                {formatPct(data.changePct24h)}
              </span>
            ) : (
              <span className="text-ink-500">—</span>
            )}
          </p>
          <OiSpark values={buildOiSparkValues(data)} />
        </div>
      )}
    </div>
  );
}

function buildOiSparkValues(data: OpenInterestSnapshot): number[] {
  if (data.sparkUsd.length >= 3) return data.sparkUsd;
  const end = data.openInterestUsd;
  if (end == null || !Number.isFinite(end) || end <= 0) {
    return data.sparkUsd.length >= 2 ? data.sparkUsd : [1, 1];
  }
  const pct = data.changePct24h;
  const start =
    typeof pct === 'number' && Number.isFinite(pct) && pct > -99
      ? end / (1 + pct / 100)
      : end * 0.985;
  const mid = (start + end) / 2;
  if (data.sparkUsd.length >= 2) return data.sparkUsd;
  return [start, mid * (pct != null && pct >= 0 ? 1.002 : 0.998), end];
}

function OiSpark({ values }: { values: number[] }) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || Math.abs(max) * 0.02 || 1;
  const pad = span * 0.08;
  const yMin = min - pad;
  const ySpan = span + pad * 2;
  const w = 160;
  const h = 36;
  const pts = values.map((v, i) => {
    const x = values.length <= 1 ? 0 : (i / (values.length - 1)) * w;
    const y = h - ((v - yMin) / ySpan) * (h - 4) - 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const line = pts.join(' ');
  const area = `0,${h} ${line} ${w},${h}`;
  return (
    <div className="gold-dash-flat-tile w-full shrink-0 px-2 py-1">
      <p className="mb-0.5 text-[9px] uppercase tracking-wide text-ink-500">OI 24h</p>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-9 w-full text-accent" aria-hidden>
        <polygon fill="currentColor" fillOpacity="0.18" points={area} />
        <polyline
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={line}
        />
      </svg>
    </div>
  );
}

export function MarketSessionsBlock() {
  const states = getAllMarketClockStates(new Date()).filter(
    (s) => s.kind === 'session' || s.kind === 'always_open',
  );
  return (
    <ul className="h-full min-h-0 space-y-1.5 overflow-y-auto pr-0.5 text-[12px]">
      {states.map((s) => (
        <li key={s.id} className="flex items-center justify-between gap-2">
          <span className="text-ink-200">{s.label}</span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
              s.isOpen
                ? 'bg-success/20 text-success'
                : s.isOpen === false
                  ? 'bg-danger/20 text-danger'
                  : 'bg-white/10 text-ink-400'
            }`}
          >
            {s.isOpen == null ? '—' : s.isOpen ? 'Open' : 'Closed'}
          </span>
        </li>
      ))}
    </ul>
  );
}

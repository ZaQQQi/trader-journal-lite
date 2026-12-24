import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BarChart3,
  Loader2,
  RefreshCw,
  Search,
  Star,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { CryptoMarketRow, MarketSection, StockMarketRow } from '@/marketTypes';
import { formatCompactCount, formatCompactUsd } from '@/marketTypes';
import {
  isInWatchlist,
  loadMarketsWatchlist,
  openWatchlistInMultiCharts,
  toggleWatchlistSymbol,
  type WatchlistEntry,
} from '@/marketsWatchlist';
import { usePreferences } from '@/PreferencesContext';
import { formatPct, formatPrice } from '@/types';
import { useCryptoMarkets, useStockMarkets } from '@/useMarketQuotes';
import { getMarketClockState, MARKET_CLOCKS } from '@/marketClocks';

type CryptoSortKey = 'rank' | 'symbol' | 'price' | 'changePct24h' | 'marketCap' | 'volume24h';
type QuoteSortKey = 'symbol' | 'price' | 'changePct' | 'marketCap' | 'volume' | 'peRatio';
type SortDir = 'asc' | 'desc';

function filterCryptoRows(rows: CryptoMarketRow[], query: string): CryptoMarketRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter(
    (row) => row.symbol.toLowerCase().includes(q) || row.name.toLowerCase().includes(q),
  );
}

function pickWatchlistCrypto(
  rows: CryptoMarketRow[],
  entries: WatchlistEntry[],
): CryptoMarketRow[] {
  const order = entries.filter((e) => e.kind === 'crypto').map((e) => e.symbol);
  if (order.length === 0) return [];
  const bySymbol = new Map(rows.map((row) => [row.symbol, row]));
  return order
    .map((symbol) => bySymbol.get(symbol))
    .filter((row): row is CryptoMarketRow => row != null);
}

function pickWatchlistQuotes(
  rows: StockMarketRow[],
  entries: WatchlistEntry[],
  kind: WatchlistEntry['kind'],
): StockMarketRow[] {
  const order = entries.filter((e) => e.kind === kind).map((e) => e.symbol);
  if (order.length === 0) return [];
  const bySymbol = new Map(rows.map((row) => [row.symbol, row]));
  return order
    .map((symbol) => bySymbol.get(symbol))
    .filter((row): row is StockMarketRow => row != null);
}

function changeClass(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value) || value === 0) return 'text-ink-400';
  return value > 0 ? 'text-success' : 'text-danger';
}

function SortButton({
  label,
  active,
  dir,
  onClick,
  align = 'left',
}: {
  label: string;
  active: boolean;
  dir: SortDir;
  onClick: () => void;
  align?: 'left' | 'right';
}) {
  const Icon = active ? (dir === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`fluent-focus inline-flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-ink-500 transition hover:text-ink-300 ${
        align === 'right' ? 'ml-auto' : ''
      }`}
    >
      {label}
      <Icon size={12} className={active ? 'text-accent' : 'opacity-50'} />
    </button>
  );
}

function WatchlistButton({
  symbol,
  kind,
  onToggle,
  addLabel,
  removeLabel,
}: {
  symbol: string;
  kind: WatchlistEntry['kind'];
  onToggle: (symbol: string, kind: WatchlistEntry['kind']) => void;
  addLabel: string;
  removeLabel: string;
}) {
  const watched = isInWatchlist(symbol, kind);
  return (
    <button
      type="button"
      onClick={() => onToggle(symbol, kind)}
      title={watched ? removeLabel : addLabel}
      className="fluent-focus shrink-0 rounded-md p-1 text-ink-500 transition hover:bg-ink-800 hover:text-accent"
    >
      <Star size={14} className={watched ? 'fill-accent text-accent' : ''} />
    </button>
  );
}

function sortRows<T>(rows: T[], key: keyof T, dir: SortDir): T[] {
  const factor = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const av = a[key];
    const bv = b[key];
    if (typeof av === 'string' && typeof bv === 'string') {
      return av.localeCompare(bv, 'ru') * factor;
    }
    const an = typeof av === 'number' ? av : Number.NEGATIVE_INFINITY;
    const bn = typeof bv === 'number' ? bv : Number.NEGATIVE_INFINITY;
    return (an - bn) * factor;
  });
}

function CryptoTable({
  rows,
  sortKey,
  sortDir,
  onSort,
  kind,
  onToggleWatch,
  addWatchLabel,
  removeWatchLabel,
  t,
}: {
  rows: CryptoMarketRow[];
  sortKey: CryptoSortKey;
  sortDir: SortDir;
  onSort: (key: CryptoSortKey) => void;
  kind: WatchlistEntry['kind'];
  onToggleWatch: (symbol: string, kind: WatchlistEntry['kind']) => void;
  addWatchLabel: string;
  removeWatchLabel: string;
  t: (key: `marketsScreen.${string}`) => string;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-ink-800 bg-ink-900">
      <table className="w-full min-w-[720px] text-sm">
        <thead>
          <tr className="border-b border-ink-800 text-left">
            <th className="px-3 py-2.5">
              <SortButton
                label={t('marketsScreen.rank')}
                active={sortKey === 'rank'}
                dir={sortDir}
                onClick={() => onSort('rank')}
              />
            </th>
            <th className="px-3 py-2.5">
              <SortButton
                label={t('marketsScreen.symbol')}
                active={sortKey === 'symbol'}
                dir={sortDir}
                onClick={() => onSort('symbol')}
              />
            </th>
            <th className="px-3 py-2.5 text-right">
              <SortButton
                label={t('marketsScreen.price')}
                active={sortKey === 'price'}
                dir={sortDir}
                onClick={() => onSort('price')}
                align="right"
              />
            </th>
            <th className="px-3 py-2.5 text-right">
              <SortButton
                label={t('marketsScreen.change24h')}
                active={sortKey === 'changePct24h'}
                dir={sortDir}
                onClick={() => onSort('changePct24h')}
                align="right"
              />
            </th>
            <th className="px-3 py-2.5 text-right">
              <SortButton
                label={t('marketsScreen.marketCap')}
                active={sortKey === 'marketCap'}
                dir={sortDir}
                onClick={() => onSort('marketCap')}
                align="right"
              />
            </th>
            <th className="px-3 py-2.5 text-right">
              <SortButton
                label={t('marketsScreen.volume')}
                active={sortKey === 'volume24h'}
                dir={sortDir}
                onClick={() => onSort('volume24h')}
                align="right"
              />
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.symbol}
              className="markets-row border-b border-ink-800/70 transition hover:bg-ink-850/60"
            >
              <td className="px-3 py-3 tabular-nums text-ink-500">{row.rank || '—'}</td>
              <td className="px-3 py-3">
                <div className="flex items-center gap-2.5">
                  <WatchlistButton
                    symbol={row.symbol}
                    kind={kind}
                    onToggle={onToggleWatch}
                    addLabel={addWatchLabel}
                    removeLabel={removeWatchLabel}
                  />
                  {row.image ? (
                    <img
                      src={row.image}
                      alt=""
                      className="h-6 w-6 rounded-full bg-ink-800"
                      loading="lazy"
                    />
                  ) : (
                    <div className="flex h-6 w-6 items-center justify-center rounded-full bg-ink-800 text-[10px] font-semibold text-ink-400">
                      {row.symbol.slice(0, 2)}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold text-ink-100">{row.symbol}</p>
                    <p className="truncate text-xs text-ink-500">{row.name}</p>
                  </div>
                </div>
              </td>
              <td className="px-3 py-3 text-right tabular-nums text-ink-100">
                {formatPrice(row.price)}
              </td>
              <td className={`px-3 py-3 text-right tabular-nums ${changeClass(row.changePct24h)}`}>
                {row.changePct24h == null ? '—' : formatPct(row.changePct24h)}
              </td>
              <td className="px-3 py-3 text-right tabular-nums text-ink-200">
                {formatCompactUsd(row.marketCap)}
              </td>
              <td className="px-3 py-3 text-right tabular-nums text-ink-400">
                {formatCompactUsd(row.volume24h)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function QuoteTable({
  rows,
  sortKey,
  sortDir,
  onSort,
  capLabel,
  showPe = false,
  showCap = true,
  kind,
  onToggleWatch,
  addWatchLabel,
  removeWatchLabel,
  t,
}: {
  rows: StockMarketRow[];
  sortKey: QuoteSortKey;
  sortDir: SortDir;
  onSort: (key: QuoteSortKey) => void;
  capLabel?: string;
  showPe?: boolean;
  showCap?: boolean;
  kind: WatchlistEntry['kind'];
  onToggleWatch: (symbol: string, kind: WatchlistEntry['kind']) => void;
  addWatchLabel: string;
  removeWatchLabel: string;
  t: (key: `marketsScreen.${string}`) => string;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-ink-800 bg-ink-900">
      <table className="w-full min-w-[720px] text-sm">
        <thead>
          <tr className="border-b border-ink-800 text-left">
            <th className="px-3 py-2.5">
              <SortButton
                label={t('marketsScreen.symbol')}
                active={sortKey === 'symbol'}
                dir={sortDir}
                onClick={() => onSort('symbol')}
              />
            </th>
            <th className="px-3 py-2.5 text-right">
              <SortButton
                label={t('marketsScreen.price')}
                active={sortKey === 'price'}
                dir={sortDir}
                onClick={() => onSort('price')}
                align="right"
              />
            </th>
            <th className="px-3 py-2.5 text-right">
              <SortButton
                label={t('marketsScreen.change24h')}
                active={sortKey === 'changePct'}
                dir={sortDir}
                onClick={() => onSort('changePct')}
                align="right"
              />
            </th>
            {showCap && (
              <th className="px-3 py-2.5 text-right">
                <SortButton
                  label={capLabel ?? t('marketsScreen.marketCap')}
                  active={sortKey === 'marketCap'}
                  dir={sortDir}
                  onClick={() => onSort('marketCap')}
                  align="right"
                />
              </th>
            )}
            <th className="px-3 py-2.5 text-right">
              <SortButton
                label={t('marketsScreen.volume')}
                active={sortKey === 'volume'}
                dir={sortDir}
                onClick={() => onSort('volume')}
                align="right"
              />
            </th>
            {showPe && (
              <th className="px-3 py-2.5 text-right">
                <SortButton
                  label={t('marketsScreen.pe')}
                  active={sortKey === 'peRatio'}
                  dir={sortDir}
                  onClick={() => onSort('peRatio')}
                  align="right"
                />
              </th>
            )}
            <th className="px-3 py-2.5 text-right text-[11px] font-medium uppercase tracking-wider text-ink-500">
              52 нед
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.symbol}
              className="markets-row border-b border-ink-800/70 transition hover:bg-ink-850/60"
            >
              <td className="px-3 py-3">
                <div className="flex items-center gap-2">
                  <WatchlistButton
                    symbol={row.symbol}
                    kind={kind}
                    onToggle={onToggleWatch}
                    addLabel={addWatchLabel}
                    removeLabel={removeWatchLabel}
                  />
                  <div className="min-w-0">
                    <p className="font-semibold text-ink-100">{row.symbol}</p>
                    <p className="truncate text-xs text-ink-500">{row.name}</p>
                  </div>
                </div>
              </td>
              <td className="px-3 py-3 text-right tabular-nums text-ink-100">
                {formatPrice(row.price)}
              </td>
              <td className={`px-3 py-3 text-right tabular-nums ${changeClass(row.changePct)}`}>
                {row.changePct == null ? '—' : formatPct(row.changePct)}
              </td>
              {showCap && (
                <td className="px-3 py-3 text-right tabular-nums text-ink-200">
                  {formatCompactUsd(row.marketCap)}
                </td>
              )}
              <td className="px-3 py-3 text-right tabular-nums text-ink-400">
                {formatCompactCount(row.volume)}
              </td>
              {showPe && (
                <td className="px-3 py-3 text-right tabular-nums text-ink-400">
                  {row.peRatio == null
                    ? '—'
                    : row.peRatio.toLocaleString('ru-RU', { maximumFractionDigits: 1 })}
                </td>
              )}
              <td className="px-3 py-3 text-right tabular-nums text-xs text-ink-500">
                {row.fiftyTwoWeekLow == null || row.fiftyTwoWeekHigh == null
                  ? '—'
                  : `${formatPrice(row.fiftyTwoWeekLow)} – ${formatPrice(row.fiftyTwoWeekHigh)}`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function filterQuoteRows(rows: StockMarketRow[], query: string): StockMarketRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter(
    (row) => row.symbol.toLowerCase().includes(q) || row.name.toLowerCase().includes(q),
  );
}

export default function MarketsView() {
  const { t } = usePreferences();
  const [tab, setTab] = useState<MarketSection>('crypto');
  const [query, setQuery] = useState('');
  const [cryptoSortKey, setCryptoSortKey] = useState<CryptoSortKey>('rank');
  const [cryptoSortDir, setCryptoSortDir] = useState<SortDir>('asc');
  const [quoteSortKey, setQuoteSortKey] = useState<QuoteSortKey>('marketCap');
  const [quoteSortDir, setQuoteSortDir] = useState<SortDir>('desc');
  const [refreshing, setRefreshing] = useState(false);
  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>(() => loadMarketsWatchlist());

  useEffect(() => {
    const syncWatchlist = () => setWatchlist(loadMarketsWatchlist());
    window.addEventListener('markets-watchlist-changed', syncWatchlist);
    return () => window.removeEventListener('markets-watchlist-changed', syncWatchlist);
  }, []);

  const tabs = useMemo(
    () =>
      [
        { id: 'favorites' as const, label: t('marketsScreen.tabFavorites') },
        { id: 'crypto' as const, label: t('marketsScreen.tabCrypto') },
        { id: 'stocks' as const, label: t('marketsScreen.tabStocks') },
        { id: 'etf' as const, label: t('marketsScreen.tabEtf') },
        { id: 'indices' as const, label: t('marketsScreen.tabIndices') },
      ] satisfies { id: MarketSection; label: string }[],
    [t],
  );

  const tabSubtitles = useMemo(
    (): Record<MarketSection, string> => ({
      favorites: t('marketsScreen.subFavorites'),
      crypto: t('marketsScreen.subCrypto'),
      stocks: t('marketsScreen.subStocks'),
      etf: t('marketsScreen.subEtf'),
      indices: t('marketsScreen.subIndices'),
    }),
    [t],
  );

  const watchlistHasCrypto = watchlist.some((entry) => entry.kind === 'crypto');
  const watchlistHasQuotes = watchlist.some((entry) => entry.kind !== 'crypto');

  function handleToggleWatch(symbol: string, kind: WatchlistEntry['kind']) {
    setWatchlist(toggleWatchlistSymbol(symbol, kind));
  }

  const crypto = useCryptoMarkets(tab === 'crypto' || (tab === 'favorites' && watchlistHasCrypto));
  const markets = useStockMarkets(
    tab === 'stocks' ||
      tab === 'etf' ||
      tab === 'indices' ||
      (tab === 'favorites' && watchlistHasQuotes),
  );
  const nyseClock = getMarketClockState(
    new Date(),
    MARKET_CLOCKS.find((m) => m.id === 'nyse')!,
  );

  const tabRows = useMemo((): Array<CryptoMarketRow | StockMarketRow> => {
    switch (tab) {
      case 'favorites':
        return [
          ...pickWatchlistCrypto(crypto.rows, watchlist),
          ...pickWatchlistQuotes(markets.stocks, watchlist, 'stock'),
          ...pickWatchlistQuotes(markets.etf, watchlist, 'etf'),
          ...pickWatchlistQuotes(markets.indices, watchlist, 'index'),
        ];
      case 'crypto':
        return crypto.rows;
      case 'stocks':
        return markets.stocks;
      case 'etf':
        return markets.etf;
      case 'indices':
        return markets.indices;
    }
  }, [tab, crypto.rows, markets.stocks, markets.etf, markets.indices, watchlist]);

  const isLoading =
    tab === 'favorites'
      ? (watchlistHasCrypto && crypto.loading) || (watchlistHasQuotes && markets.loading)
      : tab === 'crypto'
        ? crypto.loading
        : markets.loading;
  const activeError =
    tab === 'favorites'
      ? watchlist.length === 0
        ? null
        : !watchlistHasCrypto
          ? markets.error
          : !watchlistHasQuotes
            ? crypto.error
            : crypto.error && markets.error
              ? crypto.error
              : null
      : tab === 'crypto'
        ? crypto.error
        : markets.error;
  const displayUpdatedAt = useMemo(() => {
    if (tab === 'crypto') return crypto.updatedAt;
    if (tab === 'favorites') {
      const dates = [crypto.updatedAt, markets.updatedAt].filter(
        (value): value is Date => value != null,
      );
      if (dates.length === 0) return null;
      return dates.reduce((latest, value) => (value > latest ? value : latest));
    }
    return markets.updatedAt;
  }, [tab, crypto.updatedAt, markets.updatedAt]);

  const filteredCrypto = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = q
      ? crypto.rows.filter(
          (row) => row.symbol.toLowerCase().includes(q) || row.name.toLowerCase().includes(q),
        )
      : crypto.rows;
    return sortRows(base, cryptoSortKey, cryptoSortDir);
  }, [crypto.rows, query, cryptoSortKey, cryptoSortDir]);

  const filteredStocks = useMemo(
    () => sortRows(filterQuoteRows(markets.stocks, query), quoteSortKey, quoteSortDir),
    [markets.stocks, query, quoteSortKey, quoteSortDir],
  );

  const filteredEtf = useMemo(
    () => sortRows(filterQuoteRows(markets.etf, query), quoteSortKey, quoteSortDir),
    [markets.etf, query, quoteSortKey, quoteSortDir],
  );

  const filteredIndices = useMemo(
    () => sortRows(filterQuoteRows(markets.indices, query), quoteSortKey, quoteSortDir),
    [markets.indices, query, quoteSortKey, quoteSortDir],
  );

  const favoriteCrypto = useMemo(
    () =>
      sortRows(
        filterCryptoRows(pickWatchlistCrypto(crypto.rows, watchlist), query),
        cryptoSortKey,
        cryptoSortDir,
      ),
    [crypto.rows, watchlist, query, cryptoSortKey, cryptoSortDir],
  );

  const favoriteStocks = useMemo(
    () =>
      sortRows(
        filterQuoteRows(pickWatchlistQuotes(markets.stocks, watchlist, 'stock'), query),
        quoteSortKey,
        quoteSortDir,
      ),
    [markets.stocks, watchlist, query, quoteSortKey, quoteSortDir],
  );

  const favoriteEtf = useMemo(
    () =>
      sortRows(
        filterQuoteRows(pickWatchlistQuotes(markets.etf, watchlist, 'etf'), query),
        quoteSortKey,
        quoteSortDir,
      ),
    [markets.etf, watchlist, query, quoteSortKey, quoteSortDir],
  );

  const favoriteIndices = useMemo(
    () =>
      sortRows(
        filterQuoteRows(pickWatchlistQuotes(markets.indices, watchlist, 'index'), query),
        quoteSortKey,
        quoteSortDir,
      ),
    [markets.indices, watchlist, query, quoteSortKey, quoteSortDir],
  );

  const visibleRows =
    tab === 'favorites'
      ? [...favoriteCrypto, ...favoriteStocks, ...favoriteEtf, ...favoriteIndices]
      : tab === 'crypto'
        ? filteredCrypto
        : tab === 'stocks'
          ? filteredStocks
          : tab === 'etf'
            ? filteredEtf
            : filteredIndices;

  const leaders = useMemo(() => {
    const withChange = tabRows
      .map((row) => ({
        symbol: row.symbol,
        change:
          tab === 'crypto' || (tab === 'favorites' && 'changePct24h' in row)
            ? (row as CryptoMarketRow).changePct24h
            : (row as StockMarketRow).changePct,
      }))
      .filter((row) => row.change != null && Number.isFinite(row.change));

    if (withChange.length === 0) return { top: null, bottom: null };
    const sorted = [...withChange].sort((a, b) => (b.change ?? 0) - (a.change ?? 0));
    return { top: sorted[0], bottom: sorted[sorted.length - 1] };
  }, [tab, tabRows]);

  const totalMarketCap = useMemo(() => {
    if (tab === 'indices') return null;
    const caps = tabRows
      .map((row) => row.marketCap)
      .filter((value): value is number => value != null && value > 0);
    if (caps.length === 0) return null;
    return caps.reduce((sum, value) => sum + value, 0);
  }, [tab, tabRows]);

  function toggleQuoteSort(key: QuoteSortKey) {
    if (quoteSortKey === key) {
      setQuoteSortDir((dir) => (dir === 'asc' ? 'desc' : 'asc'));
      return;
    }
    setQuoteSortKey(key);
    setQuoteSortDir(key === 'symbol' ? 'asc' : 'desc');
  }

  function toggleCryptoSort(key: CryptoSortKey) {
    if (cryptoSortKey === key) {
      setCryptoSortDir((dir) => (dir === 'asc' ? 'desc' : 'asc'));
      return;
    }
    setCryptoSortKey(key);
    setCryptoSortDir(key === 'symbol' || key === 'rank' ? 'asc' : 'desc');
  }

  async function handleRefresh() {
    setRefreshing(true);
    try {
      if (tab === 'crypto') {
        await crypto.refresh();
      } else if (tab === 'favorites') {
        const tasks: Promise<unknown>[] = [];
        if (watchlistHasCrypto) tasks.push(crypto.refresh());
        if (watchlistHasQuotes) tasks.push(markets.refresh());
        await Promise.all(tasks);
      } else {
        await markets.refresh();
      }
    } finally {
      setRefreshing(false);
    }
  }

  const tableProps = {
    onToggleWatch: handleToggleWatch,
    addWatchLabel: t('marketsScreen.addWatch'),
    removeWatchLabel: t('marketsScreen.removeWatch'),
    t,
  };

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-ink-800 bg-ink-900 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/10 text-accent">
              <BarChart3 size={18} />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-ink-100">Обзор рынков</h2>
              <p className="app-hint">
                {tabSubtitles[tab]}
                {displayUpdatedAt && !isLoading && (
                  <>
                    {' '}
                    · обновлено{' '}
                    {displayUpdatedAt.toLocaleTimeString('ru-RU', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </>
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {tab === 'favorites' && watchlist.length > 0 && (
              <button
                type="button"
                onClick={() => openWatchlistInMultiCharts(watchlist)}
                className="fluent-focus rounded-lg border border-accent/30 bg-accent/5 px-3 py-1.5 text-xs font-medium text-accent transition hover:bg-accent/10"
              >
                {t('marketsScreen.openInCharts')}
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={isLoading || refreshing}
              className="fluent-focus flex items-center gap-1.5 rounded-lg border border-ink-700 px-3 py-1.5 text-xs text-ink-300 transition hover:bg-ink-800 disabled:opacity-50"
            >
              <RefreshCw size={14} className={isLoading || refreshing ? 'animate-spin' : ''} />
              {t('marketsScreen.refresh')}
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setQuery('');
                if (item.id === 'favorites') {
                  return;
                }
                if (item.id === 'indices') {
                  setQuoteSortKey('symbol');
                  setQuoteSortDir('asc');
                } else if (item.id !== 'crypto') {
                  setQuoteSortKey(item.id === 'etf' ? 'volume' : 'marketCap');
                  setQuoteSortDir('desc');
                }
              }}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                tab === item.id
                  ? item.id === 'favorites'
                    ? 'bg-yellow-400/15 text-yellow-400'
                    : 'bg-accent/15 text-accent'
                  : 'text-ink-400 hover:bg-ink-850 hover:text-ink-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-ink-800 bg-ink-900 p-4">
          <div className="flex items-center gap-2 text-ink-500">
            <BarChart3 size={14} />
            <span className="text-[11px] uppercase tracking-wider">Инструментов</span>
          </div>
          <p className="mt-2 text-2xl font-semibold text-ink-100">{visibleRows.length}</p>
          <p className="mt-0.5 app-hint">
            {tab === 'favorites'
              ? 'в избранном'
              : tab === 'crypto'
                ? 'круглосуточно'
                : tab === 'indices'
                  ? 'индексы мировых рынков'
                  : nyseClock.isOpen != null
                    ? nyseClock.isOpen
                      ? 'NYSE открыта'
                      : 'NYSE закрыта'
                    : 'биржевые сессии'}
          </p>
        </div>

        <div className="rounded-xl border border-ink-800 bg-ink-900 p-4">
          <div className="flex items-center gap-2 text-ink-500">
            <TrendingUp size={14} />
            <span className="text-[11px] uppercase tracking-wider">
              {tab === 'etf' ? 'Сумм. AUM' : 'Сумм. капитализация'}
            </span>
          </div>
          <p className="mt-2 text-2xl font-semibold text-accent">
            {totalMarketCap == null ? '—' : formatCompactUsd(totalMarketCap)}
          </p>
          <p className="mt-0.5 app-hint">
            {tab === 'favorites'
              ? 'по избранным инструментам'
              : tab === 'indices'
                ? 'у индексов нет капитализации'
                : 'по отображаемому списку'}
          </p>
        </div>

        <div className="rounded-xl border border-ink-800 bg-ink-900 p-4">
          <div className="flex items-center gap-2 text-ink-500">
            {leaders.top && (leaders.top.change ?? 0) >= 0 ? (
              <TrendingUp size={14} />
            ) : (
              <TrendingDown size={14} />
            )}
            <span className="text-[11px] uppercase tracking-wider">
              {t('marketsScreen.leaders')}
            </span>
          </div>
          <p className="mt-2 text-sm font-semibold text-ink-100">
            {leaders.top ? (
              <>
                <span className="text-success">{leaders.top.symbol}</span>
                {leaders.bottom && leaders.bottom.symbol !== leaders.top.symbol && (
                  <>
                    {' '}
                    / <span className="text-danger">{leaders.bottom.symbol}</span>
                  </>
                )}
              </>
            ) : (
              '—'
            )}
          </p>
          <p className="mt-0.5 app-hint">
            {leaders.top?.change != null
              ? formatPct(leaders.top.change)
              : 'нет данных по изменению'}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[12rem] flex-1">
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-500"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('marketsScreen.search')}
            className="w-full rounded-lg border border-ink-700 bg-ink-850 py-2 pl-9 pr-3 text-sm text-ink-100 outline-none focus:border-accent"
          />
        </div>
      </div>

      {tab !== 'favorites' && (
        <section className="rounded-xl border border-ink-800 bg-ink-900 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="app-section-label">{t('marketsScreen.watchlist')}</h3>
            {watchlist.length > 0 && (
              <button
                type="button"
                onClick={() => openWatchlistInMultiCharts(watchlist)}
                className="fluent-focus rounded-lg border border-accent/30 bg-accent/5 px-3 py-1.5 text-xs font-medium text-accent transition hover:bg-accent/10"
              >
                {t('marketsScreen.openInCharts')}
              </button>
            )}
          </div>
          {watchlist.length === 0 ? (
            <p className="mt-2 app-hint">{t('marketsScreen.watchlistEmpty')}</p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {watchlist.map((entry) => (
                <button
                  key={`${entry.kind}:${entry.symbol}`}
                  type="button"
                  onClick={() => handleToggleWatch(entry.symbol, entry.kind)}
                  title={t('marketsScreen.removeWatch')}
                  className="fluent-focus inline-flex items-center gap-1.5 rounded-full border border-ink-700 bg-ink-850 px-2.5 py-1 text-xs font-medium text-ink-200 transition hover:border-accent/30 hover:text-accent"
                >
                  <Star size={12} className="fill-accent text-accent" />
                  {entry.symbol}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {activeError && visibleRows.length === 0 && !isLoading && (
        <div className="rounded-xl border border-danger/20 bg-danger/5 px-4 py-3 text-sm text-danger">
          {activeError}
        </div>
      )}

      {isLoading && visibleRows.length === 0 && (tab !== 'favorites' || watchlist.length > 0) ? (
        <div className="flex items-center justify-center gap-2 py-16 app-hint-sm">
          <Loader2 size={18} className="animate-spin text-accent" />
          {t('marketsScreen.loading')}
        </div>
      ) : tab === 'favorites' && watchlist.length === 0 ? (
        <div className="rounded-xl border border-ink-800 bg-ink-900 py-12 text-center app-hint-sm">
          {t('marketsScreen.watchlistEmpty')}
        </div>
      ) : visibleRows.length === 0 ? (
        <div className="rounded-xl border border-ink-800 bg-ink-900 py-12 text-center app-hint-sm">
          Ничего не найдено
        </div>
      ) : tab === 'favorites' ? (
        <div className="space-y-6">
          {favoriteCrypto.length > 0 && (
            <div className="space-y-2">
              <h3 className="app-section-label">{t('marketsScreen.tabCrypto')}</h3>
              <CryptoTable
                rows={favoriteCrypto}
                sortKey={cryptoSortKey}
                sortDir={cryptoSortDir}
                onSort={toggleCryptoSort}
                kind="crypto"
                {...tableProps}
              />
            </div>
          )}
          {favoriteStocks.length > 0 && (
            <div className="space-y-2">
              <h3 className="app-section-label">{t('marketsScreen.tabStocks')}</h3>
              <QuoteTable
                rows={favoriteStocks}
                sortKey={quoteSortKey}
                sortDir={quoteSortDir}
                onSort={toggleQuoteSort}
                showPe
                kind="stock"
                {...tableProps}
              />
            </div>
          )}
          {favoriteEtf.length > 0 && (
            <div className="space-y-2">
              <h3 className="app-section-label">{t('marketsScreen.tabEtf')}</h3>
              <QuoteTable
                rows={favoriteEtf}
                sortKey={quoteSortKey}
                sortDir={quoteSortDir}
                onSort={toggleQuoteSort}
                capLabel="AUM"
                kind="etf"
                {...tableProps}
              />
            </div>
          )}
          {favoriteIndices.length > 0 && (
            <div className="space-y-2">
              <h3 className="app-section-label">{t('marketsScreen.tabIndices')}</h3>
              <QuoteTable
                rows={favoriteIndices}
                sortKey={quoteSortKey}
                sortDir={quoteSortDir}
                onSort={toggleQuoteSort}
                showCap={false}
                kind="index"
                {...tableProps}
              />
            </div>
          )}
        </div>
      ) : tab === 'crypto' ? (
        <CryptoTable
          rows={filteredCrypto}
          sortKey={cryptoSortKey}
          sortDir={cryptoSortDir}
          onSort={toggleCryptoSort}
          kind="crypto"
          {...tableProps}
        />
      ) : tab === 'stocks' ? (
        <QuoteTable
          rows={filteredStocks}
          sortKey={quoteSortKey}
          sortDir={quoteSortDir}
          onSort={toggleQuoteSort}
          showPe
          kind="stock"
          {...tableProps}
        />
      ) : tab === 'etf' ? (
        <QuoteTable
          rows={filteredEtf}
          sortKey={quoteSortKey}
          sortDir={quoteSortDir}
          onSort={toggleQuoteSort}
          capLabel="AUM"
          kind="etf"
          {...tableProps}
        />
      ) : (
        <QuoteTable
          rows={filteredIndices}
          sortKey={quoteSortKey}
          sortDir={quoteSortDir}
          onSort={toggleQuoteSort}
          showCap={false}
          kind="index"
          {...tableProps}
        />
      )}
    </div>
  );
}

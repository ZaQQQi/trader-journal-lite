import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pencil,
  Trash2,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Filter,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import {
  type Trade,
  type Market,
  type InstrumentType,
  MARKET_LABELS,
  isTradeClosed,
  isTradeOpen,
  isPerpTrade,
  isSpotTrade,
  getTradePnl,
  formatMoney,
} from '@/types';
import { formatVenueDisplay } from '@/exchangePrices';
import { buildPositionMetaMap } from '@/dexPositionMeta';
import type { HlWalletPosition } from '@/hyperliquidApi';
import type { AsterWalletPosition } from '@/asterApi';
import {
  buildStableTradeRows,
  fundingColor,
  formatFundingLabel,
  formatLiqLabel,
  type TradeRowData,
} from '@/tradeTableRowModel';
import { useMediaQuery } from '@/useMediaQuery';
import { usePreferences } from '@/PreferencesContext';
import { useVirtualListWindow, VIRTUAL_LIST_THRESHOLD } from '@/useVirtualListWindow';
import type { MessageKey } from '@/i18n';
import TradeAttachmentThumbs from '@/TradeAttachmentThumbs';
import { loadAsterConnectedUserAddress } from '@/asterSync';
import { loadHyperliquidSyncWallets } from '@/hyperliquidSyncWallets';
import { loadMyWalletsLocal } from '@/myWalletStorage';
import {
  WALLET_FILTER_ALL,
  WALLET_FILTER_NONE,
  applyTradeTableSelectionFilters,
  countTradesByStatus,
  filterTradesByWallet,
  formatTradeWalletLabel,
  formatTradeWalletLabelForTrade,
  listTradeWalletFilterOptions,
  loadTradeTableWalletFilter,
  sanitizeWalletFilter,
  saveTradeTableWalletFilter,
  sumTradesPnl,
  type TradeTableSelectionFilters,
  type TradeWalletResolveContext,
} from '@/tradeTableWalletFilter';
import { tradeFees, tradeFunding } from '@/tradeFeeFunding';
import {
  filterTradesByPeriod,
  readJournalPeriodSelection,
  resolveJournalPeriodRange,
  writeJournalPeriodSelection,
  type JournalPeriodPreset,
  type JournalPeriodRange,
  type JournalPeriodSelection,
} from '@/journalPeriodFilter';

const FEE_FUNDING_COLS_KEY = 'tj-trade-table-fee-funding-cols';

function readShowFeeFundingCols(): boolean {
  try {
    const v = localStorage.getItem(FEE_FUNDING_COLS_KEY);
    if (v == null) return true;
    return v === '1';
  } catch {
    return true;
  }
}

function writeShowFeeFundingCols(show: boolean): void {
  try {
    localStorage.setItem(FEE_FUNDING_COLS_KEY, show ? '1' : '0');
  } catch {
    /* ignore */
  }
}

type Translate = (key: MessageKey, params?: Record<string, string | number>) => string;

export type TradeTableSelectionChange = {
  filters: TradeTableSelectionFilters;
  /** null when «Все · Кошелёк». */
  walletLabel: string | null;
  /** Trades scoped by selection filters + period (no open/closed tab). */
  selectionTrades: Trade[];
  period: JournalPeriodSelection;
  periodRange: JournalPeriodRange;
};

type Props = {
  trades: Trade[];
  prices: Map<string, number>;
  hlPositionMeta: HlWalletPosition[];
  asterPositionMeta: AsterWalletPosition[];
  onEdit?: (trade: Trade) => void;
  onDelete?: (id: string) => void;
  onClearClosed?: () => void;
  statusFilter: TradeStatusFilter;
  onStatusFilterChange: (filter: TradeStatusFilter) => void;
  onSelectionChange?: (change: TradeTableSelectionChange) => void;
  readOnly?: boolean;
};

type SortKey = 'entryDate' | 'exitDate' | 'pnl' | 'asset' | 'venue' | 'market' | 'wallet';
type SortDir = 'asc' | 'desc';
export type TradeStatusFilter = 'all' | 'open' | 'closed';
type InstrumentFilter = 'all' | InstrumentType;
type ListViewMode = 'pages' | 'full';

const PAGE_SIZE = 25;

/** Fixed-width filter selects so long wallet labels do not reflow the toolbar. */
const FILTER_SELECT =
  'trade-table-filter-select rounded-lg border border-ink-700 bg-ink-850 px-2.5 py-1.5 text-sm text-ink-200 outline-none transition focus:border-accent';
const FILTER_SELECT_SM =
  'trade-table-filter-select trade-table-filter-select--sm rounded-lg border border-ink-700 bg-ink-850 px-2.5 py-1.5 text-xs font-medium text-ink-200 outline-none transition focus:border-accent';
const FILTER_SELECT_WALLET =
  'trade-table-filter-select trade-table-filter-select--wallet rounded-lg border border-ink-700 bg-ink-850 px-2.5 py-1.5 text-sm text-ink-200 outline-none transition focus:border-accent';

/**
 * Desktop table columns including Wallet (+ optional fee/funding + actions).
 * Position meta adds Liq; Funding from meta only when Fee/Funding cols are off
 * (avoid a second Funding column when showFeeFunding is on).
 */
function tradeTableColSpan(showPositionMeta: boolean, showFeeFunding: boolean): number {
  const base = 10;
  const feeFundingCols = showFeeFunding ? 2 : 0;
  const metaCols = showPositionMeta ? (showFeeFunding ? 1 : 2) : 0;
  return base + feeFundingCols + metaCols;
}

function JournalPagination({
  page,
  pageCount,
  total,
  rangeStart,
  rangeEnd,
  paged,
  onPageChange,
  t,
}: {
  page: number;
  pageCount: number;
  total: number;
  rangeStart: number;
  rangeEnd: number;
  paged: boolean;
  onPageChange: (page: number) => void;
  t: Translate;
}) {
  if (total === 0) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-800 px-3 py-2.5">
      <span className="text-xs text-ink-500">
        {paged ? `${rangeStart}–${rangeEnd} / ${total}` : `${t('tradeTable.all')}: ${total}`}
      </span>
      {paged && pageCount > 1 && (
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            className="rounded-lg p-1.5 text-ink-400 transition hover:bg-ink-800 hover:text-ink-200 disabled:cursor-not-allowed disabled:opacity-40"
            aria-label={t('tradeTable.prevPage')}
          >
            <ChevronLeft size={16} />
          </button>
          {Array.from({ length: pageCount }, (_, index) => index + 1).map((pageNumber) => (
            <button
              key={pageNumber}
              type="button"
              onClick={() => onPageChange(pageNumber)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                pageNumber === page
                  ? 'bg-accent/15 text-accent'
                  : 'text-ink-400 hover:bg-ink-800 hover:text-ink-200'
              }`}
            >
              {t('tradeTable.pages')} {pageNumber}
            </button>
          ))}
          <button
            type="button"
            disabled={page >= pageCount}
            onClick={() => onPageChange(page + 1)}
            className="rounded-lg p-1.5 text-ink-400 transition hover:bg-ink-800 hover:text-ink-200 disabled:cursor-not-allowed disabled:opacity-40"
            aria-label={t('tradeTable.nextPage')}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      )}
    </div>
  );
}

function SortIcon({ active, dir }: { active: boolean; dir: SortDir }) {
  if (!active) return <ArrowUpDown size={13} className="text-ink-600" />;
  return dir === 'asc' ? (
    <ArrowUp size={13} className="text-accent" />
  ) : (
    <ArrowDown size={13} className="text-accent" />
  );
}

function PositionMetaCells({
  row,
  t,
  showFundingCol,
}: {
  row: TradeRowData;
  t: Translate;
  /** When false, Liq-only (Funding already shown via Fee/Funding cols). */
  showFundingCol: boolean;
}) {
  const show = row.open && row.perp;
  const meta = row.posMeta;
  const liqCell =
    !show || !meta ? (
      <td className="px-3 py-3 text-right text-sm text-ink-600">—</td>
    ) : (
      <td className="px-3 py-3 text-right text-sm text-ink-300">
        {meta.liquidationPrice != null ? (
          <span className="text-warning">{formatLiqLabel(meta)}</span>
        ) : (
          <span className="text-ink-600">{t('positions.cross')}</span>
        )}
      </td>
    );
  if (!showFundingCol) return liqCell;
  if (!show || !meta) {
    return (
      <>
        {liqCell}
        <td className="px-3 py-3 text-right text-sm text-ink-600">—</td>
      </>
    );
  }
  return (
    <>
      {liqCell}
      <td
        className={`px-3 py-3 text-right text-sm font-medium ${fundingColor(meta.fundingSinceOpen)}`}
      >
        {formatFundingLabel(meta.fundingSinceOpen)}
      </td>
    </>
  );
}

function SideBadge({ label, t }: { label: 'Long' | 'Short'; t: Translate }) {
  const isShort = label === 'Short';
  return (
    <span
      className={`trade-side-badge ${isShort ? 'trade-side-badge--short text-danger' : 'trade-side-badge--long text-success'} text-xs font-bold`}
    >
      {isShort ? t('tradeTable.short') : t('tradeTable.long')}
    </span>
  );
}

type DesktopRowProps = {
  row: TradeRowData;
  walletLabel: string;
  showPositionMeta: boolean;
  showFeeFunding: boolean;
  readOnly: boolean;
  onEdit?: (trade: Trade) => void;
  onDelete?: (id: string) => void;
  t: Translate;
};

const DesktopTradeRow = memo(function DesktopTradeRow({
  row,
  walletLabel,
  showPositionMeta,
  showFeeFunding,
  readOnly,
  onEdit,
  onDelete,
  t,
}: DesktopRowProps) {
  const { trade } = row;
  const fees = tradeFees(trade);
  const funding = tradeFunding(trade);

  return (
    <tr
      className="journal-row border-b border-ink-850 hover:bg-ink-850"
      data-testid={`trade-row-${trade.asset}`}
    >
      <td className="px-3 py-3">
        <div className="flex flex-col gap-1.5">
          <span className={`text-[10px] font-medium ${row.marketClass}`}>{row.marketLabel}</span>
          <span
            className={`inline-flex w-fit items-center rounded-md px-2 py-0.5 text-[10px] font-medium ${
              row.closed ? 'bg-ink-800 text-ink-400' : 'bg-accent/10 text-accent'
            }`}
          >
            {row.closed ? t('tradeTable.statusClosed') : t('tradeTable.statusOpen')}
          </span>
        </div>
      </td>
      <td className="min-w-0 max-w-[16rem] px-3 py-3 text-sm font-medium text-ink-100">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="truncate">{trade.asset}</span>
          {row.instrumentBadge && (
            <span
              className={`rounded px-1 py-0.5 text-[10px] font-medium ${row.instrumentBadgeClass}`}
            >
              {row.instrumentBadge}
            </span>
          )}
          {row.leverageLabel && (
            <span className="rounded bg-ink-800 px-1.5 py-0.5 text-[10px] font-medium text-ink-300">
              {row.leverageLabel}
            </span>
          )}
          {row.legCount > 1 && (
            <span
              className="rounded bg-ink-800 px-1.5 py-0.5 text-[10px] font-medium text-ink-400"
              title={t('tradeTable.averaged')}
            >
              ×{row.legCount}
            </span>
          )}
          {row.sideBadge && <SideBadge label={row.sideBadge} t={t} />}
        </div>
        <TradeAttachmentThumbs attachments={trade.attachments} className="mt-1.5" />
      </td>
      <td className="px-3 py-3 text-xs text-ink-400">
        {row.venue ? (
          <span className="inline-flex items-center gap-1.5 rounded-md bg-ink-800 px-2 py-1">
            {row.venueLabel}
          </span>
        ) : (
          <span className="text-ink-600">—</span>
        )}
      </td>
      <td className="truncate px-3 py-3 text-xs text-ink-400" title={walletLabel}>
        {walletLabel}
      </td>
      <td className="px-3 py-3 text-sm text-ink-300">
        <div>{row.entryDateLabel}</div>
        <div className="text-xs text-ink-600">{row.entryPriceLabel}</div>
      </td>
      <td className="px-3 py-3 text-sm text-ink-300">
        {row.exitBlock === 'closed' ? (
          <div>
            <div>{row.exitDateLabel}</div>
            <div className="text-xs text-ink-600">{row.exitPriceLabel}</div>
          </div>
        ) : row.exitBlock === 'live' ? (
          <div>
            <div className="text-accent">Live · {row.exitLiveExchange}</div>
            <div className="text-xs text-ink-600">{row.exitPriceLabel}</div>
          </div>
        ) : (
          <span className="text-ink-600">{t('tradeTable.exitOpen')}</span>
        )}
      </td>
      <td className="px-3 py-3 text-right text-sm text-ink-300">
        <div>{row.sizeLabel}</div>
      </td>
      <td className={`px-3 py-3 text-right text-sm font-semibold ${row.pnlColor}`}>
        {row.pnlLabel}
      </td>
      {showFeeFunding && (
        <>
          <td className="px-3 py-3 text-right text-sm text-danger tabular-nums">
            {fees > 0 ? formatMoney(fees) : '—'}
          </td>
          <td
            className={`px-3 py-3 text-right text-sm font-medium tabular-nums ${fundingColor(funding)}`}
          >
            {funding !== 0 ? formatFundingLabel(funding) : '—'}
          </td>
        </>
      )}
      {showPositionMeta && (
        <PositionMetaCells row={row} t={t} showFundingCol={!showFeeFunding} />
      )}
      <td className={`px-3 py-3 text-right text-sm ${row.pnlColor}`}>
        {row.closed || row.live ? (
          <div className="flex flex-col items-end">
            {row.live && <span className="mb-0.5 text-[10px] text-accent">live</span>}
            <span>{row.pnlPctLabel}</span>
          </div>
        ) : (
          '—'
        )}
      </td>
      {!readOnly && onEdit && onDelete && (
        <td className="px-3 py-3 text-right">
          <div className="flex justify-end gap-1">
            <button
              data-testid={`trade-edit-${trade.asset}`}
              onClick={() => onEdit(trade)}
              className="rounded-lg p-1.5 text-ink-500 hover:bg-ink-700 hover:text-ink-200"
            >
              <Pencil size={14} />
            </button>
            <button
              data-testid={`trade-delete-${trade.asset}`}
              onClick={() => onDelete(trade.id)}
              className="rounded-lg p-1.5 text-ink-500 hover:bg-ink-700 hover:text-danger"
            >
              <Trash2 size={14} />
            </button>
          </div>
        </td>
      )}
    </tr>
  );
});

const MobileTradeRow = memo(function MobileTradeRow({
  row,
  walletLabel,
  readOnly,
  onEdit,
  onDelete,
  t,
}: Omit<DesktopRowProps, 'showPositionMeta' | 'showFeeFunding'>) {
  const { trade } = row;
  const fees = tradeFees(trade);
  const funding = tradeFunding(trade);

  return (
    <div className="trade-table-mobile-row rounded-xl border border-ink-800 bg-ink-850 p-3.5 [content-visibility:auto] [contain-intrinsic-size:0_120px]">
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className={`text-[10px] font-medium ${row.marketClass}`}>{row.marketLabel}</span>
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                row.closed ? 'bg-ink-800 text-ink-400' : 'bg-accent/10 text-accent'
              }`}
            >
              {row.closed ? t('tradeTable.statusClosed') : t('tradeTable.statusOpen')}
            </span>
            <span className="text-sm font-semibold text-ink-100">{trade.asset}</span>
            {row.instrumentBadge && (
              <span
                className={`rounded px-1 py-0.5 text-[10px] font-medium ${row.instrumentBadgeClass}`}
              >
                {row.instrumentBadge}
              </span>
            )}
            {row.leverageLabel && (
              <span className="rounded bg-ink-800 px-1.5 py-0.5 text-[10px] font-medium text-ink-300">
                {row.leverageLabel}
              </span>
            )}
            {row.legCount > 1 && (
              <span className="rounded bg-ink-800 px-1.5 py-0.5 text-[10px] font-medium text-ink-400">
                ×{row.legCount}
              </span>
            )}
            {row.sideBadge && <SideBadge label={row.sideBadge} t={t} />}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {row.venue && (
              <span className="inline-flex items-center rounded-md bg-ink-800 px-1.5 py-0.5 text-[10px] text-ink-400">
                {row.venueLabel}
              </span>
            )}
            <span className="inline-flex items-center rounded-md bg-ink-800 px-1.5 py-0.5 text-[10px] text-ink-400">
              {walletLabel}
            </span>
          </div>
          <span className="ml-0 mt-1 block text-xs text-ink-600">
            {row.entryDateLabel} →{' '}
            {row.exitBlock === 'closed'
              ? row.exitDateLabel
              : row.exitBlock === 'live'
                ? `${row.exitPriceLabel} · ${row.exitLiveExchange}`
                : t('tradeTable.exitOpen')}
          </span>
        </div>
        {!readOnly && onEdit && onDelete && (
          <div className="flex gap-1">
            <button
              onClick={() => onEdit(trade)}
              className="rounded-lg p-1.5 text-ink-500 hover:text-ink-200"
            >
              <Pencil size={14} />
            </button>
            <button
              onClick={() => onDelete(trade.id)}
              className="rounded-lg p-1.5 text-ink-500 hover:text-danger"
            >
              <Trash2 size={14} />
            </button>
          </div>
        )}
      </div>
      <div className="mt-2.5 flex items-center justify-between">
        <span className="text-xs text-ink-500">
          {row.sizeLabel} · {row.entryPriceLabel}
        </span>
        <div className="text-right">
          {row.closed || row.live ? (
            <>
              <div className={`text-sm font-semibold ${row.pnlColor}`}>{row.pnlLabel}</div>
              <div className={`text-xs ${row.pnlColor}`}>
                {row.live ? 'live · ' : ''}
                {row.pnlPctLabel}
              </div>
            </>
          ) : (
            <span className="text-xs text-ink-600">{t('tradeTable.exitOpen')}</span>
          )}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-500">
        <span>
          {t('tradeTable.fee')}:{' '}
          <span className="text-danger">{fees > 0 ? formatMoney(fees) : '—'}</span>
        </span>
        <span>
          {t('tradeTable.funding')}:{' '}
          <span className={fundingColor(funding)}>
            {funding !== 0 ? formatFundingLabel(funding) : '—'}
          </span>
        </span>
      </div>
      {row.open && row.perp && row.posMeta && (
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
          <span className="text-ink-500">
            {t('wallets.liq')}:{' '}
            {row.posMeta.liquidationPrice != null ? (
              <span className="text-warning">{formatLiqLabel(row.posMeta)}</span>
            ) : (
              <span className="text-ink-400">{t('positions.cross')}</span>
            )}
          </span>
        </div>
      )}
      {row.note && <p className="mt-2 text-xs text-ink-500">{row.note}</p>}
      <TradeAttachmentThumbs attachments={trade.attachments} />
    </div>
  );
});

function compareExitDate(a: Trade, b: Trade): number {
  const aDate = a.exitDate ?? '';
  const bDate = b.exitDate ?? '';
  if (!aDate && !bDate) return 0;
  if (!aDate) return 1;
  if (!bDate) return -1;
  return aDate.localeCompare(bDate);
}

export default memo(function TradeTable({
  trades,
  prices,
  hlPositionMeta,
  asterPositionMeta,
  onEdit,
  onDelete,
  onClearClosed,
  statusFilter,
  onStatusFilterChange,
  onSelectionChange,
  readOnly = false,
}: Props) {
  const { t } = usePreferences();
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const [instrumentFilter, setInstrumentFilter] = useState<InstrumentFilter>('all');
  const [marketFilter, setMarketFilter] = useState<Market | ''>('');
  const [filter, setFilter] = useState('');
  const [venueFilter, setVenueFilter] = useState('');
  const [walletFilter, setWalletFilter] = useState<string>(() => loadTradeTableWalletFilter());
  const [sortKey, setSortKey] = useState<SortKey>('entryDate');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [page, setPage] = useState(1);
  const [listViewMode, setListViewMode] = useState<ListViewMode>('pages');
  const [showFeeFunding, setShowFeeFunding] = useState(readShowFeeFundingCols);
  const [period, setPeriod] = useState<JournalPeriodSelection>(readJournalPeriodSelection);
  const periodRange = useMemo(() => resolveJournalPeriodRange(period), [period]);

  const updatePeriod = useCallback((next: JournalPeriodSelection) => {
    setPeriod(next);
    writeJournalPeriodSelection(next);
  }, []);
  const rowCacheRef = useRef(new Map<string, TradeRowData>());
  const tableAnchorRef = useRef<HTMLDivElement>(null);

  const walletCtx = useMemo<TradeWalletResolveContext>(
    () => ({
      asterUserAddress: loadAsterConnectedUserAddress(),
      myWallets: loadMyWalletsLocal(),
      syncWallets: loadHyperliquidSyncWallets(),
    }),
    [trades],
  );

  const walletOptions = useMemo(
    () => listTradeWalletFilterOptions(trades, walletCtx, t('tradeTable.noWallet')),
    [trades, walletCtx, t],
  );

  const safeWalletFilter = useMemo(
    () => sanitizeWalletFilter(walletFilter, walletOptions),
    [walletFilter, walletOptions],
  );

  useEffect(() => {
    if (safeWalletFilter !== walletFilter) {
      setWalletFilter(safeWalletFilter);
    }
  }, [safeWalletFilter, walletFilter]);

  useEffect(() => {
    saveTradeTableWalletFilter(safeWalletFilter);
  }, [safeWalletFilter]);

  const selectionFilters = useMemo<TradeTableSelectionFilters>(
    () => ({
      walletFilter: safeWalletFilter,
      instrumentFilter,
      marketFilter,
      assetFilter: filter,
      venueFilter,
    }),
    [safeWalletFilter, instrumentFilter, marketFilter, filter, venueFilter],
  );

  const selectionTrades = useMemo(() => {
    const base = applyTradeTableSelectionFilters(trades, selectionFilters, walletCtx);
    return filterTradesByPeriod(base, periodRange);
  }, [trades, selectionFilters, walletCtx, periodRange]);

  const selectedWalletLabel = useMemo(() => {
    if (!safeWalletFilter || safeWalletFilter === WALLET_FILTER_ALL) return null;
    const opt = walletOptions.find((item) => item.value === safeWalletFilter);
    if (opt?.label) return opt.label;
    if (safeWalletFilter === WALLET_FILTER_NONE) return t('tradeTable.noWallet');
    return formatTradeWalletLabel(safeWalletFilter, '', walletCtx);
  }, [safeWalletFilter, walletOptions, walletCtx, t]);

  useEffect(() => {
    onSelectionChange?.({
      filters: selectionFilters,
      walletLabel: selectedWalletLabel,
      selectionTrades,
      period,
      periodRange,
    });
  }, [
    onSelectionChange,
    selectionFilters,
    selectedWalletLabel,
    selectionTrades,
    period,
    periodRange,
  ]);

  const walletScopedTrades = useMemo(
    () => filterTradesByWallet(trades, safeWalletFilter, walletCtx),
    [trades, safeWalletFilter, walletCtx],
  );

  const assets = useMemo(
    () => Array.from(new Set(walletScopedTrades.map((t) => t.asset))).sort(),
    [walletScopedTrades],
  );

  const venues = useMemo(
    () =>
      Array.from(
        new Set(walletScopedTrades.map((t) => t.venue || t.dex || '').filter(Boolean)),
      ).sort(),
    [walletScopedTrades],
  );

  const perpCount = useMemo(() => walletScopedTrades.filter(isPerpTrade).length, [walletScopedTrades]);
  const spotCount = useMemo(() => walletScopedTrades.filter(isSpotTrade).length, [walletScopedTrades]);
  const showInstrumentFilter = perpCount > 0 || spotCount > 0;

  const metaMap = useMemo(
    () => buildPositionMetaMap(trades, hlPositionMeta, asterPositionMeta),
    [trades, hlPositionMeta, asterPositionMeta],
  );

  const walletLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const trade of trades) {
      map.set(
        trade.id,
        formatTradeWalletLabelForTrade(trade, walletCtx, t('tradeTable.noWallet')),
      );
    }
    return map;
  }, [trades, walletCtx, t]);

  const filteredBase = useMemo(() => {
    let list = selectionTrades;
    if (statusFilter === 'open') list = list.filter(isTradeOpen);
    else if (statusFilter === 'closed') list = list.filter(isTradeClosed);

    if (sortKey !== 'pnl') {
      list = [...list].sort((a, b) => {
        let cmp = 0;
        if (sortKey === 'entryDate') cmp = a.entryDate.localeCompare(b.entryDate);
        else if (sortKey === 'exitDate') cmp = compareExitDate(a, b);
        else if (sortKey === 'asset') cmp = a.asset.localeCompare(b.asset);
        else if (sortKey === 'venue')
          cmp = (a.venue || a.dex || '').localeCompare(b.venue || b.dex || '');
        else if (sortKey === 'market') cmp = a.market.localeCompare(b.market);
        else if (sortKey === 'wallet') {
          const la = walletLabelById.get(a.id) ?? '';
          const lb = walletLabelById.get(b.id) ?? '';
          cmp = la.localeCompare(lb, 'ru');
        }
        return sortDir === 'asc' ? cmp : -cmp;
      });
    }

    return list;
  }, [selectionTrades, statusFilter, sortKey, sortDir, walletLabelById]);

  const filtered = useMemo(() => {
    if (sortKey !== 'pnl') return filteredBase;
    return [...filteredBase].sort((a, b) => {
      const cmp =
        getTradePnl(a, prices, {
          marginUsed: metaMap.get(a.id)?.marginUsed,
          unrealizedPnl: metaMap.get(a.id)?.unrealizedPnl,
        }).pnl -
        getTradePnl(b, prices, {
          marginUsed: metaMap.get(b.id)?.marginUsed,
          unrealizedPnl: metaMap.get(b.id)?.unrealizedPnl,
        }).pnl;
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [filteredBase, sortKey, sortDir, prices, metaMap]);

  const filteredPnlTotal = useMemo(
    () => sumTradesPnl(filtered, prices, metaMap),
    [filtered, prices, metaMap],
  );

  const rows = useMemo(
    () => buildStableTradeRows(filtered, prices, metaMap, rowCacheRef.current),
    [filtered, prices, metaMap],
  );

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pageStart = (safePage - 1) * PAGE_SIZE;
  const pageRows = rows.slice(pageStart, pageStart + PAGE_SIZE);
  const visibleRows = listViewMode === 'full' ? rows : pageRows;
  const virtualWindow = useVirtualListWindow({
    itemCount: visibleRows.length,
    enabled: listViewMode === 'full' && visibleRows.length >= VIRTUAL_LIST_THRESHOLD,
  });
  const renderedRows = virtualWindow.enabled
    ? visibleRows.slice(virtualWindow.startIndex, virtualWindow.endIndex)
    : visibleRows;
  const rangeStart = rows.length === 0 ? 0 : listViewMode === 'full' ? 1 : pageStart + 1;
  const rangeEnd =
    listViewMode === 'full' ? rows.length : Math.min(pageStart + PAGE_SIZE, rows.length);

  useEffect(() => {
    setPage(1);
  }, [
    statusFilter,
    instrumentFilter,
    marketFilter,
    filter,
    venueFilter,
    safeWalletFilter,
    sortKey,
    sortDir,
  ]);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  function scrollToTableTop() {
    tableAnchorRef.current?.scrollIntoView({ block: 'start' });
  }

  function goToPage(nextPage: number) {
    setPage(nextPage);
    scrollToTableTop();
  }

  function switchListViewMode(mode: ListViewMode) {
    setListViewMode(mode);
    scrollToTableTop();
  }

  const statusCounts = useMemo(() => countTradesByStatus(selectionTrades), [selectionTrades]);
  const openCount = statusCounts.open;
  const closedCount = statusCounts.closed;
  const allCount = statusCounts.all;
  const showPositionMeta = useMemo(
    () => walletScopedTrades.some((t) => isTradeOpen(t) && isPerpTrade(t)),
    [walletScopedTrades],
  );

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  }

  const thBase =
    'px-3 py-3 text-left text-xs font-medium text-ink-400 cursor-pointer select-none hover:text-ink-200';
  const colSpan = tradeTableColSpan(showPositionMeta, showFeeFunding);

  return (
    <div ref={tableAnchorRef} className="trade-table w-full min-w-0 rounded-xl border border-ink-800 bg-ink-900">
      <div className="trade-table-filters flex flex-wrap items-center gap-2 border-b border-ink-800 p-3">
        <Filter size={15} className="shrink-0 text-ink-500" />
        <div className="flex shrink-0 rounded-lg border border-ink-700 bg-ink-850 p-0.5">
          {(
            [
              ['open', `${t('tradeTable.open')} (${openCount})`],
              ['closed', `${t('tradeTable.closed')} (${closedCount})`],
              ['all', `${t('tradeTable.all')} (${allCount})`],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => onStatusFilterChange(value)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                statusFilter === value
                  ? 'bg-accent/15 text-accent'
                  : 'text-ink-400 hover:text-ink-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {showInstrumentFilter && (
          <div className="flex shrink-0 rounded-lg border border-ink-700 bg-ink-850 p-0.5">
            {(
              [
                ['all', `${t('tradeTable.perp')}+${t('tradeTable.spot')}`],
                ['perp', `${t('tradeTable.perp')} (${perpCount})`],
                ['spot', `${t('tradeTable.spot')} (${spotCount})`],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setInstrumentFilter(value)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  instrumentFilter === value
                    ? value === 'spot'
                      ? 'bg-violet-500/15 text-violet-400'
                      : value === 'perp'
                        ? 'bg-cyan-500/15 text-cyan-400'
                        : 'bg-accent/15 text-accent'
                    : 'text-ink-400 hover:text-ink-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <div className="flex shrink-0 rounded-lg border border-ink-700 bg-ink-850 p-0.5">
          {(
            [
              ['pages', t('tradeTable.pages')],
              ['full', t('tradeTable.full')],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => switchListViewMode(value)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                listViewMode === value
                  ? 'bg-accent/15 text-accent'
                  : 'text-ink-400 hover:text-ink-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <select
          value={marketFilter}
          onChange={(e) => setMarketFilter(e.target.value as Market | '')}
          className={FILTER_SELECT}
          title={
            marketFilter
              ? MARKET_LABELS[marketFilter as Market]
              : `${t('tradeTable.all')} · ${t('tradeTable.market')}`
          }
        >
          <option value="">
            {t('tradeTable.all')} · {t('tradeTable.market')}
          </option>
          {(['crypto', 'stocks', 'commodities'] as const).map((m) => (
            <option key={m} value={m}>
              {MARKET_LABELS[m]}
            </option>
          ))}
        </select>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className={FILTER_SELECT}
          title={filter || `${t('tradeTable.all')} · ${t('tradeTable.asset')}`}
        >
          <option value="">
            {t('tradeTable.all')} · {t('tradeTable.asset')}
          </option>
          {assets.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <select
          value={venueFilter}
          onChange={(e) => setVenueFilter(e.target.value)}
          className={FILTER_SELECT}
          title={
            venueFilter
              ? formatVenueDisplay(venueFilter)
              : `${t('tradeTable.all')} · ${t('tradeTable.venue')}`
          }
        >
          <option value="">
            {t('tradeTable.all')} · {t('tradeTable.venue')}
          </option>
          {venues.map((d) => (
            <option key={d} value={d}>
              {formatVenueDisplay(d)}
            </option>
          ))}
        </select>
        <select
          value={safeWalletFilter}
          onChange={(e) => setWalletFilter(e.target.value || WALLET_FILTER_ALL)}
          className={FILTER_SELECT_WALLET}
          data-testid="trade-wallet-filter"
          title={
            walletOptions.find((opt) => opt.value === safeWalletFilter)?.label ??
            `${t('tradeTable.all')} · ${t('tradeTable.wallet')}`
          }
        >
          <option value={WALLET_FILTER_ALL}>
            {t('tradeTable.all')} · {t('tradeTable.wallet')}
          </option>
          {walletOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        {statusFilter === 'closed' && closedCount > 0 && !readOnly && onClearClosed && (
          <button
            type="button"
            onClick={onClearClosed}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-danger/30 bg-danger/5 px-3 py-1.5 text-sm font-medium text-danger transition hover:bg-danger/10"
          >
            <Trash2 size={14} />
            {t('tradeTable.clearClosed')}
          </button>
        )}
        <label className="inline-flex shrink-0 items-center gap-1.5 text-xs text-ink-400">
          <span className="sr-only">{t('tradeTable.period')}</span>
          <select
            value={period.preset}
            onChange={(e) => {
              const preset = e.target.value as JournalPeriodPreset;
              updatePeriod({ ...period, preset });
            }}
            className={FILTER_SELECT_SM}
            data-testid="trade-period-filter"
            aria-label={t('tradeTable.period')}
          >
            <option value="24h">{t('tradeTable.period24h')}</option>
            <option value="7d">{t('tradeTable.period7d')}</option>
            <option value="30d">{t('tradeTable.period30d')}</option>
            <option value="all">{t('tradeTable.periodAll')}</option>
            <option value="custom">{t('tradeTable.periodCustom')}</option>
          </select>
        </label>
        {period.preset === 'custom' && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-400">
            <span>{t('tradeTable.periodFrom')}</span>
            <input
              type="date"
              value={period.customFrom ?? ''}
              onChange={(e) => updatePeriod({ ...period, preset: 'custom', customFrom: e.target.value })}
              className="rounded-lg border border-ink-700 bg-ink-850 px-2 py-1 text-xs text-ink-200 outline-none focus:border-accent"
              data-testid="trade-period-from"
            />
            <span>{t('tradeTable.periodTo')}</span>
            <input
              type="date"
              value={period.customTo ?? ''}
              onChange={(e) => updatePeriod({ ...period, preset: 'custom', customTo: e.target.value })}
              className="rounded-lg border border-ink-700 bg-ink-850 px-2 py-1 text-xs text-ink-200 outline-none focus:border-accent"
              data-testid="trade-period-to"
            />
          </div>
        )}
        <button
          type="button"
          onClick={() => {
            setShowFeeFunding((prev) => {
              const next = !prev;
              writeShowFeeFundingCols(next);
              return next;
            });
          }}
          className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
            showFeeFunding
              ? 'border-accent/40 bg-accent/10 text-accent'
              : 'border-ink-700 text-ink-400 hover:text-ink-200'
          }`}
          data-testid="trade-fee-funding-toggle"
        >
          {showFeeFunding ? t('tradeTable.hideFeeFunding') : t('tradeTable.showFeeFunding')}
        </button>
        <span className="ml-auto min-w-0 shrink text-xs text-ink-600">
          {t('tradeTable.tradesCount', { n: filtered.length })}
          {filtered.length > 0 &&
            t('tradeTable.tradesPnlTotal', {
              pnl: `${filteredPnlTotal > 0 ? '+' : ''}${formatMoney(filteredPnlTotal)}`,
            })}
          {listViewMode === 'pages' &&
            pageCount > 1 &&
            ` · ${t('tradeTable.pages')} ${safePage}/${pageCount}`}
          {listViewMode === 'full' && filtered.length > 0 && t('tradeTable.fullList')}
        </span>
      </div>

      {isDesktop ? (
        <div
          ref={virtualWindow.containerRef}
          className={`min-w-0 overflow-x-auto ${virtualWindow.enabled ? 'max-h-[560px] overflow-y-auto' : ''}`}
          onScroll={virtualWindow.enabled ? virtualWindow.onScroll : undefined}
        >
          <table className="w-full table-fixed">
            <colgroup>
              <col className="w-[7%]" />
              <col className="w-[16%]" />
              <col className="w-[9%]" />
              <col className="w-[11%]" />
              <col className="w-[10%]" />
              <col className="w-[10%]" />
              <col className="w-[7%]" />
              <col className="w-[9%]" />
              {showFeeFunding ? (
                <>
                  <col className="w-[7%]" />
                  <col className="w-[7%]" />
                </>
              ) : null}
              {showPositionMeta ? (
                <>
                  <col className="w-[7%]" />
                  {!showFeeFunding ? <col className="w-[7%]" /> : null}
                </>
              ) : null}
              <col className="w-[7%]" />
              {!readOnly ? <col className="w-[5%]" /> : null}
            </colgroup>
            <thead>
              <tr className="border-b border-ink-800">
                <th className={thBase} onClick={() => toggleSort('market')}>
                  <span className="inline-flex items-center gap-1">
                    {t('tradeTable.market')}{' '}
                    <SortIcon active={sortKey === 'market'} dir={sortDir} />
                  </span>
                </th>
                <th className={thBase} onClick={() => toggleSort('asset')}>
                  <span className="inline-flex items-center gap-1">
                    {t('tradeTable.asset')} <SortIcon active={sortKey === 'asset'} dir={sortDir} />
                  </span>
                </th>
                <th className={thBase} onClick={() => toggleSort('venue')}>
                  <span className="inline-flex items-center gap-1">
                    {t('tradeTable.venue')} <SortIcon active={sortKey === 'venue'} dir={sortDir} />
                  </span>
                </th>
                <th className={thBase} onClick={() => toggleSort('wallet')}>
                  <span className="inline-flex items-center gap-1">
                    {t('tradeTable.wallet')}{' '}
                    <SortIcon active={sortKey === 'wallet'} dir={sortDir} />
                  </span>
                </th>
                <th className={thBase} onClick={() => toggleSort('entryDate')}>
                  <span className="inline-flex items-center gap-1">
                    {t('tradeTable.entry')}{' '}
                    <SortIcon active={sortKey === 'entryDate'} dir={sortDir} />
                  </span>
                </th>
                <th className={thBase} onClick={() => toggleSort('exitDate')}>
                  <span className="inline-flex items-center gap-1">
                    {t('tradeTable.exit')}{' '}
                    <SortIcon active={sortKey === 'exitDate'} dir={sortDir} />
                  </span>
                </th>
                <th className="px-3 py-2.5 text-right text-xs font-medium text-ink-400">
                  {t('tradeTable.size')}
                </th>
                <th className={thBase} onClick={() => toggleSort('pnl')}>
                  <span className="inline-flex items-center gap-1">
                    {t('tradeTable.pnl')} <SortIcon active={sortKey === 'pnl'} dir={sortDir} />
                  </span>
                </th>
                {showFeeFunding && (
                  <>
                    <th className="px-3 py-2.5 text-right text-xs font-medium text-ink-400">
                      {t('tradeTable.fee')}
                    </th>
                    <th className="px-3 py-2.5 text-right text-xs font-medium text-ink-400">
                      {t('tradeTable.funding')}
                    </th>
                  </>
                )}
                {showPositionMeta && (
                  <>
                    <th className="px-3 py-2.5 text-right text-xs font-medium text-ink-400">
                      {t('wallets.liq')}
                    </th>
                    {!showFeeFunding && (
                      <th className="px-3 py-2.5 text-right text-xs font-medium text-ink-400">
                        {t('wallets.funding')}
                      </th>
                    )}
                  </>
                )}
                <th className="px-3 py-2.5 text-right text-xs font-medium text-ink-400">
                  {t('tradeTable.pnlPct')}
                </th>
                {!readOnly && <th className="px-3 py-2.5" />}
              </tr>
            </thead>
            {visibleRows.length === 0 ? (
              <tbody>
                <tr>
                  <td colSpan={colSpan} className="py-12 text-center text-sm text-ink-500">
                    {statusFilter === 'open' && openCount === 0 && closedCount > 0 ? (
                      <div className="space-y-3">
                        <p>{t('tradeTable.noOpenHint', { n: closedCount })}</p>
                        <button
                          type="button"
                          onClick={() => onStatusFilterChange('all')}
                          className="fluent-focus rounded-lg border border-accent/40 bg-accent/10 px-3 py-1.5 text-xs font-medium text-accent transition hover:bg-accent/15"
                        >
                          {t('tradeTable.showAllTrades')}
                        </button>
                      </div>
                    ) : (
                      <>
                        {t('tradeTable.tradesCount', { n: 0 })} — {t('common.newTrade')}
                      </>
                    )}
                  </td>
                </tr>
              </tbody>
            ) : (
              <tbody>
                {virtualWindow.enabled && virtualWindow.paddingTop > 0 && (
                  <tr aria-hidden="true">
                    <td
                      colSpan={colSpan}
                      style={{ height: virtualWindow.paddingTop, padding: 0, border: 0 }}
                    />
                  </tr>
                )}
                {renderedRows.map((row) => (
                  <DesktopTradeRow
                    key={row.trade.id}
                    row={row}
                    walletLabel={walletLabelById.get(row.trade.id) ?? t('tradeTable.noWallet')}
                    showPositionMeta={showPositionMeta}
                    showFeeFunding={showFeeFunding}
                    readOnly={readOnly}
                    onEdit={onEdit}
                    onDelete={onDelete}
                    t={t}
                  />
                ))}
                {virtualWindow.enabled && virtualWindow.paddingBottom > 0 && (
                  <tr aria-hidden="true">
                    <td
                      colSpan={colSpan}
                      style={{ height: virtualWindow.paddingBottom, padding: 0, border: 0 }}
                    />
                  </tr>
                )}
              </tbody>
            )}
          </table>
        </div>
      ) : (
        <div
          ref={virtualWindow.containerRef}
          className={`space-y-2 p-3 ${virtualWindow.enabled ? 'max-h-[560px] overflow-y-auto' : ''}`}
          onScroll={virtualWindow.enabled ? virtualWindow.onScroll : undefined}
        >
          {visibleRows.length === 0 ? (
            <div className="space-y-3 py-10 text-center text-sm text-ink-500">
              {statusFilter === 'open' && openCount === 0 && closedCount > 0 ? (
                <>
                  <p>{t('tradeTable.noOpenHint', { n: closedCount })}</p>
                  <button
                    type="button"
                    onClick={() => onStatusFilterChange('all')}
                    className="fluent-focus rounded-lg border border-accent/40 bg-accent/10 px-3 py-1.5 text-xs font-medium text-accent transition hover:bg-accent/15"
                  >
                    {t('tradeTable.showAllTrades')}
                  </button>
                </>
              ) : (
                <p>
                  {t('tradeTable.tradesCount', { n: 0 })} — {t('common.newTrade')}
                </p>
              )}
            </div>
          ) : (
            <>
              {virtualWindow.enabled && virtualWindow.paddingTop > 0 && (
                <div aria-hidden="true" style={{ height: virtualWindow.paddingTop }} />
              )}
              {renderedRows.map((row) => (
                <MobileTradeRow
                  key={row.trade.id}
                  row={row}
                  walletLabel={walletLabelById.get(row.trade.id) ?? t('tradeTable.noWallet')}
                  readOnly={readOnly}
                  onEdit={onEdit}
                  onDelete={onDelete}
                  t={t}
                />
              ))}
              {virtualWindow.enabled && virtualWindow.paddingBottom > 0 && (
                <div aria-hidden="true" style={{ height: virtualWindow.paddingBottom }} />
              )}
            </>
          )}
        </div>
      )}

      <JournalPagination
        page={safePage}
        pageCount={pageCount}
        total={rows.length}
        rangeStart={rangeStart}
        rangeEnd={rangeEnd}
        paged={listViewMode === 'pages'}
        onPageChange={goToPage}
        t={t}
      />
    </div>
  );
});

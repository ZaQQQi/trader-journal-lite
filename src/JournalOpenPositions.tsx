import { memo, useMemo, useRef } from 'react';
import { Activity, Loader2, RefreshCw } from 'lucide-react';
import { formatLocaleTime } from '@/i18n/localeFormat';
import { usePreferences } from '@/PreferencesContext';
import {
  formatMoney,
  formatPrice,
  getTradePnl,
  isPerpTrade,
  isTradeOpen,
  resolveTradeNotional,
  calcPositionValue,
  type Trade,
  type TradeSide,
  type Market,
} from '@/types';
import { resolveHlFundingDisplay, type HlWalletPosition } from '@/hyperliquidApi';
import { type AsterWalletPosition } from '@/asterApi';
import { formatExchangeVenueWithWallet } from '@/lite/walletLabels';
import { formatAsterAssetSubtitle, inferAsterMarket } from '@/asterDisplay';
import { inferMarketFromAsset, marketLabel, marketLabelClass, resolveTradeMarket } from '@/inferAssetMarket';
import { type MyWalletEntry } from '@/myWalletTypes';
import { isAsterTrade } from '@/asterFills';
import { isHyperliquidTrade } from '@/hyperliquidFills';
import { resolveTradeHlFundingValue } from '@/hyperliquidPositionMatch';
import { asterLiveSizeMismatchWarning } from '@/asterPositionMatch';
import { resolveTradePositionMeta } from '@/dexPositionMeta';
import { formatVenueDisplay, lookupLivePrice } from '@/exchangePrices';
import { buildJournalOpenPositionSet } from '@/journalOpenPositionSet';
import type { LivePositionLike } from '@/journalOpenPositionSet';
import { cleanHlAsset } from '@/cleanHlAsset';
import { calculatePositionBreakEven, openingFeeForPosition, type BreakEvenResult } from '@/positionBreakEven';
import {
  filterJournalLiveByConnectedDex,
  listJournalLiveWalletAddresses,
  readJournalLiveSourcesFromStorage,
} from '@/journalLiveWalletSources';
import { fundingUsdPerDayForPositionRow } from '@/portfolioRisk/positionFundingUsdPerDay';
import { sumFundingUsdPerDay } from '@/portfolioRisk/portfolioFundingUsdPerDay';
import { usePerpFundingRates } from '@/usePerpFundingRates';

export type PositionRow = {
  id: string;
  venue: string;
  asset: string;
  side: TradeSide;
  size: number;
  entryPrice: number;
  currentPrice?: number;
  unrealizedPnl: number;
  liquidationPrice?: number;
  funding?: number;
  assetHint?: string;
  leverage?: number;
  positionValue?: number;
  margin?: number;
  /** cross | isolated — shown under margin for Aster. */
  marginMode?: 'cross' | 'isolated';
  breakEvenPrice?: number;
  breakEvenInfo?: BreakEvenResult;
  fromJournal: boolean;
  isPerp: boolean;
  market: Market;
  /** Live vs journal size mismatch (Aster), same text as import preview. */
  sizeMismatchWarning?: string;
};

function markPriceFromUnrealized(
  side: TradeSide,
  entryPrice: number,
  size: number,
  unrealizedPnl: number,
): number | undefined {
  if (size <= 0 || !Number.isFinite(entryPrice) || !Number.isFinite(unrealizedPnl)) return undefined;
  const mark = side === 'long' ? entryPrice + unrealizedPnl / size : entryPrice - unrealizedPnl / size;
  return Number.isFinite(mark) && mark > 0 ? mark : undefined;
}

/** Aster BE ≈ entry adjusted by funding/size (same sign convention as exchange income). */
export function estimateAsterBreakEven(
  side: TradeSide,
  entryPrice: number,
  size: number,
  fundingSinceOpen: number | undefined,
): number | undefined {
  if (!(entryPrice > 0) || !(size > 0)) return undefined;
  if (fundingSinceOpen == null || !Number.isFinite(fundingSinceOpen)) return entryPrice;
  const perUnit = fundingSinceOpen / size;
  const be = side === 'long' ? entryPrice - perUnit : entryPrice + perUnit;
  return Number.isFinite(be) && be > 0 ? be : undefined;
}

/** Цена из live-фида — только для журнальных строк без биржевого uPnL. */
function resolveJournalCurrentPrice(
  asset: string,
  side: TradeSide,
  size: number,
  entryPrice: number,
  unrealizedPnl: number,
  venue: string,
  prices: Map<string, number>,
): number | undefined {
  const fromFeed = venue ? lookupLivePrice(prices, venue, asset) : lookupLivePrice(prices, '', asset);
  if (fromFeed != null && fromFeed > 0) return fromFeed;
  return markPriceFromUnrealized(side, entryPrice, size, unrealizedPnl);
}

function positionRowEqual(a: PositionRow, b: PositionRow): boolean {
  const aInfo = a.breakEvenInfo?.source === 'calculated' ? a.breakEvenInfo : undefined;
  const bInfo = b.breakEvenInfo?.source === 'calculated' ? b.breakEvenInfo : undefined;
  return (
    a.id === b.id &&
    a.venue === b.venue &&
    a.asset === b.asset &&
    a.side === b.side &&
    a.size === b.size &&
    a.entryPrice === b.entryPrice &&
    a.currentPrice === b.currentPrice &&
    a.unrealizedPnl === b.unrealizedPnl &&
    a.liquidationPrice === b.liquidationPrice &&
    a.funding === b.funding &&
    a.leverage === b.leverage &&
    a.positionValue === b.positionValue &&
    a.margin === b.margin &&
    a.marginMode === b.marginMode &&
    a.breakEvenPrice === b.breakEvenPrice &&
    a.breakEvenInfo?.source === b.breakEvenInfo?.source &&
    aInfo?.fundingKnown === bInfo?.fundingKnown &&
    aInfo?.openingFee === bInfo?.openingFee &&
    aInfo?.closingFee === bInfo?.closingFee &&
    aInfo?.rate === bInfo?.rate &&
    a.fromJournal === b.fromJournal &&
    a.isPerp === b.isPerp &&
    a.market === b.market &&
    a.sizeMismatchWarning === b.sizeMismatchWarning
  );
}

function buildStablePositionRows(
  trades: Trade[],
  prices: Map<string, number>,
  hlPositions: HlWalletPosition[],
  asterPositions: AsterWalletPosition[],
  journalVenueLabel: string,
  myWallets: MyWalletEntry[],
  cache: Map<string, PositionRow>,
): PositionRow[] {
  const computed = buildPositionRows(
    trades,
    prices,
    hlPositions,
    asterPositions,
    journalVenueLabel,
    myWallets,
  );
  const nextCache = new Map<string, PositionRow>();
  const rows: PositionRow[] = [];

  for (const row of computed) {
    const prev = cache.get(row.id);
    const stable = prev && positionRowEqual(prev, row) ? prev : row;
    nextCache.set(row.id, stable);
    rows.push(stable);
  }

  cache.clear();
  for (const [id, row] of nextCache) cache.set(id, row);
  return rows;
}

function resolvePositionMetrics(input: {
  size: number;
  entryPrice: number;
  currentPrice?: number;
  leverage?: number;
  marginUsed?: number;
  positionValueHint?: number;
}): { positionValue?: number; margin?: number } {
  let positionValue = input.positionValueHint;
  if (positionValue == null || positionValue <= 0) {
    positionValue = calcPositionValue(input.marginUsed, input.leverage);
  }
  if (positionValue == null || positionValue <= 0) {
    const mark = input.currentPrice ?? input.entryPrice;
    if (input.size > 0 && mark > 0) positionValue = input.size * mark;
  }

  let margin = input.marginUsed;
  if ((margin == null || margin <= 0) && positionValue != null && positionValue > 0 && input.leverage != null && input.leverage > 0) {
    margin = positionValue / input.leverage;
  }

  return {
    positionValue: positionValue != null && positionValue > 0 ? positionValue : undefined,
    margin: margin != null && margin > 0 ? margin : undefined,
  };
}

export function buildPositionRows(
  trades: Trade[],
  prices: Map<string, number>,
  hlPositions: HlWalletPosition[],
  asterPositions: AsterWalletPosition[],
  journalVenueLabel: string,
  myWallets: MyWalletEntry[],
): PositionRow[] {
  const openTrades = trades.filter(isTradeOpen);
  const rows: PositionRow[] = [];
  const journalMatchTrades = openTrades.map((trade) => ({
    id: trade.id,
    asset: trade.asset,
    side: trade.side,
    venue: isHyperliquidTrade(trade)
      ? 'Hyperliquid'
      : isAsterTrade(trade)
        ? 'Aster'
        : trade.venue,
    dex: trade.dex,
    market: trade.market,
    walletAddress: trade.walletAddress,
    raw: trade,
  }));
  const liveMatchPositions = [
    ...hlPositions.map((position) => ({
      source: 'hyperliquid' as const,
      asset: position.asset,
      side: position.side,
      dex: position.dex,
      walletAddress: position.walletAddress,
      unrealizedPnl: position.unrealizedPnl,
      original: position,
    })),
    ...asterPositions.map((position) => ({
      source: 'aster' as const,
      asset: position.asset,
      side: position.side,
      dex: 'aster',
      walletAddress: position.walletAddress,
      unrealizedPnl: position.unrealizedPnl,
      original: position,
    })),
  ] satisfies LivePositionLike[];
  const positionSet = buildJournalOpenPositionSet(journalMatchTrades, liveMatchPositions);
  const matchedTradeIds = new Set(
    positionSet.livePositions.flatMap((row) => row.matchedTrades.map((trade) => trade.id)),
  );
  const hlWalletCount = new Set(
    positionSet.livePositions
      .filter((row) => row.position.source === 'hyperliquid')
      .map((row) => row.position.walletAddress)
      .filter(Boolean),
  ).size;

  for (const match of positionSet.livePositions) {
    if (match.position.source !== 'hyperliquid') continue;
    const pos = match.position.original;
    const asset = cleanHlAsset(pos.asset);
    const baseVenue = pos.dex === 'xyz' ? 'Hyper · xyz' : 'Hyper';
    const currentPrice =
      pos.markPrice != null && pos.markPrice > 0
        ? pos.markPrice
        : markPriceFromUnrealized(pos.side, pos.entryPrice, pos.size, pos.unrealizedPnl);
    const metrics = resolvePositionMetrics({
      size: pos.size,
      entryPrice: pos.entryPrice,
      currentPrice,
      leverage: pos.leverage,
      marginUsed: pos.marginUsed,
      positionValueHint: pos.positionValue > 0 ? pos.positionValue : undefined,
    });
    const funding = Number.isFinite(pos.fundingSinceOpen)
      ? resolveHlFundingDisplay(pos.fundingSinceOpen, pos.side, pos.dex)
      : undefined;
    const breakEven = calculatePositionBreakEven({
      side: pos.side, entryPrice: pos.entryPrice, size: pos.size, funding,
      openingFee: openingFeeForPosition(match.matchedTrades.map((trade) => trade.raw), pos.size),
      feeRate: 0.00045,
    });
    rows.push({
      id: `hl-${pos.walletAddress ?? 'legacy'}-${pos.dex}-${asset}-${pos.side}`,
      venue: formatExchangeVenueWithWallet(baseVenue, pos.walletAddress, myWallets, {
        fallbackShortAddress: hlWalletCount > 1,
      }),
      asset,
      side: pos.side,
      size: pos.size,
      entryPrice: pos.entryPrice,
      currentPrice,
      unrealizedPnl: pos.unrealizedPnl,
      liquidationPrice: pos.liquidationPrice,
      funding,
      leverage: pos.leverage,
      positionValue: metrics.positionValue,
      margin: metrics.margin,
      breakEvenPrice: breakEven?.price,
      breakEvenInfo: breakEven,
      fromJournal: false,
      isPerp: true,
      market: inferMarketFromAsset(asset, { hlDex: pos.dex, dex: pos.dex }),
    });
  }

  const asterWalletCount = new Set(
    positionSet.livePositions
      .filter((row) => row.position.source === 'aster')
      .map((row) => row.position.walletAddress)
      .filter(Boolean),
  ).size;

  for (const match of positionSet.livePositions) {
    if (match.position.source !== 'aster') continue;
    const pos = match.position.original;
    const currentPrice =
      pos.markPrice != null && pos.markPrice > 0
        ? pos.markPrice
        : markPriceFromUnrealized(pos.side, pos.entryPrice, pos.size, pos.unrealizedPnl);
    const metrics = resolvePositionMetrics({
      size: pos.size,
      entryPrice: pos.entryPrice,
      currentPrice,
      leverage: pos.leverage,
      marginUsed: pos.marginUsed,
      positionValueHint: pos.notionalValue,
    });
    const journalSizeSum = match.matchedTrades.reduce((sum, trade) => sum + trade.raw.size, 0);
    const matchedJournal = match.matchedTrades.length > 0;
    const sizeMismatchWarning = matchedJournal
      ? asterLiveSizeMismatchWarning(pos.asset, pos.side, pos.size, journalSizeSum) ?? undefined
      : undefined;
    const breakEven = calculatePositionBreakEven({
      side: pos.side, entryPrice: pos.entryPrice, size: pos.size,
      funding: pos.fundingKnown ? pos.fundingSinceOpen : undefined,
      openingFee: openingFeeForPosition(match.matchedTrades.map((trade) => trade.raw), pos.size),
      feeRate: 0.0004,
      asterBreakEvenPrice: pos.breakEvenPrice,
    });
    rows.push({
      id: `aster-${pos.walletAddress ?? 'legacy'}-${pos.symbol}-${pos.side}`,
      venue: formatExchangeVenueWithWallet('Aster', pos.walletAddress, myWallets, {
        fallbackShortAddress: asterWalletCount > 1,
      }),
      asset: pos.asset,
      assetHint: formatAsterAssetSubtitle(pos.asset),
      side: pos.side,
      size: pos.size,
      entryPrice: pos.entryPrice,
      currentPrice,
      unrealizedPnl: pos.unrealizedPnl,
      liquidationPrice: pos.liquidationPrice,
      funding: pos.fundingKnown ? pos.fundingSinceOpen : undefined,
      leverage: pos.leverage,
      positionValue: metrics.positionValue,
      margin: metrics.margin,
      marginMode: pos.marginType,
      breakEvenPrice: breakEven?.price,
      breakEvenInfo: breakEven,
      fromJournal: false,
      isPerp: true,
      market: inferAsterMarket(pos.asset, pos.symbol),
      sizeMismatchWarning,
    });
  }

  for (const trade of openTrades) {
    if (matchedTradeIds.has(trade.id)) continue;

    const posMeta = resolveTradePositionMeta(trade, hlPositions, asterPositions);
    const asset = isHyperliquidTrade(trade) ? cleanHlAsset(trade.asset) : trade.asset;
    const entryPrice = posMeta?.entryPrice ?? trade.entryPrice;
    const { pnl } = getTradePnl(trade, prices, {
      marginUsed: posMeta?.marginUsed,
      unrealizedPnl: posMeta?.unrealizedPnl,
    });
    const notional = resolveTradeNotional(trade);
    const size = notional?.size ?? trade.size;

    const upnl = posMeta?.unrealizedPnl ?? pnl;
    const venueRaw = trade.venue || trade.dex || '';
    const baseVenue = venueRaw ? formatVenueDisplay(venueRaw) : journalVenueLabel;
    const currentPrice =
      posMeta?.unrealizedPnl != null
        ? markPriceFromUnrealized(trade.side, entryPrice, size, posMeta.unrealizedPnl)
        : resolveJournalCurrentPrice(asset, trade.side, size, entryPrice, upnl, venueRaw, prices);
    const metrics = resolvePositionMetrics({
      size,
      entryPrice,
      currentPrice,
      leverage: posMeta?.leverage ?? trade.leverage,
      marginUsed: posMeta?.marginUsed ?? trade.margin,
      positionValueHint: notional?.positionValue,
    });
    const funding = isPerpTrade(trade)
      ? (resolveTradeHlFundingValue(trade, hlPositions) ?? trade.funding)
      : 0;
    const feeRate = isHyperliquidTrade(trade) ? (isPerpTrade(trade) ? 0.00045 : 0.0007)
      : isAsterTrade(trade) && isPerpTrade(trade) ? 0.0004 : undefined;
    const breakEven = calculatePositionBreakEven({
      side: trade.side, entryPrice, size, funding,
      openingFee: openingFeeForPosition([trade], size), feeRate,
    });
    rows.push({
      id: `journal-${trade.id}`,
      venue: formatExchangeVenueWithWallet(baseVenue, trade.walletAddress, myWallets),
      asset,
      side: trade.side,
      size,
      entryPrice,
      currentPrice,
      unrealizedPnl: upnl,
      liquidationPrice: isPerpTrade(trade)
        ? (posMeta?.liquidationPrice ?? trade.liquidationPrice)
        : undefined,
      funding: funding ?? 0,
      leverage: posMeta?.leverage ?? trade.leverage,
      positionValue: metrics.positionValue,
      margin: metrics.margin,
      breakEvenPrice: breakEven?.price,
      breakEvenInfo: breakEven,
      fromJournal: true,
      isPerp: isPerpTrade(trade),
      market: resolveTradeMarket(trade),
    });
  }

  return rows;
}

type Props = {
  trades: Trade[];
  prices: Map<string, number>;
  hlPositions: HlWalletPosition[];
  asterPositions: AsterWalletPosition[];
  myWallets: MyWalletEntry[];
  loading: boolean;
  lastUpdated: Date | null;
  error: string | null;
  refresh: () => void | Promise<void>;
  hasHl: boolean;
  hasAster: boolean;
  hasSource: boolean;
};

export default memo(function JournalOpenPositions({
  trades,
  prices,
  hlPositions,
  asterPositions,
  myWallets,
  loading,
  lastUpdated,
  error,
  refresh,
  hasHl,
  hasAster,
  hasSource,
}: Props) {
  const { t, preferences } = usePreferences();
  const openCount = useMemo(() => trades.filter(isTradeOpen).length, [trades]);
  const rowCacheRef = useRef(new Map<string, PositionRow>());

  const rows = useMemo(() => {
    const connected = listJournalLiveWalletAddresses();
    const asterAllowed = readJournalLiveSourcesFromStorage().asterWatchAddresses;
    return buildStablePositionRows(
      trades,
      prices,
      filterJournalLiveByConnectedDex(hlPositions, connected),
      filterJournalLiveByConnectedDex(asterPositions, asterAllowed),
      t('positions.journalTag'),
      myWallets,
      rowCacheRef.current,
    );
  }, [trades, prices, hlPositions, asterPositions, myWallets, t]);

  const totalUpnl = useMemo(() => rows.reduce((sum, row) => sum + row.unrealizedPnl, 0), [rows]);
  const fundingRates = usePerpFundingRates(hasSource && rows.some((r) => r.isPerp));
  const fundingPerDayByRow = useMemo(() => {
    const map = new Map<string, number | null>();
    for (const row of rows) {
      if (!row.isPerp) continue;
      map.set(row.id, fundingUsdPerDayForPositionRow(row, fundingRates));
    }
    return map;
  }, [rows, fundingRates]);
  const totalFundingPerDay = useMemo(
    () => sumFundingUsdPerDay(rows.map((row) => fundingPerDayByRow.get(row.id))),
    [rows, fundingPerDayByRow],
  );

  const exchangeCount = rows.filter((r) => !r.fromJournal).length;
  const journalCount = rows.filter((r) => r.fromJournal).length;

  if (!hasSource && openCount === 0) {
    return (
      <section className="mb-5 rounded-xl border border-ink-800 bg-ink-900 px-4 py-4 sm:px-5">
        <div className="flex items-center gap-2">
          <Activity size={18} className="text-accent" />
          <h2 className="text-sm font-semibold text-ink-100">{t('positions.title')}</h2>
        </div>
        <p className="mt-2 app-hint-sm">{t('positions.emptyHint')}</p>
      </section>
    );
  }

  const sourceLabel = (() => {
    const parts: string[] = [];
    if (hasHl && hasAster) parts.push('Hyper + Aster');
    else if (hasHl) parts.push('Hyper');
    else if (hasAster) parts.push('Aster');
    if (journalCount > 0) parts.push(`${t('positions.journalTag')} ${journalCount}`);
    if (exchangeCount > 0 && parts.length === 0) parts.push(t('positions.exchangeTag'));
    return parts.join(' · ') || t('positions.journalTag');
  })();

  return (
    <section className="mb-5 rounded-xl border border-accent/20 bg-ink-900">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-800 px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2">
          <Activity size={18} className="text-accent" />
          <div>
            <h2 className="text-sm font-semibold text-ink-100">{t('positions.title')}</h2>
            <p className="app-hint">
              {t('positions.openCount', { n: rows.length })} · {sourceLabel}
              {lastUpdated && hasSource && (
                <> · {formatLocaleTime(lastUpdated, preferences.locale)}</>
              )}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 text-xs">
          {rows.length > 0 && (
            <span className="text-ink-400">
              {t('positions.upnl')}:{' '}
              <strong className={totalUpnl >= 0 ? 'text-success' : 'text-danger'}>
                {formatMoney(totalUpnl)}
              </strong>
              {rows.some((r) => r.isPerp) && (
                <>
                  {' · '}
                  {t('positions.fundingPerDayTotal')}:{' '}
                  <strong className={totalFundingPerDay >= 0 ? 'text-success' : 'text-danger'}>
                    {formatMoney(totalFundingPerDay)}
                    {t('positions.fundingPerDaySuffix')}
                  </strong>
                </>
              )}
            </span>
          )}
          {hasSource && (
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={loading}
              title={t('common.refresh')}
              className="fluent-focus flex items-center gap-1.5 rounded-lg border border-ink-700 px-2.5 py-1.5 text-ink-300 transition hover:bg-ink-800 disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              {t('common.refresh')}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="border-b border-danger/20 bg-danger/5 px-4 py-2 text-xs text-danger sm:px-5">
          {error}
        </div>
      )}

      <div className="px-4 py-3 sm:px-5">
        {loading && rows.length === 0 && hasSource ? (
          <div className="flex items-center justify-center gap-2 py-6 app-hint-sm">
            <Loader2 size={18} className="animate-spin text-accent" />
            {t('positions.loading')}
          </div>
        ) : rows.length === 0 ? (
          <p className="py-4 text-center app-hint-sm">{t('positions.none')}</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-ink-800">
            <table className="open-positions-table w-full min-w-[1180px] text-sm">
              <thead>
                <tr className="border-b border-ink-800 bg-ink-850 text-left text-xs text-ink-500">
                  <th className="px-3 py-2 font-medium">{t('positions.venue')}</th>
                  <th className="px-3 py-2 font-medium">{t('positions.asset')}</th>
                  <th className="px-3 py-2 font-medium">{t('positions.side')}</th>
                  <th className="px-3 py-2 font-medium text-right">{t('positions.size')}</th>
                  <th className="px-3 py-2 font-medium text-right">{t('positions.entry')}</th>
                  <th className="px-3 py-2 font-medium text-right">{t('positions.breakEven')}</th>
                  <th className="px-3 py-2 font-medium text-right">{t('positions.current')}</th>
                  <th className="px-3 py-2 font-medium text-right">{t('positions.positionValue')}</th>
                  <th className="px-3 py-2 font-medium text-right">{t('positions.margin')}</th>
                  <th className="px-3 py-2 font-medium text-right">{t('positions.upnl')}</th>
                  <th className="px-3 py-2 font-medium text-right">{t('wallets.liq')}</th>
                  <th className="px-3 py-2 font-medium text-right">{t('positions.fundingCol')}</th>
                  <th className="px-3 py-2 font-medium text-right">{t('wallets.leverage')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const fundingDay = fundingPerDayByRow.get(row.id);
                  const pnlColor = row.unrealizedPnl >= 0 ? 'text-success' : 'text-danger';
                  const fundColor =
                    row.funding != null && row.funding >= 0 ? 'text-success' : 'text-danger';
                  const fundDayColor =
                    fundingDay != null && fundingDay >= 0 ? 'text-success' : 'text-danger';
                  const info = row.breakEvenInfo;
                  const breakEvenTitle = !info ? t('positions.breakEvenUnavailable')
                    : info.source === 'aster' ? t('positions.breakEvenAster')
                    : [
                        t('positions.breakEvenCalculated'),
                        t(info.fundingKnown ? 'positions.breakEvenFundingKnown' : 'positions.breakEvenFundingUnknown'),
                        t(info.openingFee === 'actual' ? 'positions.breakEvenOpenActual' : 'positions.breakEvenOpenEstimated'),
                        t(info.closingFee === 'actual' ? 'positions.breakEvenCloseActual' : 'positions.breakEvenCloseEstimated'),
                        ...(info.rate != null && (info.openingFee === 'estimated' || info.closingFee === 'estimated')
                          ? [t('positions.breakEvenRate', { rate: String(info.rate * 100) })] : []),
                      ].join(' ');
                  return (
                    <tr
                      key={row.id}
                      className="journal-row border-b border-ink-800/80 last:border-0 hover:bg-ink-850/40"
                    >
                      <td className="px-3 py-2 text-ink-400">
                        {row.venue}
                        {row.fromJournal && (
                          <span
                            className="ml-1.5 text-[10px] text-ink-600"
                            title={t('positions.journalOnlyTitle')}
                          >
                            {t('positions.journalOnly')}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-medium text-ink-100">{row.asset}</div>
                        <span className={`text-[10px] font-medium ${marketLabelClass(row.market)}`}>
                          {row.assetHint ?? marketLabel(row.market)}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <span className={row.side === 'long' ? 'text-success' : 'text-danger'}>
                          {row.side === 'long' ? t('wallets.long') : t('wallets.short')}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-ink-200">
                        <div>{Number.isFinite(row.size) && row.size > 0 ? row.size.toFixed(4) : '—'}</div>
                        {row.sizeMismatchWarning && (
                          <div
                            className="mt-0.5 max-w-[11rem] text-[10px] font-medium leading-snug text-warning"
                            title={row.sizeMismatchWarning}
                            data-testid="aster-size-mismatch"
                          >
                            {row.sizeMismatchWarning}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-ink-300">
                        {row.entryPrice > 0 ? formatPrice(row.entryPrice) : '—'}
                      </td>
                      <td title={breakEvenTitle} className="px-3 py-2 text-right tabular-nums text-ink-300">
                        {row.breakEvenPrice != null ? formatPrice(row.breakEvenPrice) : '—'}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-ink-200">
                        {row.currentPrice != null ? formatPrice(row.currentPrice) : '—'}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-ink-200">
                        {row.isPerp && row.positionValue != null ? formatMoney(row.positionValue) : '—'}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-ink-300">
                        {row.isPerp && row.margin != null ? (
                          <>
                            <div>{formatMoney(row.margin)}</div>
                            {row.marginMode && (
                              <div className="text-[10px] text-ink-500">
                                {row.marginMode === 'isolated'
                                  ? t('positions.isolated')
                                  : t('positions.cross')}
                              </div>
                            )}
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className={`px-3 py-2 text-right tabular-nums font-medium ${pnlColor}`}>
                        {formatMoney(row.unrealizedPnl)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-warning">
                        {row.liquidationPrice != null ? formatPrice(row.liquidationPrice) : '—'}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        <div className={fundColor}>
                          {row.funding != null ? formatMoney(row.funding) : '—'}
                        </div>
                        {row.isPerp && fundingDay != null && (
                          <div className={`text-[10px] ${fundDayColor}`}>
                            {formatMoney(fundingDay)}
                            {t('positions.fundingPerDaySuffix')}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-ink-400">
                        {row.leverage != null ? `${row.leverage}x` : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
});

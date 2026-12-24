import { type Trade, type QuoteUnit } from '@/types';
import {
  aggregateHyperliquidFills,
  cleanAsset,
  HYPERLIQUID_VENUE,
  inferMarket,
  isHyperliquidTrade,
  splitHyperliquidFill,
  spotTransfersFromLedgerUpdates,
  type HyperliquidFill,
} from '@/hyperliquidFills';
import { reconcileClosedDexTrades } from '@/dexTradeReconcile';
import {
  addHyperliquidSyncWallet,
  loadHyperliquidSyncWalletAddresses,
  shortHyperWalletAddress,
} from '@/hyperliquidSyncWallets';
import {
  inferHlDex,
  matchWalletPosition,
  positionLookupKey,
  walletPositionToMeta,
} from '@/hyperliquidPositionMatch';
import {
  fetchAllUserFills,
  fetchUserLedger,
  fetchUserFunding,
  fetchWalletPositions,
  isValidHyperliquidWallet,
  loadHyperliquidMeta,
  msToIsoTime,
  resolveHlCoinName,
  type HlUserFill,
  type HlWalletPosition,
} from '@/hyperliquidApi';
import { attributeFundingEventsToTrades, ensureTradeFeesField } from '@/tradeFeeFunding';

export type HyperliquidSyncResult = {
  trades: Trade[];
  fillCount: number;
  errors: string[];
  closedCount: number;
  openCount: number;
  walletPositions: HlWalletPosition[];
  positionMismatches: string[];
  unattributedFunding: number;
};

function parseFeeToken(token?: string): QuoteUnit {
  const v = (token ?? 'USDC').toLowerCase();
  if (v === 'usdc') return 'usdc';
  if (v === 'usdt') return 'usdt';
  return 'usd';
}

export function convertHyperliquidFeeToUsd(
  fee: number,
  feeToken: string | undefined,
  rawCoin: string,
  price: number,
): number {
  const amount = Math.abs(fee);
  if (!Number.isFinite(amount)) return 0;
  const token = (feeToken ?? 'USDC').trim().toUpperCase();
  if (['USDC', 'USDT', 'USD', 'USDH', 'USDE', 'DAI'].includes(token)) return amount;
  const baseToken = rawCoin.split('/')[0]?.trim().toUpperCase();
  return token === baseToken && Number.isFinite(price) && price > 0 ? amount * price : amount;
}

export function apiFillToHyperliquidFills(fill: HlUserFill, rawCoin: string): HyperliquidFill[] {
  const price = parseFloat(fill.px);
  const size = parseFloat(fill.sz);
  if (!Number.isFinite(price) || !Number.isFinite(size) || price <= 0 || size <= 0) return [];
  if (!fill.dir?.trim()) return [];

  const rawStartPosition = parseFloat(fill.startPosition ?? '');
  const startPosition = Number.isFinite(rawStartPosition) ? rawStartPosition : 0;
  const isSpot = rawCoin.includes('/');
  const rawFee = Math.abs(parseFloat(fill.fee || '0'));
  const fee = convertHyperliquidFeeToUsd(rawFee, fill.feeToken, rawCoin, price);
  const rawClosedPnl = parseFloat(fill.closedPnl || '0');
  const closedPnl = Number.isFinite(rawClosedPnl) ? rawClosedPnl : null;
  const legs = splitHyperliquidFill(fill.dir, size, Number.isFinite(fee) ? fee : 0, closedPnl, startPosition);

  return legs.map((leg) => ({
    time: msToIsoTime(fill.time),
    asset: cleanAsset(rawCoin),
    market: inferMarket(rawCoin),
    side: leg.side,
    isClose: leg.isClose,
    isSpot,
    price,
    size: leg.size,
    quoteVolume: price * leg.size,
    fee: leg.fee,
    ...(leg.closedPnl == null ? {} : { closedPnl: leg.closedPnl }),
    quoteUnit: parseFeeToken(fill.feeToken),
    venue: HYPERLIQUID_VENUE,
  }));
}

function countByStatus(trades: Trade[]): { closedCount: number; openCount: number } {
  let closedCount = 0;
  let openCount = 0;
  for (const trade of trades) {
    if (trade.exitPrice != null) closedCount++;
    else openCount++;
  }
  return { closedCount, openCount };
}

function compareOpenPositions(trades: Trade[], walletPositions: HlWalletPosition[]): string[] {
  const mismatches: string[] = [];
  const journalOpen = new Map<string, { size: number; entry: number }>();

  for (const trade of trades) {
    if (trade.exitPrice != null || trade.instrumentType !== 'perp') continue;
    const key = positionLookupKey(inferHlDex(trade), trade.asset, trade.side);
    const prev = journalOpen.get(key);
    if (!prev) {
      journalOpen.set(key, { size: trade.size, entry: trade.entryPrice });
    } else {
      const totalSize = prev.size + trade.size;
      journalOpen.set(key, {
        size: totalSize,
        entry: (prev.entry * prev.size + trade.entryPrice * trade.size) / totalSize,
      });
    }
  }

  const walletOpen = new Map<string, HlWalletPosition>();
  for (const pos of walletPositions) {
    walletOpen.set(positionLookupKey(pos.dex, pos.asset, pos.side), pos);
  }

  for (const [key, pos] of walletOpen) {
    const journal = journalOpen.get(key);
    if (!journal) {
      mismatches.push(
        `${pos.asset} ${pos.side} (${pos.dex}): в кошельке ${pos.size}, в журнале нет`,
      );
      continue;
    }
    const sizeDiff = Math.abs(journal.size - pos.size);
    const rel = sizeDiff / Math.max(pos.size, 1e-8);
    if (rel > 0.01) {
      mismatches.push(
        `${pos.asset} ${pos.side} (${pos.dex}): кошелёк ${pos.size.toFixed(4)}, журнал ${journal.size.toFixed(4)}`,
      );
    }
  }

  for (const [key, journal] of journalOpen) {
    if (!walletOpen.has(key)) {
      const [dex, asset, side] = key.split('|');
      mismatches.push(
        `${asset} ${side} (${dex}): в журнале ${journal.size.toFixed(4)}, в кошельке нет`,
      );
    }
  }

  return mismatches;
}

export function compareHyperliquidOpenPositions(
  trades: Trade[],
  walletPositions: HlWalletPosition[],
): string[] {
  return compareOpenPositions(trades, walletPositions);
}

export function enrichOpenTradesWithHlLive(
  trades: Trade[],
  walletPositions: HlWalletPosition[],
): Trade[] {
  return enrichOpenTrades(trades, walletPositions);
}

function enrichOpenTrades(trades: Trade[], walletPositions: HlWalletPosition[]): Trade[] {
  return trades.map((trade) => {
    if (trade.exitPrice != null || trade.instrumentType !== 'perp') return trade;
    const pos = matchWalletPosition(trade, walletPositions);
    if (!pos) return trade;
    const meta = walletPositionToMeta(pos);
    return {
      ...trade,
      entryPrice:
        meta.entryPrice != null && meta.entryPrice > 0 ? meta.entryPrice : trade.entryPrice,
      exchangeUnrealizedPnl: meta.unrealizedPnl ?? trade.exchangeUnrealizedPnl,
      liquidationPrice: meta.liquidationPrice ?? trade.liquidationPrice,
      fundingSinceOpen: pos.fundingSinceOpen ?? trade.fundingSinceOpen,
      margin: pos.marginUsed ?? trade.margin,
      leverage: pos.leverage ?? trade.leverage,
      hlDex: meta.hlDex ?? trade.hlDex,
    };
  });
}

export async function syncHyperliquidTrades(
  wallet: string,
  options?: { maxFills?: number },
): Promise<HyperliquidSyncResult> {
  const errors: string[] = [];
  const normalized = wallet.trim();

  if (!isValidHyperliquidWallet(normalized)) {
    return {
      trades: [],
      fillCount: 0,
      errors: ['Укажите корректный адрес кошелька (0x…)'],
      closedCount: 0,
      openCount: 0,
      walletPositions: [],
      positionMismatches: [],
      unattributedFunding: 0,
    };
  }

  try {
    const [{ spotMeta, xyzAssets }, fills, walletPositions, fundingEvents, ledgerUpdates] =
      await Promise.all([
        loadHyperliquidMeta(),
        fetchAllUserFills(normalized, options?.maxFills ?? 50_000),
        fetchWalletPositions(normalized),
        fetchUserFunding(normalized).catch((err) => {
          errors.push(
            `Не удалось загрузить funding Hyperliquid: ${err instanceof Error ? err.message : 'ошибка запроса'}`,
          );
          return [];
        }),
        fetchUserLedger(normalized, { startTime: 0, maxRows: 20_000 }).catch((err) => {
          errors.push(
            `Не удалось загрузить переводы Hyperliquid: ${err instanceof Error ? err.message : 'ошибка запроса'}`,
          );
          return [];
        }),
    ]);

    const taggedPositions = walletPositions.map((pos) => ({
      ...pos,
      walletAddress: normalized.toLowerCase(),
    }));

    if (fills.length === 0) {
      return {
        trades: [],
        fillCount: 0,
        errors: [...errors, 'Сделок на Hyperliquid не найдено для этого адреса'],
        closedCount: 0,
        openCount: 0,
        walletPositions: taggedPositions,
        positionMismatches: [],
        unattributedFunding: attributeFundingEventsToTrades([], fundingEvents).unattributedFunding,
      };
    }

    const hlFills: HyperliquidFill[] = [];
    for (const fill of fills) {
      const rawCoin = resolveHlCoinName(fill.coin, spotMeta, xyzAssets);
      hlFills.push(...apiFillToHyperliquidFills(fill, rawCoin));
    }

    const walletTag = `${normalized.slice(0, 6)}…${normalized.slice(-4)}`;
    const spotTransfers = spotTransfersFromLedgerUpdates(ledgerUpdates, normalized);
    const aggregated = aggregateHyperliquidFills(hlFills, spotTransfers).map((trade) => {
      // HIP-3 / xyz fills already cleaned to journal assets (WTIOIL←CL); force Perp badge + xyz dex.
      const instrumentType = trade.instrumentType === 'spot' ? 'spot' : 'perp';
      const hlDex =
        trade.hlDex ?? (instrumentType === 'spot' || trade.market === 'crypto' ? 'main' : 'xyz');
      return ensureTradeFeesField({
        ...trade,
        instrumentType,
        hlDex,
        funding: instrumentType === 'spot' ? 0 : trade.funding,
        walletAddress: normalized.toLowerCase(),
        note: trade.note ? `${trade.note} · HL ${walletTag}` : `Hyperliquid · ${walletTag}`,
      });
    });
    const enriched = enrichOpenTrades(aggregated, taggedPositions);
    const fundingResult = attributeFundingEventsToTrades(enriched, fundingEvents);
    const { trades } = reconcileClosedDexTrades(fundingResult.trades, {
      hlPositions: taggedPositions,
      asterPositions: [],
      hasHl: true,
      hasAster: false,
    });

    const { closedCount, openCount } = countByStatus(trades);
    const positionMismatches = compareOpenPositions(trades, taggedPositions);
    return {
      trades,
      fillCount: fills.length,
      errors,
      closedCount,
      openCount,
      walletPositions: taggedPositions,
      positionMismatches,
      unattributedFunding: fundingResult.unattributedFunding,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Ошибка загрузки с Hyperliquid';
    return {
      trades: [],
      fillCount: 0,
      errors: [message],
      closedCount: 0,
      openCount: 0,
      walletPositions: [],
      positionMismatches: [],
      unattributedFunding: 0,
    };
  }
}

export async function syncHyperliquidTradesMulti(
  wallets: string[],
  options?: { maxFills?: number },
): Promise<HyperliquidSyncResult> {
  const normalized = [
    ...new Set(wallets.map((w) => w.trim().toLowerCase()).filter(isValidHyperliquidWallet)),
  ];

  if (normalized.length === 0) {
    return {
      trades: [],
      fillCount: 0,
      errors: ['Добавьте хотя бы один корректный адрес кошелька (0x…)'],
      closedCount: 0,
      openCount: 0,
      walletPositions: [],
      positionMismatches: [],
      unattributedFunding: 0,
    };
  }

  const results = await Promise.all(
    normalized.map((wallet) => syncHyperliquidTrades(wallet, options)),
  );

  const trades: Trade[] = [];
  const walletPositions: HlWalletPosition[] = [];
  const errors: string[] = [];
  const positionMismatches: string[] = [];
  let fillCount = 0;
  let closedCount = 0;
  let openCount = 0;
  let unattributedFunding = 0;

  for (const result of results) {
    trades.push(...result.trades);
    walletPositions.push(...result.walletPositions);
    errors.push(...result.errors);
    positionMismatches.push(...result.positionMismatches);
    fillCount += result.fillCount;
    closedCount += result.closedCount;
    openCount += result.openCount;
    unattributedFunding += result.unattributedFunding;
  }

  return {
    trades,
    fillCount,
    errors: [...new Set(errors.filter(Boolean))],
    closedCount,
    openCount,
    walletPositions,
    positionMismatches,
    unattributedFunding,
  };
}

export function mergeHyperliquidSyncedTrades(existing: Trade[], synced: Trade[]): Trade[] {
  const syncedWallets = new Set(
    synced
      .map((trade) => trade.walletAddress?.toLowerCase())
      .filter((address): address is string => Boolean(address)),
  );

  const kept = existing.filter((trade) => {
    if (!isHyperliquidTrade(trade)) return true;
    if (!trade.walletAddress) return true;
    return !syncedWallets.has(trade.walletAddress.toLowerCase());
  });

  return [...synced, ...kept];
}

export const HYPERLIQUID_WALLET_KEY = 'hyperliquid-wallet:v1';

export function loadHyperliquidWallet(): string {
  const addresses = loadHyperliquidSyncWalletAddresses();
  if (addresses.length > 0) return addresses[0];
  try {
    return localStorage.getItem(HYPERLIQUID_WALLET_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveHyperliquidWallet(wallet: string): void {
  const normalized = wallet.trim().toLowerCase();
  localStorage.setItem(HYPERLIQUID_WALLET_KEY, normalized);
  if (isValidHyperliquidWallet(normalized)) {
    addHyperliquidSyncWallet(shortHyperWalletAddress(normalized), normalized);
  }
}

export function hasSavedHyperliquidWallet(): boolean {
  return (
    loadHyperliquidSyncWalletAddresses().length > 0 ||
    isValidHyperliquidWallet(loadHyperliquidWallet())
  );
}

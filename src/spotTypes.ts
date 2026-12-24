import {
  canonicalPortfolioAsset,
  formatHoldingAmount,
  normalizeStorageLocationType,
  roundHoldingAmount,
  storageLocationKey,
  type StorageLocationType,
  STORAGE_TYPE_LABELS,
} from '@/portfolioTypes';
import { formatMoney, formatPct, formatPrice } from '@/types';

export type SpotLotSide = 'buy' | 'sell' | 'transfer_out' | 'transfer_in';

export type SpotPurchase = {
  id: string;
  asset: string;
  /** ISO date YYYY-MM-DD */
  purchaseDate: string;
  storageType: StorageLocationType;
  storageLabel: string;
  /** Buy price, sale price, or transfer cost basis depending on side */
  purchasePrice: number;
  amount: number;
  side?: SpotLotSide;
  note?: string;
  /** Optional wallet used on DEX (Hyperliquid, Aster, …) */
  dexWalletAddress?: string;
  /** Spot-запись синхронизирована с Portfolio */
  portfolioSynced?: boolean;
  /** Связывает пару transfer_out + transfer_in (legacy) */
  transferPairId?: string;
  /** Комиссия сети (в монете), списанная на transfer_out вместе с amount на получателе */
  transferNetworkFee?: number;
  /** Необязательное время сделки HH:mm или HH:mm:ss (локальное) */
  purchaseTime?: string;
  /** Время создания записи в журнале (ISO), только у новых записей */
  createdAt?: string;
  /**
   * Для продажи: место, с которого списывается остаток (где покупали).
   * Если не задано — списывается с места продажи.
   */
  sourceStorageType?: StorageLocationType;
  sourceStorageLabel?: string;
};

export type SpotPurchaseInput = Omit<SpotPurchase, 'id'>;

export type SpotTransferInput = {
  asset: string;
  purchaseDate: string;
  amount: number;
  fromStorageType: StorageLocationType;
  fromStorageLabel: string;
  toStorageType: StorageLocationType;
  toStorageLabel: string;
  fromDexWalletAddress?: string;
  toDexWalletAddress?: string;
  /** Комиссия сети в монете (0 по умолчанию) */
  transferNetworkFee?: number;
  note?: string;
  /** При редактировании — сохранить id пары */
  pairId?: string;
  purchaseTime?: string;
};

export type SpotLotState = {
  amount: number;
  cost: number;
  realizedPnl: number;
  buyCount: number;
  sellCount: number;
};

export type SpotPurchaseEnriched = SpotPurchase & {
  realizedPnl?: number;
  positionPnl?: number;
  balanceAfter?: number;
};

export type SpotGroupingOptions = {
  /** По умолчанию true — скрывать монеты и места с нулевым остатком */
  hideZeroBalance?: boolean;
};

const SIZE_EPS = 1e-10;
/** Остаток меньше этого считаем нулём (как roundHoldingAmount, 8 знаков). */
export const SPOT_DUST_EPS = 1e-8;

function shouldIncludeSpotLot(state: SpotLotState, options?: SpotGroupingOptions): boolean {
  const hasActivity = state.buyCount + state.sellCount > 0 || state.amount > SIZE_EPS;
  if (!hasActivity) return false;
  if (options?.hideZeroBalance === false) return true;
  return state.amount > SPOT_DUST_EPS;
}

export function spotSide(p: Pick<SpotPurchase, 'side'>): SpotLotSide {
  if (p.side === 'sell') return 'sell';
  if (p.side === 'transfer_out') return 'transfer_out';
  if (p.side === 'transfer_in') return 'transfer_in';
  return 'buy';
}

export function isSpotSale(p: Pick<SpotPurchase, 'side'>): boolean {
  return spotSide(p) === 'sell';
}

export function isSpotTransfer(p: Pick<SpotPurchase, 'side'>): boolean {
  const side = spotSide(p);
  return side === 'transfer_out' || side === 'transfer_in';
}

export function isSpotInventoryIn(p: Pick<SpotPurchase, 'side'>): boolean {
  const side = spotSide(p);
  return side === 'buy' || side === 'transfer_in';
}

export function isSpotInventoryOut(p: Pick<SpotPurchase, 'side'>): boolean {
  const side = spotSide(p);
  return side === 'sell' || side === 'transfer_out';
}

export function spotSideSortOrder(side: SpotLotSide): number {
  switch (side) {
    case 'buy':
      return 0;
    case 'transfer_in':
      return 1;
    case 'transfer_out':
      return 2;
    case 'sell':
      return 3;
  }
}

export function normalizeSpotPurchase(p: SpotPurchase): SpotPurchase {
  const asset = canonicalPortfolioAsset(p.asset);
  const storageType = normalizeStorageLocationType(p.storageType);
  const sourceLabel = p.sourceStorageLabel?.trim() || undefined;
  const sourceStorageType = sourceLabel
    ? normalizeStorageLocationType(p.sourceStorageType ?? p.storageType)
    : undefined;
  const normalized = {
    ...p,
    asset,
    storageType,
    side: spotSide(p),
    storageLabel: p.storageLabel.trim(),
    dexWalletAddress: p.dexWalletAddress?.trim().toLowerCase() || undefined,
    transferPairId: p.transferPairId?.trim() || undefined,
    transferNetworkFee:
      p.transferNetworkFee != null && p.transferNetworkFee > 0
        ? roundHoldingAmount(p.transferNetworkFee)
        : undefined,
    sourceStorageType,
    sourceStorageLabel: sourceLabel,
    purchaseTime: p.purchaseTime?.trim() || undefined,
    createdAt: p.createdAt?.trim() || undefined,
  };
  return asset === p.asset &&
    p.side === normalized.side &&
    p.storageLabel === normalized.storageLabel &&
    p.dexWalletAddress === normalized.dexWalletAddress &&
    (p.transferPairId ?? undefined) === normalized.transferPairId &&
    (p.sourceStorageLabel ?? undefined) === normalized.sourceStorageLabel &&
    (p.sourceStorageType ?? undefined) === normalized.sourceStorageType
    ? p
    : normalized;
}

export function spotCostBasis(p: Pick<SpotPurchase, 'amount' | 'purchasePrice'>): number {
  return p.amount * p.purchasePrice;
}

export function spotProceeds(p: Pick<SpotPurchase, 'amount' | 'purchasePrice'>): number {
  return p.amount * p.purchasePrice;
}

export function spotCurrentValue(amount: number, currentPrice?: number): number | null {
  if (currentPrice == null || currentPrice <= 0 || amount <= 0) return null;
  return amount * currentPrice;
}

export function spotPriceChangePct(entryPrice: number, currentPrice?: number): number | null {
  if (currentPrice == null || entryPrice <= 0) return null;
  return ((currentPrice - entryPrice) / entryPrice) * 100;
}

export function spotPnlUsd(
  p: Pick<SpotPurchase, 'amount' | 'purchasePrice' | 'side'>,
  currentPrice?: number,
): number | null {
  if (isSpotSale(p) || spotSide(p) === 'transfer_out') return null;
  const current = spotCurrentValue(p.amount, currentPrice);
  if (current == null) return null;
  return current - spotCostBasis(p);
}

export function applySpotTransaction(state: SpotLotState, tx: SpotPurchase): number | undefined {
  const side = spotSide(tx);
  if (side === 'buy' || side === 'transfer_in') {
    state.amount += tx.amount;
    state.cost += spotCostBasis(tx);
    if (side === 'buy') state.buyCount += 1;
    return undefined;
  }

  if (side === 'transfer_out') {
    const avg = state.amount > SIZE_EPS ? state.cost / state.amount : tx.purchasePrice;
    const movedCost = tx.amount * avg;
    state.amount = Math.max(0, state.amount - tx.amount);
    state.cost = Math.max(0, state.cost - movedCost);
    return undefined;
  }

  const avg = state.amount > SIZE_EPS ? state.cost / state.amount : tx.purchasePrice;
  const soldCost = tx.amount * avg;
  const realized = spotProceeds(tx) - soldCost;
  state.realizedPnl += realized;
  state.amount = Math.max(0, state.amount - tx.amount);
  state.cost = Math.max(0, state.cost - soldCost);
  state.sellCount += 1;
  return realized;
}

function compareSpotTransactionsWithIndex(
  indexById: Map<string, number>,
  a: SpotPurchase,
  b: SpotPurchase,
): number {
  const byDate = a.purchaseDate.localeCompare(b.purchaseDate);
  if (byDate !== 0) return byDate;
  const bySide = spotSideSortOrder(spotSide(a)) - spotSideSortOrder(spotSide(b));
  if (bySide !== 0) return bySide;

  const timeA = a.purchaseTime?.trim();
  const timeB = b.purchaseTime?.trim();
  if (timeA && timeB) {
    const byTime = timeA.localeCompare(timeB);
    if (byTime !== 0) return byTime;
  }

  const createdA = a.createdAt?.trim();
  const createdB = b.createdAt?.trim();
  if (createdA && createdB) {
    const byCreated = createdA.localeCompare(createdB);
    if (byCreated !== 0) return byCreated;
  }

  const idxA = indexById.get(a.id) ?? 0;
  const idxB = indexById.get(b.id) ?? 0;
  return idxB - idxA;
}

/** Сортировка транзакций по дате, стороне и хронологии создания (prepend: старше = больше индекс). */
export function createSpotTransactionComparator(
  transactions: SpotPurchase[],
): (a: SpotPurchase, b: SpotPurchase) => number {
  const indexById = new Map<string, number>();
  transactions.forEach((tx, index) => indexById.set(tx.id, index));
  return (a, b) => compareSpotTransactionsWithIndex(indexById, a, b);
}

export function computeSpotLotState(transactions: SpotPurchase[]): SpotLotState {
  const state: SpotLotState = {
    amount: 0,
    cost: 0,
    realizedPnl: 0,
    buyCount: 0,
    sellCount: 0,
  };
  const sorted = [...transactions].sort(createSpotTransactionComparator(transactions));
  for (const tx of sorted) applySpotTransaction(state, tx);
  return state;
}

export function enrichSpotTransactions(transactions: SpotPurchase[]): SpotPurchaseEnriched[] {
  const state: SpotLotState = {
    amount: 0,
    cost: 0,
    realizedPnl: 0,
    buyCount: 0,
    sellCount: 0,
  };
  const lotsByGroup = new Map<string, Array<{ amount: number; price: number }>>();
  const sorted = [...transactions].sort(createSpotTransactionComparator(transactions));

  return sorted.map((tx) => {
    const realizedPnl = applySpotTransaction(state, tx);
    let positionPnl: number | undefined;
    const groupKey = spotInventoryGroupKey(tx);
    const lots = lotsByGroup.get(groupKey) ?? [];

    if (isSpotInventoryIn(tx)) {
      lots.push({ amount: tx.amount, price: tx.purchasePrice });
      lotsByGroup.set(groupKey, lots);
      positionPnl = undefined;
    } else if (isSpotSale(tx)) {
      let remaining = tx.amount;
      let matchedPnl = 0;

      for (const lot of lots) {
        if (remaining <= SIZE_EPS) break;
        if (lot.amount <= SIZE_EPS) continue;
        const matchedAmount = Math.min(lot.amount, remaining);
        matchedPnl += matchedAmount * (tx.purchasePrice - lot.price);
        lot.amount -= matchedAmount;
        remaining -= matchedAmount;
      }

      positionPnl = matchedPnl;
      lotsByGroup.set(
        groupKey,
        lots.filter((lot) => lot.amount > SIZE_EPS),
      );
    } else {
      // transfer_out — перенос себестоимости без PnL
      let remaining = tx.amount;
      for (const lot of lots) {
        if (remaining <= SIZE_EPS) break;
        if (lot.amount <= SIZE_EPS) continue;
        const matchedAmount = Math.min(lot.amount, remaining);
        lot.amount -= matchedAmount;
        remaining -= matchedAmount;
      }
      positionPnl = undefined;
      lotsByGroup.set(
        groupKey,
        lots.filter((lot) => lot.amount > SIZE_EPS),
      );
    }

    return {
      ...tx,
      realizedPnl,
      positionPnl,
      balanceAfter: state.amount,
    };
  });
}

/** Покупки, полностью списанные продажами/переводами, скрываем в деталке Spot. */
export function spotVisiblePurchaseIds(transactions: SpotPurchase[]): Set<string> {
  const visible = new Set<string>();
  const lotsByGroup = new Map<string, Array<{ id: string; remaining: number }>>();
  const sorted = [...transactions].sort(createSpotTransactionComparator(transactions));

  for (const tx of sorted) {
    const groupKey = spotInventoryGroupKey(tx);
    if (isSpotInventoryIn(tx)) {
      const lots = lotsByGroup.get(groupKey) ?? [];
      lots.push({ id: tx.id, remaining: tx.amount });
      lotsByGroup.set(groupKey, lots);
      visible.add(tx.id);
      continue;
    }

    visible.add(tx.id);
    if (!isSpotInventoryOut(tx)) continue;

    let remaining = tx.amount;
    const lots = lotsByGroup.get(groupKey) ?? [];
    for (const lot of lots) {
      if (remaining <= SIZE_EPS) break;
      if (lot.remaining <= SIZE_EPS) continue;
      const take = Math.min(lot.remaining, remaining);
      lot.remaining -= take;
      remaining -= take;
      if (lot.remaining <= SPOT_DUST_EPS) visible.delete(lot.id);
    }
    lotsByGroup.set(
      groupKey,
      lots.filter((lot) => lot.remaining > SPOT_DUST_EPS),
    );
  }

  return visible;
}

export function filterSpotDetailPurchases(transactions: SpotPurchase[]): SpotPurchase[] {
  const visible = spotVisiblePurchaseIds(transactions);
  return transactions.filter((tx) => visible.has(tx.id));
}

function spotGroupTransactions(
  purchases: SpotPurchase[],
  groupKey: string,
  options?: { excludeId?: string; excludeTransferPairId?: string },
): SpotPurchase[] {
  const pairId = options?.excludeTransferPairId?.trim();
  const excludeId = options?.excludeId;
  return purchases.filter(
    (p) =>
      spotInventoryGroupKey(p) === groupKey &&
      p.id !== excludeId &&
      (!pairId || p.transferPairId !== pairId),
  );
}

/** Исключить обе ноги перевода с данным `transferPairId` (для edit/replace). */
export function purchasesExcludingTransferPair(
  purchases: SpotPurchase[],
  pairId?: string,
): SpotPurchase[] {
  const id = pairId?.trim();
  if (!id) return purchases;
  return purchases.filter((p) => p.transferPairId !== id);
}

export function spotAvailableAmount(
  purchases: SpotPurchase[],
  groupKey: string,
  excludeId?: string,
  excludeTransferPairId?: string,
): number {
  const txs = spotGroupTransactions(purchases, groupKey, {
    excludeId,
    excludeTransferPairId,
  });
  return computeSpotLotState(txs).amount;
}

export function spotAvgCostBasis(
  purchases: SpotPurchase[],
  groupKey: string,
  excludeId?: string,
  excludeTransferPairId?: string,
): number {
  const txs = spotGroupTransactions(purchases, groupKey, {
    excludeId,
    excludeTransferPairId,
  });
  const state = computeSpotLotState(txs);
  if (state.amount <= SIZE_EPS) return 0;
  return state.cost / state.amount;
}

export type SpotTransferApplyError = 'samePlace' | 'tooMuch' | 'noCost';

/** Чистая замена/добавление перевода в журнал (без alert). */
export function applySpotTransferToPurchases(
  items: SpotPurchase[],
  data: SpotTransferInput,
  replacePairId?: string,
):
  | { ok: true; purchases: SpotPurchase[]; out: SpotPurchaseInput; inn: SpotPurchaseInput }
  | { ok: false; error: SpotTransferApplyError } {
  const pairId = replacePairId?.trim() || data.pairId?.trim();
  const baseItems = pairId ? purchasesExcludingTransferPair(items, pairId) : items;
  const fromKey = spotGroupKey({
    asset: data.asset,
    storageType: data.fromStorageType,
    storageLabel: data.fromStorageLabel,
  });
  const toKey = spotGroupKey({
    asset: data.asset,
    storageType: data.toStorageType,
    storageLabel: data.toStorageLabel,
  });
  if (fromKey === toKey) {
    return { ok: false, error: 'samePlace' };
  }
  const debit = spotTransferDebitAmount(data);
  const available = spotAvailableAmount(baseItems, fromKey);
  if (debit > available + 1e-10) {
    return { ok: false, error: 'tooMuch' };
  }
  const avgCost = spotAvgCostBasis(baseItems, fromKey);
  if (avgCost <= 0) {
    return { ok: false, error: 'noCost' };
  }
  const { out, inn } = buildSpotTransferPair({ ...data, pairId: pairId || data.pairId }, avgCost);
  const createdAt = new Date().toISOString();
  const purchases = [
    normalizeSpotPurchase({
      ...inn,
      id: crypto.randomUUID(),
      createdAt,
    }),
    normalizeSpotPurchase({
      ...out,
      id: crypto.randomUUID(),
      createdAt,
    }),
    ...baseItems,
  ];
  return { ok: true, purchases, out, inn };
}

/** Места с ненулевым остатком по монете — для выбора «где куплено» при продаже. */
export function spotSourceLocationsForAsset(
  purchases: SpotPurchase[],
  asset: string,
  excludeId?: string,
): Array<{ storageType: StorageLocationType; storageLabel: string; available: number }> {
  const normalizedAsset = canonicalPortfolioAsset(asset);
  const groups = groupSpotPurchases(
    purchases.filter((p) => p.id !== excludeId && canonicalPortfolioAsset(p.asset) === normalizedAsset),
  );
  return groups
    .filter((g) => g.totalAmount > SPOT_DUST_EPS)
    .map((g) => ({
      storageType: g.storageType,
      storageLabel: g.storageLabel,
      available: g.totalAmount,
    }))
    .sort((a, b) => a.storageLabel.localeCompare(b.storageLabel, 'ru'));
}

export function spotTransferDebitAmount(input: Pick<SpotTransferInput, 'amount' | 'transferNetworkFee'>): number {
  const amount = roundHoldingAmount(input.amount);
  const fee = roundHoldingAmount(input.transferNetworkFee ?? 0);
  return roundHoldingAmount(amount + fee);
}

export function buildSpotTransferPair(
  input: SpotTransferInput,
  avgCost: number,
): { out: SpotPurchaseInput; inn: SpotPurchaseInput } {
  const pairId = input.pairId?.trim() || crypto.randomUUID();
  const asset = canonicalPortfolioAsset(input.asset);
  const amount = roundHoldingAmount(input.amount);
  const fee = roundHoldingAmount(input.transferNetworkFee ?? 0);
  const outAmount = spotTransferDebitAmount({ amount, transferNetworkFee: fee });
  const movedCost = avgCost * outAmount;
  const inPrice = amount > SIZE_EPS ? movedCost / amount : avgCost;
  const note = input.note?.trim() || undefined;
  const fromDex = input.fromDexWalletAddress?.trim().toLowerCase() || undefined;
  const toDex = input.toDexWalletAddress?.trim().toLowerCase() || undefined;
  return {
    out: {
      asset,
      purchaseDate: input.purchaseDate,
      purchasePrice: avgCost,
      amount: outAmount,
      note,
      transferPairId: pairId,
      storageType: normalizeStorageLocationType(input.fromStorageType),
      storageLabel: input.fromStorageLabel.trim(),
      side: 'transfer_out',
      dexWalletAddress: fromDex,
      transferNetworkFee: fee > SPOT_DUST_EPS ? fee : undefined,
      purchaseTime: input.purchaseTime?.trim() || undefined,
    },
    inn: {
      asset,
      purchaseDate: input.purchaseDate,
      purchasePrice: inPrice,
      amount,
      note,
      transferPairId: pairId,
      storageType: normalizeStorageLocationType(input.toStorageType),
      storageLabel: input.toStorageLabel.trim(),
      side: 'transfer_in',
      dexWalletAddress: toDex,
      purchaseTime: input.purchaseTime?.trim() || undefined,
    },
  };
}

export function spotTransferLegs(
  purchases: SpotPurchase[],
  pairId: string,
): { out?: SpotPurchase; inn?: SpotPurchase } {
  const legs = purchases.filter((p) => p.transferPairId === pairId);
  return {
    out: legs.find((p) => spotSide(p) === 'transfer_out'),
    inn: legs.find((p) => spotSide(p) === 'transfer_in'),
  };
}

export function spotTransferInputFromPair(
  purchases: SpotPurchase[],
  purchase: SpotPurchase,
): SpotTransferInput | null {
  const pairId = purchase.transferPairId?.trim();
  if (!pairId || !isSpotTransfer(purchase)) return null;
  const { out, inn } = spotTransferLegs(purchases, pairId);
  if (!out || !inn) return null;
  const fee = out.transferNetworkFee ?? 0;
  const amount = inn.amount;
  return {
    asset: out.asset,
    purchaseDate: out.purchaseDate,
    amount,
    fromStorageType: out.storageType,
    fromStorageLabel: out.storageLabel,
    toStorageType: inn.storageType,
    toStorageLabel: inn.storageLabel,
    fromDexWalletAddress: out.dexWalletAddress,
    toDexWalletAddress: inn.dexWalletAddress,
    transferNetworkFee: fee > 0 ? fee : undefined,
    note: out.note ?? inn.note,
    pairId,
  };
}

export function countSpotTransfers(purchases: SpotPurchase[]): number {
  const ids = new Set<string>();
  for (const p of purchases) {
    if (spotSide(p) === 'transfer_out' && p.transferPairId) ids.add(p.transferPairId);
  }
  return ids.size;
}

export function spotBuyTransferDestinationLabels(
  purchases: SpotPurchase[],
  buy: SpotPurchase,
): string[] {
  if (spotSide(buy) !== 'buy') return [];
  const fromKey = spotGroupKey(buy);
  const dests = new Set<string>();
  for (const p of purchases) {
    if (spotSide(p) !== 'transfer_out') continue;
    if (p.purchaseDate < buy.purchaseDate) continue;
    if (spotGroupKey(p) !== fromKey) continue;
    const { inn } = spotTransferLegs(purchases, p.transferPairId ?? '');
    if (inn?.storageLabel) dests.add(inn.storageLabel);
  }
  return [...dests].sort((a, b) => a.localeCompare(b, 'ru'));
}

/** Локальная календарная дата YYYY-MM-DD (не UTC). */
export function spotLocalTodayIsoDate(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Черновик нового перевода из покупки (без pairId, покупку не меняет). */
export function buildTransferDraftFromPurchase(
  purchase: SpotPurchase,
  purchases: SpotPurchase[],
  today = spotLocalTodayIsoDate(),
): SpotTransferInput {
  const groupKey = spotInventoryGroupKey(purchase);
  const available = spotAvailableAmount(purchases, groupKey);
  const cap = roundHoldingAmount(purchase.amount);
  const amount = roundHoldingAmount(Math.min(available, cap));
  const fromDex = purchase.dexWalletAddress?.trim().toLowerCase() || undefined;
  return {
    asset: purchase.asset,
    purchaseDate: today,
    amount,
    fromStorageType: normalizeStorageLocationType(purchase.storageType),
    fromStorageLabel: purchase.storageLabel.trim(),
    toStorageType: normalizeStorageLocationType(purchase.storageType),
    toStorageLabel: '',
    fromDexWalletAddress: fromDex,
    toDexWalletAddress: undefined,
  };
}

export function spotPurchaseEditIsDirty(
  initial: SpotPurchase,
  form: SpotPurchaseInput,
  syncPortfolio: boolean,
): boolean {
  const normStr = (s?: string) => s?.trim() ?? '';
  if ((initial.portfolioSynced ?? true) !== syncPortfolio) return true;
  if (canonicalPortfolioAsset(form.asset) !== canonicalPortfolioAsset(initial.asset)) return true;
  if (form.purchaseDate !== initial.purchaseDate) return true;
  if (roundHoldingAmount(form.purchasePrice) !== roundHoldingAmount(initial.purchasePrice)) {
    return true;
  }
  if (roundHoldingAmount(form.amount) !== roundHoldingAmount(initial.amount)) return true;
  if (normalizeStorageLocationType(form.storageType) !== normalizeStorageLocationType(initial.storageType)) {
    return true;
  }
  if (form.storageLabel.trim() !== initial.storageLabel.trim()) return true;
  if (normStr(form.dexWalletAddress).toLowerCase() !== normStr(initial.dexWalletAddress).toLowerCase()) {
    return true;
  }
  if (normStr(form.note) !== normStr(initial.note)) return true;
  return false;
}

export function formatSpotPurchaseDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-');
  if (!y || !m || !d) return isoDate;
  return `${d}.${m}.${y}`;
}

export function formatSpotPnl(value: number | null): string {
  if (value == null) return '—';
  const prefix = value > 0 ? '+' : '';
  return `${prefix}${formatMoney(value)}`;
}

export function formatSpotPct(value: number | null): string {
  if (value == null) return '—';
  return formatPct(value);
}

export function pnlToneClass(value: number | null): string {
  if (value == null || value === 0) return 'text-ink-400';
  return value > 0 ? 'text-success' : 'text-danger';
}

export type SpotPortfolioSummary = {
  entryCount: number;
  assetCount: number;
  positionCount: number;
  totalCost: number;
  totalValue: number;
  totalPnl: number;
  realizedPnl: number;
  pricedCount: number;
};

export type SpotPositionGroup = {
  key: string;
  asset: string;
  storageType: StorageLocationType;
  storageLabel: string;
  totalAmount: number;
  avgPurchasePrice: number;
  totalCost: number;
  realizedPnl: number;
  purchaseCount: number;
  sellCount: number;
  transactionCount: number;
  firstPurchaseDate: string;
  lastPurchaseDate: string;
};

export type SpotAssetGroup = {
  asset: string;
  placeLabels: string[];
  totalAmount: number;
  avgPurchasePrice: number;
  totalCost: number;
  realizedPnl: number;
  purchaseCount: number;
  sellCount: number;
  transferCount: number;
  locations: SpotPositionGroup[];
};

export function spotGroupKey(
  p: Pick<SpotPurchase, 'asset' | 'storageType' | 'storageLabel'>,
): string {
  return `${canonicalPortfolioAsset(p.asset)}|${storageLocationKey(p)}`;
}

/** Группа остатка: для продажи — место покупки (source), иначе место записи. */
export function spotInventoryGroupKey(
  p: Pick<
    SpotPurchase,
    | 'asset'
    | 'storageType'
    | 'storageLabel'
    | 'side'
    | 'sourceStorageType'
    | 'sourceStorageLabel'
  >,
): string {
  if (spotSide(p) === 'sell' && p.sourceStorageLabel?.trim()) {
    return spotGroupKey({
      asset: p.asset,
      storageType: normalizeStorageLocationType(p.sourceStorageType ?? p.storageType),
      storageLabel: p.sourceStorageLabel.trim(),
    });
  }
  return spotGroupKey(p);
}

export function groupSpotPurchases(
  purchases: SpotPurchase[],
  options?: SpotGroupingOptions,
): SpotPositionGroup[] {
  const byGroup = new Map<string, SpotPurchase[]>();
  for (const p of purchases) {
    const key = spotInventoryGroupKey(p);
    const list = byGroup.get(key);
    if (list) list.push(p);
    else byGroup.set(key, [p]);
  }

  const groups: SpotPositionGroup[] = [];
  for (const [key, txs] of byGroup) {
    const state = computeSpotLotState(txs);
    if (!shouldIncludeSpotLot(state, options)) continue;

    const dates = txs.map((tx) => tx.purchaseDate).sort();
    const first = txs[0];
    const inventoryLoc =
      txs.find((tx) => isSpotInventoryIn(tx)) ??
      txs.find((tx) => spotSide(tx) === 'sell' && Boolean(tx.sourceStorageLabel?.trim())) ??
      first;
    const storageType =
      spotSide(inventoryLoc) === 'sell' && inventoryLoc.sourceStorageLabel?.trim()
        ? normalizeStorageLocationType(
            inventoryLoc.sourceStorageType ?? inventoryLoc.storageType,
          )
        : inventoryLoc.storageType;
    const storageLabel =
      spotSide(inventoryLoc) === 'sell' && inventoryLoc.sourceStorageLabel?.trim()
        ? inventoryLoc.sourceStorageLabel.trim()
        : inventoryLoc.storageLabel;
    groups.push({
      key,
      asset: canonicalPortfolioAsset(first.asset),
      storageType,
      storageLabel,
      totalAmount: state.amount,
      avgPurchasePrice: state.amount > SIZE_EPS ? state.cost / state.amount : 0,
      totalCost: state.cost,
      realizedPnl: state.realizedPnl,
      purchaseCount: state.buyCount,
      sellCount: state.sellCount,
      transactionCount: state.buyCount + state.sellCount,
      firstPurchaseDate: dates[0] ?? first.purchaseDate,
      lastPurchaseDate: dates[dates.length - 1] ?? first.purchaseDate,
    });
  }

  return groups.sort((a, b) => {
    const byAsset = a.asset.localeCompare(b.asset, 'ru');
    if (byAsset !== 0) return byAsset;
    return a.storageLabel.localeCompare(b.storageLabel, 'ru');
  });
}

export function groupSpotByAsset(
  purchases: SpotPurchase[],
  options?: SpotGroupingOptions,
): SpotAssetGroup[] {
  const labelsByAsset = new Map<string, Set<string>>();
  const assetsSet = new Set<string>();

  for (const p of purchases) {
    const asset = canonicalPortfolioAsset(p.asset);
    assetsSet.add(asset);
    const labels = labelsByAsset.get(asset) ?? new Set<string>();
    const label = p.storageLabel.trim();
    if (label) labels.add(label);
    const sourceLabel = p.sourceStorageLabel?.trim();
    if (sourceLabel) labels.add(sourceLabel);
    if (labels.size > 0) labelsByAsset.set(asset, labels);
  }

  const locations = groupSpotPurchases(purchases, options);
  const locationsByAsset = new Map<string, SpotPositionGroup[]>();
  for (const loc of locations) {
    const list = locationsByAsset.get(loc.asset) ?? [];
    list.push(loc);
    locationsByAsset.set(loc.asset, list);
  }

  const assets: SpotAssetGroup[] = [];
  for (const asset of assetsSet) {
    const assetTxs = purchases.filter((p) => canonicalPortfolioAsset(p.asset) === asset);
    const state = computeSpotLotState(assetTxs);
    if (!shouldIncludeSpotLot(state, options)) continue;

    const assetTransfers = new Set(
      assetTxs
        .filter((tx) => spotSide(tx) === 'transfer_out' && tx.transferPairId)
        .map((tx) => tx.transferPairId as string),
    );
    assets.push({
      asset,
      placeLabels: [...(labelsByAsset.get(asset) ?? [])].sort((a, b) => a.localeCompare(b, 'ru')),
      totalAmount: state.amount,
      avgPurchasePrice: state.amount > SIZE_EPS ? state.cost / state.amount : 0,
      totalCost: state.cost,
      realizedPnl: state.realizedPnl,
      purchaseCount: state.buyCount,
      sellCount: state.sellCount,
      transferCount: assetTransfers.size,
      locations: locationsByAsset.get(asset) ?? [],
    });
  }

  return assets.sort((a, b) => a.asset.localeCompare(b.asset, 'ru'));
}

export function summarizeSpotPurchases(
  purchases: SpotPurchase[],
  getPrice: (asset: string) => number | undefined,
  options?: SpotGroupingOptions,
): SpotPortfolioSummary {
  let totalCost = 0;
  let totalValue = 0;
  let unrealizedPnl = 0;
  let realizedPnl = 0;
  let pricedCount = 0;
  const assets = new Set<string>();
  const groups = groupSpotPurchases(purchases, options);

  for (const group of groups) {
    assets.add(group.asset);
    totalCost += group.totalCost;
    realizedPnl += group.realizedPnl;
    const price = getPrice(group.asset);
    const value = spotCurrentValue(group.totalAmount, price);
    if (value != null && group.totalAmount > SPOT_DUST_EPS) {
      totalValue += value;
      unrealizedPnl += value - group.totalCost;
      pricedCount += 1;
    }
  }

  return {
    entryCount: purchases.length,
    assetCount: assets.size,
    positionCount: groups.filter((group) =>
      options?.hideZeroBalance === false
        ? group.transactionCount > 0
        : group.totalAmount > SPOT_DUST_EPS,
    ).length,
    totalCost,
    totalValue,
    totalPnl: unrealizedPnl + realizedPnl,
    realizedPnl,
    pricedCount,
  };
}

export function parseSpotPurchase(raw: unknown): SpotPurchase | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Partial<SpotPurchase>;
  if (!p.id || typeof p.id !== 'string') return null;
  if (!p.asset || typeof p.asset !== 'string') return null;
  if (!p.purchaseDate || typeof p.purchaseDate !== 'string') return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.purchaseDate)) return null;
  const storageType = p.storageType;
  if (!storageType || !(storageType in STORAGE_TYPE_LABELS)) return null;
  if (!p.storageLabel || typeof p.storageLabel !== 'string') return null;
  if (typeof p.purchasePrice !== 'number' || p.purchasePrice <= 0) return null;
  if (typeof p.amount !== 'number' || p.amount <= 0) return null;
  const side: SpotLotSide =
    p.side === 'sell'
      ? 'sell'
      : p.side === 'transfer_out'
        ? 'transfer_out'
        : p.side === 'transfer_in'
          ? 'transfer_in'
          : 'buy';
  const dexWalletAddress =
    typeof p.dexWalletAddress === 'string' && p.dexWalletAddress.trim()
      ? p.dexWalletAddress.trim().toLowerCase()
      : undefined;
  const transferPairId =
    typeof p.transferPairId === 'string' && p.transferPairId.trim()
      ? p.transferPairId.trim()
      : undefined;
  const transferNetworkFee =
    typeof p.transferNetworkFee === 'number' && p.transferNetworkFee >= 0
      ? roundHoldingAmount(p.transferNetworkFee)
      : undefined;
  return normalizeSpotPurchase({
    id: p.id,
    asset: p.asset.trim().toUpperCase(),
    purchaseDate: p.purchaseDate,
    storageType,
    storageLabel: p.storageLabel.trim(),
    purchasePrice: p.purchasePrice,
    amount: roundHoldingAmount(p.amount),
    side,
    note: p.note?.trim() || undefined,
    dexWalletAddress,
    portfolioSynced: p.portfolioSynced === true ? true : undefined,
    transferPairId,
    transferNetworkFee: transferNetworkFee && transferNetworkFee > 0 ? transferNetworkFee : undefined,
    sourceStorageType:
      typeof p.sourceStorageLabel === 'string' && p.sourceStorageLabel.trim()
        ? normalizeStorageLocationType(p.sourceStorageType ?? storageType)
        : undefined,
    sourceStorageLabel:
      typeof p.sourceStorageLabel === 'string' && p.sourceStorageLabel.trim()
        ? p.sourceStorageLabel.trim()
        : undefined,
    purchaseTime:
      typeof p.purchaseTime === 'string' && /^\d{2}:\d{2}(:\d{2})?$/.test(p.purchaseTime.trim())
        ? p.purchaseTime.trim()
        : undefined,
    createdAt:
      typeof p.createdAt === 'string' && p.createdAt.trim() ? p.createdAt.trim() : undefined,
  });
}

export function formatSpotAmountInput(amount: number): string {
  if (!(amount > 0)) return '';
  return formatHoldingAmount(amount);
}

export { formatHoldingAmount as formatSpotAmount, formatPrice, formatMoney };

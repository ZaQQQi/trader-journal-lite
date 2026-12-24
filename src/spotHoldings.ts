import {
  canonicalPortfolioAsset,
  normalizeStorageLocationType,
  storageLocationKey,
  type StorageLocationType,
} from '@/portfolioTypes';
import {
  SPOT_DUST_EPS,
  applySpotTransaction,
  createSpotTransactionComparator,
  isSpotInventoryOut,
  spotCostBasis,
  spotCurrentValue,
  spotInventoryGroupKey,
  type SpotLotState,
  type SpotPurchase,
} from '@/spotTypes';

const SIZE_EPS = 1e-10;

export type SpotHoldingTxMeta = {
  holdingGroupKey: string;
  holdingAfter: number;
  avgHoldingPrice: number;
  overSold: boolean;
  overSoldShortfall: number;
  addressMismatch: boolean;
};

export type SpotHoldingGroupRow = {
  key: string;
  asset: string;
  storageType: StorageLocationType;
  storageLabel: string;
  dexWalletAddress?: string;
  amount: number;
  avgPrice: number;
  cost: number;
  currentValue: number | null;
  unrealizedPnl: number | null;
  unrealizedPnlPct: number | null;
  overSold: boolean;
  warningTxIds: string[];
};

export type SpotHoldingAssetTotal = {
  asset: string;
  amount: number;
  cost: number;
  currentValue: number | null;
  unrealizedPnl: number | null;
  unrealizedPnlPct: number | null;
};

export type SpotHoldingsSnapshot = {
  byTransactionId: Map<string, SpotHoldingTxMeta>;
  groups: SpotHoldingGroupRow[];
  byGroupKey: Map<string, SpotHoldingGroupRow>;
  assetTotal?: SpotHoldingAssetTotal;
};

/** Локация группы остатка — как spotInventoryGroupKey, без кошелька. */
export function spotHoldingLocationKey(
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
  return spotInventoryGroupKey(p);
}

function walletSuffix(address?: string): string | undefined {
  const w = address?.trim().toLowerCase();
  return w || undefined;
}

function parseHoldingGroupKey(key: string): {
  storageType: StorageLocationType;
  storageLabel: string;
  dexWalletAddress?: string;
} {
  const walletMarker = '|wallet:';
  let locPart = key;
  let dexWalletAddress: string | undefined;
  const walletIdx = key.indexOf(walletMarker);
  if (walletIdx >= 0) {
    locPart = key.slice(0, walletIdx);
    dexWalletAddress = key.slice(walletIdx + walletMarker.length) || undefined;
  }
  const pipe = locPart.indexOf('|');
  const locKey = pipe >= 0 ? locPart.slice(pipe + 1) : locPart;
  const colon = locKey.indexOf(':');
  if (colon < 0) {
    return {
      storageType: 'exchange',
      storageLabel: locKey,
      dexWalletAddress,
    };
  }
  return {
    storageType: normalizeStorageLocationType(locKey.slice(0, colon) as StorageLocationType),
    storageLabel: locKey.slice(colon + 1),
    dexWalletAddress,
  };
}

function resolveHoldingGroupKey(
  tx: SpotPurchase,
  states: Map<string, SpotLotState>,
): { key: string; addressMismatch: boolean } {
  const locKey = spotHoldingLocationKey(tx);
  const wallet = walletSuffix(tx.dexWalletAddress);
  if (wallet) {
    return { key: `${locKey}|wallet:${wallet}`, addressMismatch: false };
  }

  if (isSpotInventoryOut(tx)) {
    const activeWalletKeys = [...states.keys()].filter((k) => {
      if (!k.startsWith(`${locKey}|wallet:`)) return false;
      return (states.get(k)?.amount ?? 0) > SPOT_DUST_EPS;
    });
    if (activeWalletKeys.length === 1) {
      return { key: activeWalletKeys[0]!, addressMismatch: false };
    }
    if (activeWalletKeys.length > 1) {
      return { key: locKey, addressMismatch: true };
    }
  }

  return { key: locKey, addressMismatch: false };
}

function dustAmount(amount: number): number {
  return Math.abs(amount) <= SPOT_DUST_EPS ? 0 : amount;
}

function finalizeLotState(state: SpotLotState): { amount: number; avgPrice: number; cost: number } {
  const amount = dustAmount(state.amount);
  const cost = amount <= SPOT_DUST_EPS ? 0 : state.cost;
  const avgPrice = amount > SIZE_EPS ? cost / amount : 0;
  return { amount, avgPrice, cost };
}

export function computeSpotHoldings(
  transactions: SpotPurchase[],
  getPrice?: (asset: string) => number | undefined,
  assetFilter?: string,
): SpotHoldingsSnapshot {
  const sorted = [...transactions].sort(createSpotTransactionComparator(transactions));
  const states = new Map<string, SpotLotState>();
  const byTransactionId = new Map<string, SpotHoldingTxMeta>();
  const warningTxIdsByGroup = new Map<string, Set<string>>();

  for (const tx of sorted) {
    if (assetFilter && canonicalPortfolioAsset(tx.asset) !== canonicalPortfolioAsset(assetFilter)) {
      continue;
    }

    const { key, addressMismatch } = resolveHoldingGroupKey(tx, states);
    const state =
      states.get(key) ??
      ({
        amount: 0,
        cost: 0,
        realizedPnl: 0,
        buyCount: 0,
        sellCount: 0,
      } satisfies SpotLotState);

    const amountBefore = state.amount;
    applySpotTransaction(state, tx);

    let overSold = false;
    let overSoldShortfall = 0;
    if (isSpotInventoryOut(tx) && tx.amount > amountBefore + SIZE_EPS) {
      overSold = true;
      overSoldShortfall = tx.amount - Math.max(0, amountBefore);
      const warnings = warningTxIdsByGroup.get(key) ?? new Set<string>();
      warnings.add(tx.id);
      warningTxIdsByGroup.set(key, warnings);
    }
    if (addressMismatch) {
      const warnings = warningTxIdsByGroup.get(key) ?? new Set<string>();
      warnings.add(tx.id);
      warningTxIdsByGroup.set(key, warnings);
    }

    states.set(key, state);
    const finalized = finalizeLotState(state);
    byTransactionId.set(tx.id, {
      holdingGroupKey: key,
      holdingAfter: finalized.amount,
      avgHoldingPrice: finalized.avgPrice,
      overSold,
      overSoldShortfall,
      addressMismatch,
    });
  }

  const groups: SpotHoldingGroupRow[] = [];
  for (const [key, state] of states) {
    const finalized = finalizeLotState(state);
    const pipe = key.indexOf('|');
    const asset = pipe >= 0 ? key.slice(0, pipe) : canonicalPortfolioAsset(transactions[0]?.asset ?? '');
    const parsed = parseHoldingGroupKey(key);
    const price = getPrice?.(asset);
    const currentValue = spotCurrentValue(finalized.amount, price);
    const unrealizedPnl =
      currentValue != null && finalized.amount > SPOT_DUST_EPS
        ? currentValue - finalized.cost
        : null;
    const unrealizedPnlPct =
      unrealizedPnl != null && finalized.cost > SIZE_EPS
        ? (unrealizedPnl / finalized.cost) * 100
        : null;
    const warnings = warningTxIdsByGroup.get(key);
    groups.push({
      key,
      asset,
      storageType: normalizeStorageLocationType(parsed.storageType),
      storageLabel: parsed.storageLabel,
      dexWalletAddress: parsed.dexWalletAddress,
      amount: finalized.amount,
      avgPrice: finalized.avgPrice,
      cost: finalized.cost,
      currentValue,
      unrealizedPnl,
      unrealizedPnlPct,
      overSold: Boolean(warnings?.size),
      warningTxIds: warnings ? [...warnings] : [],
    });
  }

  groups.sort((a, b) => {
    const byAsset = a.asset.localeCompare(b.asset, 'ru');
    if (byAsset !== 0) return byAsset;
    const byPlace = a.storageLabel.localeCompare(b.storageLabel, 'ru');
    if (byPlace !== 0) return byPlace;
    return (a.dexWalletAddress ?? '').localeCompare(b.dexWalletAddress ?? '');
  });

  const byGroupKey = new Map(groups.map((g) => [g.key, g]));

  let assetTotal: SpotHoldingAssetTotal | undefined;
  if (assetFilter) {
    const asset = canonicalPortfolioAsset(assetFilter);
    const openGroups = groups.filter((g) => g.amount > SPOT_DUST_EPS);
    const amount = openGroups.reduce((s, g) => s + g.amount, 0);
    const cost = openGroups.reduce((s, g) => s + g.cost, 0);
    const price = getPrice?.(asset);
    const currentValue = spotCurrentValue(amount, price);
    const unrealizedPnl =
      currentValue != null && amount > SPOT_DUST_EPS ? currentValue - cost : null;
    const unrealizedPnlPct =
      unrealizedPnl != null && cost > SIZE_EPS ? (unrealizedPnl / cost) * 100 : null;
    assetTotal = { asset, amount, cost, currentValue, unrealizedPnl, unrealizedPnlPct };
  }

  return { byTransactionId, groups, byGroupKey, assetTotal };
}

export function spotHoldingGroupCurrentAmount(
  snapshot: SpotHoldingsSnapshot,
  groupKey: string,
): number {
  return snapshot.byGroupKey.get(groupKey)?.amount ?? 0;
}

export function filterSpotHoldingGroupsForSummary(
  groups: SpotHoldingGroupRow[],
  options?: {
    storageType?: StorageLocationType | '';
    locationKey?: string;
    hideZero?: boolean;
  },
): SpotHoldingGroupRow[] {
  let rows = groups;
  if (options?.hideZero !== false) {
    rows = rows.filter((g) => g.amount > SPOT_DUST_EPS);
  }
  if (options?.storageType) {
    rows = rows.filter((g) => g.storageType === options.storageType);
  }
  if (options?.locationKey) {
    rows = rows.filter((g) => storageLocationKey(g) === options.locationKey);
  }
  return rows;
}

export function spotHoldingInvestedCost(p: Pick<SpotPurchase, 'amount' | 'purchasePrice'>): number {
  return spotCostBasis(p);
}
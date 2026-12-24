import {
  canonicalPortfolioAsset,
  roundHoldingAmount,
  storageLocationKey,
  type CryptoHolding,
  type StorageLocationType,
} from '@/portfolioTypes';
import { computeSpotHoldings } from '@/spotHoldings';
import {
  SPOT_DUST_EPS,
  spotLocalTodayIsoDate,
  type SpotPurchase,
  type SpotTransferInput,
} from '@/spotTypes';

/** Относительная погрешность сверки Spot vs Портфель */
export const SPOT_PORTFOLIO_REL_EPS = 1e-6;

export type SpotPortfolioReconcileStatus =
  | 'match'
  | 'mismatch'
  | 'spotOnly'
  | 'portfolioOnly';

export type SpotPortfolioReconcileRow = {
  key: string;
  asset: string;
  storageType: StorageLocationType;
  storageLabel: string;
  spotAmount: number;
  portfolioAmount: number;
  delta: number;
  status: SpotPortfolioReconcileStatus;
};

export function spotPortfolioAmountsMatch(spot: number, portfolio: number): boolean {
  const delta = Math.abs(spot - portfolio);
  if (delta <= SPOT_DUST_EPS) return true;
  const scale = Math.max(Math.abs(spot), Math.abs(portfolio), SPOT_DUST_EPS);
  return delta / scale <= SPOT_PORTFOLIO_REL_EPS;
}

function holdingAmountByKey(holdings: CryptoHolding[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const h of holdings) {
    const asset = canonicalPortfolioAsset(h.asset);
    const key = `${asset}|${storageLocationKey(h)}`;
    map.set(key, (map.get(key) ?? 0) + h.amount);
  }
  return map;
}

/** Остатки Spot по storageLocationKey (сумма кошельков DEX на одном лейбле). */
export function spotAmountsByPortfolioLocation(
  purchases: SpotPurchase[],
  assetFilter?: string,
): Map<string, { asset: string; storageType: StorageLocationType; storageLabel: string; amount: number }> {
  const snap = computeSpotHoldings(purchases, undefined, assetFilter);
  const map = new Map<
    string,
    { asset: string; storageType: StorageLocationType; storageLabel: string; amount: number }
  >();
  for (const group of snap.groups) {
    const key = `${group.asset}|${storageLocationKey(group)}`;
    const prev = map.get(key);
    if (prev) {
      prev.amount += group.amount;
    } else {
      map.set(key, {
        asset: group.asset,
        storageType: group.storageType,
        storageLabel: group.storageLabel,
        amount: group.amount,
      });
    }
  }
  return map;
}

export function reconcileSpotWithPortfolio(
  purchases: SpotPurchase[],
  holdings: CryptoHolding[],
  assetFilter?: string,
): SpotPortfolioReconcileRow[] {
  const spotByKey = spotAmountsByPortfolioLocation(purchases, assetFilter);
  const portfolioByKey = holdingAmountByKey(holdings);
  const keys = new Set([...spotByKey.keys(), ...portfolioByKey.keys()]);
  const rows: SpotPortfolioReconcileRow[] = [];

  for (const key of keys) {
    const spotEntry = spotByKey.get(key);
    const asset = spotEntry?.asset ?? key.split('|')[0] ?? '';
    if (assetFilter && canonicalPortfolioAsset(asset) !== canonicalPortfolioAsset(assetFilter)) {
      continue;
    }
    const spotAmount = spotEntry?.amount ?? 0;
    const portfolioAmount = portfolioByKey.get(key) ?? 0;
    const spotDust = spotAmount <= SPOT_DUST_EPS;
    const portfolioDust = portfolioAmount <= SPOT_DUST_EPS;
    let status: SpotPortfolioReconcileStatus;
    if (spotDust && portfolioDust) continue;
    if (spotDust && !portfolioDust) status = 'portfolioOnly';
    else if (!spotDust && portfolioDust) status = 'spotOnly';
    else if (spotPortfolioAmountsMatch(spotAmount, portfolioAmount)) status = 'match';
    else status = 'mismatch';

    const locKey = key.includes('|') ? key.slice(key.indexOf('|') + 1) : key;
    const colon = locKey.indexOf(':');
    const storageType = (colon >= 0 ? locKey.slice(0, colon) : 'exchange') as StorageLocationType;
    const storageLabel = colon >= 0 ? locKey.slice(colon + 1) : locKey;

    rows.push({
      key,
      asset: spotEntry?.asset ?? canonicalPortfolioAsset(asset),
      storageType: spotEntry?.storageType ?? storageType,
      storageLabel: spotEntry?.storageLabel ?? storageLabel,
      spotAmount: spotDust ? 0 : spotAmount,
      portfolioAmount: portfolioDust ? 0 : portfolioAmount,
      delta: spotAmount - portfolioAmount,
      status,
    });
  }

  return rows.sort((a, b) => {
    const byAsset = a.asset.localeCompare(b.asset, 'ru');
    if (byAsset !== 0) return byAsset;
    return a.storageLabel.localeCompare(b.storageLabel, 'ru');
  });
}

export function assetHasPortfolioReconcileMismatch(
  purchases: SpotPurchase[],
  holdings: CryptoHolding[],
  asset: string,
): boolean {
  const rows = reconcileSpotWithPortfolio(purchases, holdings, asset);
  return rows.some((r) => r.status === 'mismatch' || r.status === 'spotOnly' || r.status === 'portfolioOnly');
}

function rowPlaceKey(row: Pick<SpotPortfolioReconcileRow, 'key'>): string {
  return row.key;
}

function isPortfolioExcessRow(r: SpotPortfolioReconcileRow): boolean {
  return r.status === 'portfolioOnly' || (r.status === 'mismatch' && r.delta < 0);
}

function isSpotExcessRow(r: SpotPortfolioReconcileRow): boolean {
  return r.status === 'spotOnly' || (r.status === 'mismatch' && r.delta > 0);
}

/** Черновик перевода для кнопки «Создать перевод» (не сохраняет, from ≠ to). */
export function buildReconcileTransferDraft(
  row: { asset: string; storageType: StorageLocationType; storageLabel: string; key?: string },
  rec: SpotPortfolioReconcileRow,
  reconcileRows: SpotPortfolioReconcileRow[],
  today = spotLocalTodayIsoDate(),
): SpotTransferInput | null {
  if (rec.status === 'match') return null;
  const amount = roundHoldingAmount(Math.abs(rec.delta));
  if (amount <= SPOT_DUST_EPS) return null;

  const rowKey =
    row.key ?? `${row.asset}|${storageLocationKey(row)}`;
  const assetCanon = canonicalPortfolioAsset(row.asset);
  const sameAsset = (r: SpotPortfolioReconcileRow) =>
    canonicalPortfolioAsset(r.asset) === assetCanon;

  const spotExcessAtRow = isSpotExcessRow(rec);
  const portfolioExcessAtRow = isPortfolioExcessRow(rec);

  if (spotExcessAtRow) {
    const candidates = reconcileRows.filter(
      (r) => sameAsset(r) && rowPlaceKey(r) !== rowKey && isPortfolioExcessRow(r),
    );
    let toStorageType = row.storageType;
    let toStorageLabel = '';
    if (candidates.length === 1) {
      toStorageType = candidates[0].storageType;
      toStorageLabel = candidates[0].storageLabel;
    }
    const fromKey = storageLocationKey({
      storageType: row.storageType,
      storageLabel: row.storageLabel,
    });
    const toKey = toStorageLabel
      ? storageLocationKey({ storageType: toStorageType, storageLabel: toStorageLabel })
      : '';
    if (toStorageLabel && fromKey === toKey) return null;
    return {
      asset: row.asset,
      purchaseDate: today,
      amount,
      fromStorageType: row.storageType,
      fromStorageLabel: row.storageLabel,
      toStorageType,
      toStorageLabel,
    };
  }

  if (portfolioExcessAtRow) {
    const candidates = reconcileRows.filter(
      (r) => sameAsset(r) && rowPlaceKey(r) !== rowKey && isSpotExcessRow(r),
    );
    let fromStorageType = row.storageType;
    let fromStorageLabel = '';
    if (candidates.length === 1) {
      fromStorageType = candidates[0].storageType;
      fromStorageLabel = candidates[0].storageLabel;
    }
    const toKey = storageLocationKey({
      storageType: row.storageType,
      storageLabel: row.storageLabel,
    });
    const fromKey = fromStorageLabel
      ? storageLocationKey({ storageType: fromStorageType, storageLabel: fromStorageLabel })
      : '';
    if (fromStorageLabel && fromKey === toKey) return null;
    return {
      asset: row.asset,
      purchaseDate: today,
      amount,
      fromStorageType,
      fromStorageLabel,
      toStorageType: row.storageType,
      toStorageLabel: row.storageLabel,
    };
  }

  return null;
}
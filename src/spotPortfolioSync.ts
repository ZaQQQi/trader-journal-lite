import {
  canonicalPortfolioAsset,
  normalizeHolding,
  normalizeStorageLocationType,
  roundHoldingAmount,
  storageLocationKey,
  type CryptoHolding,
  type StorageLocationType,
} from '@/portfolioTypes';
import { isSpotInventoryIn, spotProceeds, spotSide, type SpotPurchase } from '@/spotTypes';

const EPS = 1e-10;

/** Выручка от spot-продажи в Portfolio идёт как USDT на место продажи. */
export const SPOT_SALE_PROCEEDS_ASSET = 'USDT';

export type SpotPortfolioPurchase = Pick<
  SpotPurchase,
  | 'asset'
  | 'amount'
  | 'purchasePrice'
  | 'storageType'
  | 'storageLabel'
  | 'side'
  | 'note'
  | 'sourceStorageType'
  | 'sourceStorageLabel'
>;

export type SpotPortfolioSyncMode = 'apply' | 'reverse';

export type SpotPortfolioSyncResult = {
  holdings: CryptoHolding[];
  error?: 'portfolioNotFound' | 'portfolioInsufficient';
};

type PortfolioLocation = {
  storageType: StorageLocationType;
  storageLabel: string;
};

function inventoryLocationOf(purchase: SpotPortfolioPurchase): PortfolioLocation {
  if (spotSide(purchase) === 'sell' && purchase.sourceStorageLabel?.trim()) {
    return {
      storageType: normalizeStorageLocationType(
        purchase.sourceStorageType ?? purchase.storageType,
      ),
      storageLabel: purchase.sourceStorageLabel.trim(),
    };
  }
  return {
    storageType: normalizeStorageLocationType(purchase.storageType),
    storageLabel: purchase.storageLabel.trim(),
  };
}

function saleLocationOf(purchase: SpotPortfolioPurchase): PortfolioLocation {
  return {
    storageType: normalizeStorageLocationType(purchase.storageType),
    storageLabel: purchase.storageLabel.trim(),
  };
}

function holdingKey(asset: string, loc: PortfolioLocation): string {
  return `${canonicalPortfolioAsset(asset)}|${storageLocationKey(loc)}`;
}

function findHoldingIndex(
  holdings: CryptoHolding[],
  asset: string,
  loc: PortfolioLocation,
): number {
  const key = holdingKey(asset, loc);
  return holdings.findIndex(
    (h) => `${canonicalPortfolioAsset(h.asset)}|${storageLocationKey(h)}` === key,
  );
}

function applyAmountDelta(
  holdings: CryptoHolding[],
  asset: string,
  loc: PortfolioLocation,
  delta: number,
  note?: string,
): SpotPortfolioSyncResult {
  if (Math.abs(delta) <= EPS) return { holdings };

  const idx = findHoldingIndex(holdings, asset, loc);

  if (delta > 0) {
    if (idx >= 0) {
      const next = roundHoldingAmount(holdings[idx].amount + delta);
      return {
        holdings: holdings.map((h, i) => (i === idx ? { ...h, amount: next } : h)),
      };
    }
    return {
      holdings: [
        normalizeHolding({
          id: crypto.randomUUID(),
          asset: canonicalPortfolioAsset(asset),
          amount: delta,
          storageType: loc.storageType,
          storageLabel: loc.storageLabel,
          note: note?.trim() || undefined,
        }),
        ...holdings,
      ],
    };
  }

  if (idx < 0) {
    return { holdings, error: 'portfolioNotFound' };
  }

  const next = roundHoldingAmount(holdings[idx].amount + delta);
  if (next <= EPS) {
    return { holdings: holdings.filter((_, i) => i !== idx) };
  }
  if (next < -EPS) {
    return { holdings, error: 'portfolioInsufficient' };
  }

  return {
    holdings: holdings.map((h, i) => (i === idx ? { ...h, amount: next } : h)),
  };
}

function signedAssetDelta(purchase: SpotPortfolioPurchase, mode: SpotPortfolioSyncMode): number {
  const sign = isSpotInventoryIn(purchase) ? 1 : -1;
  const direction = mode === 'apply' ? 1 : -1;
  return roundHoldingAmount(purchase.amount * sign * direction);
}

function signedProceedsDelta(
  purchase: SpotPortfolioPurchase,
  mode: SpotPortfolioSyncMode,
): number {
  const proceeds = roundHoldingAmount(spotProceeds(purchase));
  if (proceeds <= EPS) return 0;
  // apply sell → +USDT; reverse sell → −USDT
  return mode === 'apply' ? proceeds : -proceeds;
}

/** Остаток актива на месте «куда» в Портфеле (0, если записи нет). */
export function portfolioAmountAtTransferDestination(
  holdings: CryptoHolding[],
  asset: string,
  storageType: StorageLocationType,
  storageLabel: string,
): number {
  const loc: PortfolioLocation = {
    storageType: normalizeStorageLocationType(storageType),
    storageLabel: storageLabel.trim(),
  };
  const idx = findHoldingIndex(holdings, asset, loc);
  if (idx < 0) return 0;
  return holdings[idx]!.amount;
}

/** На месте «куда» уже есть ≥ количества перевода (без комиссии) — sync может задвоить. */
export function spotTransferPortfolioAlreadyCounted(
  holdings: CryptoHolding[],
  asset: string,
  toStorageType: StorageLocationType,
  toStorageLabel: string,
  transferAmount: number,
): boolean {
  if (transferAmount <= EPS) return false;
  const existing = portfolioAmountAtTransferDestination(
    holdings,
    asset,
    toStorageType,
    toStorageLabel,
  );
  return existing + EPS >= transferAmount;
}

export function applySpotPortfolioSync(
  holdings: CryptoHolding[],
  purchase: SpotPortfolioPurchase,
  mode: SpotPortfolioSyncMode,
): SpotPortfolioSyncResult {
  const side = spotSide(purchase);
  const inventoryLoc = inventoryLocationOf(purchase);
  const assetDelta = signedAssetDelta(purchase, mode);

  let next = applyAmountDelta(
    holdings,
    purchase.asset,
    inventoryLoc,
    assetDelta,
    purchase.note,
  );
  if (next.error) return next;

  if (side === 'sell') {
    const proceedsDelta = signedProceedsDelta(purchase, mode);
    next = applyAmountDelta(
      next.holdings,
      SPOT_SALE_PROCEEDS_ASSET,
      saleLocationOf(purchase),
      proceedsDelta,
      purchase.note,
    );
  }

  return next;
}

import {
  STORAGE_PRESETS,
  canonicalPortfolioAsset,
  normalizeStorageLocationType,
  type CryptoHolding,
  type StorageLocationType,
} from '@/portfolioTypes';
import {
  savedLocationsForType,
  type SavedStorageLocation,
} from '@/useSavedStorageLocations';
import {
  SPOT_DUST_EPS,
  purchasesExcludingTransferPair,
  spotAvailableAmount,
  spotGroupKey,
  spotSourceLocationsForAsset,
  type SpotPurchase,
} from '@/spotTypes';

export type SpotTransferPlaceOptionSource = 'portfolio' | 'spot' | 'preset' | 'saved';

export type SpotTransferPlaceOption = {
  label: string;
  source: SpotTransferPlaceOptionSource;
};

export type SpotTransferPlaceSelectItem = SpotTransferPlaceOption & {
  availableAmount?: number;
};

export type SpotTransferPlaceSelectGroups = {
  /** «Откуда»: места с остатком актива (сначала Портфель, затем прочие). */
  withBalance: SpotTransferPlaceSelectItem[];
  /** «Куда»: лейблы Портфеля выбранного типа. */
  portfolio: SpotTransferPlaceSelectItem[];
  /** Прочие места (свёрнуты для «Откуда» по умолчанию). */
  others: SpotTransferPlaceSelectItem[];
};

export const SPOT_TRANSFER_CUSTOM_SENTINEL = '__spot_transfer_custom_label__';

type RankedOption = SpotTransferPlaceOption & { rank: number };

const SOURCE_RANK: Record<SpotTransferPlaceOptionSource, number> = {
  portfolio: 0,
  spot: 1,
  saved: 2,
  preset: 3,
};

function addOption(
  byKey: Map<string, RankedOption>,
  label: string,
  source: SpotTransferPlaceOptionSource,
) {
  const trimmed = label.trim();
  if (!trimmed) return;
  const key = trimmed.toLowerCase();
  const rank = SOURCE_RANK[source];
  const existing = byKey.get(key);
  if (!existing || rank < existing.rank) {
    byKey.set(key, { label: trimmed, source, rank });
  } else if (existing.rank === rank && source === 'portfolio') {
    byKey.set(key, { label: trimmed, source, rank });
  }
}

/** Лейблы мест для «Откуда/Куда» в переводе: Портфель, Spot, пресеты, сохранённые (без дублей по регистру). */
export function listSpotTransferPlaceOptions(params: {
  storageType: StorageLocationType;
  holdings: CryptoHolding[];
  purchases: SpotPurchase[];
  presets?: Partial<Record<StorageLocationType, readonly string[]>>;
  saved?: SavedStorageLocation[];
}): SpotTransferPlaceOption[] {
  const type = normalizeStorageLocationType(params.storageType);
  const byKey = new Map<string, RankedOption>();

  for (const h of params.holdings) {
    if (normalizeStorageLocationType(h.storageType) !== type) continue;
    const label = h.storageLabel.trim();
    if (label) addOption(byKey, label, 'portfolio');
  }

  for (const p of params.purchases) {
    if (normalizeStorageLocationType(p.storageType) === type) {
      addOption(byKey, p.storageLabel, 'spot');
    }
    const srcType = p.sourceStorageType ?? p.storageType;
    if (p.sourceStorageLabel?.trim() && normalizeStorageLocationType(srcType) === type) {
      addOption(byKey, p.sourceStorageLabel, 'spot');
    }
  }

  const presets = params.presets?.[type] ?? STORAGE_PRESETS[type] ?? [];
  for (const name of presets) {
    addOption(byKey, name, 'preset');
  }

  const saved = params.saved ?? [];
  for (const item of savedLocationsForType(saved, type)) {
    addOption(byKey, item.label, 'saved');
  }

  return [...byKey.values()]
    .sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      return a.label.localeCompare(b.label, 'ru');
    })
    .map(({ label, source }) => ({ label, source }));
}

function optionByKey(
  options: SpotTransferPlaceOption[],
): Map<string, SpotTransferPlaceOption> {
  const map = new Map<string, SpotTransferPlaceOption>();
  for (const o of options) {
    map.set(o.label.toLowerCase(), o);
  }
  return map;
}

function sortSelectItems(a: SpotTransferPlaceSelectItem, b: SpotTransferPlaceSelectItem): number {
  const rankA = SOURCE_RANK[a.source];
  const rankB = SOURCE_RANK[b.source];
  if (rankA !== rankB) return rankA - rankB;
  return a.label.localeCompare(b.label, 'ru');
}

/** Группы для компактного select в форме перевода (роль from|to, остаток для from). */
export function buildSpotTransferPlaceSelectGroups(params: {
  storageType: StorageLocationType;
  holdings: CryptoHolding[];
  purchases: SpotPurchase[];
  role: 'from' | 'to';
  asset?: string;
  selectedLabel?: string;
  excludeTransferPairId?: string;
  presets?: Partial<Record<StorageLocationType, readonly string[]>>;
  saved?: SavedStorageLocation[];
}): SpotTransferPlaceSelectGroups {
  const type = normalizeStorageLocationType(params.storageType);
  const allOptions = listSpotTransferPlaceOptions({
    storageType: type,
    holdings: params.holdings,
    purchases: params.purchases,
    presets: params.presets,
    saved: params.saved,
  });
  const byKey = optionByKey(allOptions);
  const portfolioKeys = new Set(
    allOptions.filter((o) => o.source === 'portfolio').map((o) => o.label.toLowerCase()),
  );

  let withBalance: SpotTransferPlaceSelectItem[] = [];
  let portfolio: SpotTransferPlaceSelectItem[] = [];
  let others: SpotTransferPlaceSelectItem[] = [];

  if (params.role === 'to') {
    portfolio = allOptions
      .filter((o) => o.source === 'portfolio')
      .map((o) => ({ ...o }));
    const portfolioKeySet = new Set(portfolio.map((o) => o.label.toLowerCase()));
    others = allOptions
      .filter((o) => !portfolioKeySet.has(o.label.toLowerCase()))
      .map((o) => ({ ...o }));
  } else {
    const asset = params.asset?.trim();
    if (asset) {
      const normalizedAsset = canonicalPortfolioAsset(asset);
      const purchaseRows = purchasesExcludingTransferPair(
        params.purchases,
        params.excludeTransferPairId,
      );
      const locations = spotSourceLocationsForAsset(purchaseRows, normalizedAsset).filter(
        (loc) => normalizeStorageLocationType(loc.storageType) === type,
      );

      withBalance = locations
        .map((loc) => {
          const meta = byKey.get(loc.storageLabel.toLowerCase());
          return {
            label: meta?.label ?? loc.storageLabel.trim(),
            source: meta?.source ?? (portfolioKeys.has(loc.storageLabel.toLowerCase()) ? 'portfolio' : 'spot'),
            availableAmount: loc.available,
          } satisfies SpotTransferPlaceSelectItem;
        })
        .sort((a, b) => {
          const aPf = a.source === 'portfolio' ? 0 : 1;
          const bPf = b.source === 'portfolio' ? 0 : 1;
          if (aPf !== bPf) return aPf - bPf;
          return a.label.localeCompare(b.label, 'ru');
        });

      const balanceKeys = new Set(withBalance.map((o) => o.label.toLowerCase()));
      others = allOptions
        .filter((o) => !balanceKeys.has(o.label.toLowerCase()))
        .map((o) => ({ ...o }));
    } else {
      others = allOptions.map((o) => ({ ...o }));
    }
  }

  const selected = params.selectedLabel?.trim();
  if (selected) {
    const key = selected.toLowerCase();
    const inGroups =
      withBalance.some((o) => o.label.toLowerCase() === key) ||
      portfolio.some((o) => o.label.toLowerCase() === key) ||
      others.some((o) => o.label.toLowerCase() === key);

    if (!inGroups) {
      const meta = byKey.get(key);
      const item: SpotTransferPlaceSelectItem = meta
        ? { ...meta }
        : { label: selected, source: 'spot' };

      const asset = params.asset?.trim();
      if (params.role === 'from' && asset) {
        const available = spotAvailableAmount(
          params.purchases,
          spotGroupKey({
            asset: canonicalPortfolioAsset(asset),
            storageType: type,
            storageLabel: meta?.label ?? selected,
          }),
          undefined,
          params.excludeTransferPairId,
        );
        if (available > SPOT_DUST_EPS) {
          item.availableAmount = available;
          withBalance = [...withBalance, item].sort((a, b) => {
            const aPf = a.source === 'portfolio' ? 0 : 1;
            const bPf = b.source === 'portfolio' ? 0 : 1;
            if (aPf !== bPf) return aPf - bPf;
            return a.label.localeCompare(b.label, 'ru');
          });
        } else {
          others = [...others, item].sort(sortSelectItems);
        }
      } else {
        others = [...others, item].sort(sortSelectItems);
      }
    }
  }

  return { withBalance, portfolio, others };
}

/** Уникальные лейблы Spot для типа (для тестов и подсказок). */
export function spotStorageLabelsForType(
  purchases: SpotPurchase[],
  storageType: StorageLocationType,
): string[] {
  const type = normalizeStorageLocationType(storageType);
  const set = new Set<string>();
  for (const p of purchases) {
    if (normalizeStorageLocationType(p.storageType) === type) {
      set.add(p.storageLabel.trim());
    }
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'ru'));
}
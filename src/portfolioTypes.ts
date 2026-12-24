import { POPULAR_ASSETS_CRYPTO, formatMoney } from '@/types';
import { resolveAssetSymbol } from '@/cryptoPrices';

export type StorageLocationType =
  'exchange' | 'hot_wallet' | 'cold_wallet' | 'dex' | 'defi' | 'other';

export type CryptoHolding = {
  id: string;
  asset: string;
  amount: number;
  storageType: StorageLocationType;
  /** Название биржи, кошелька или сервиса — «Binance», «Ledger Nano X». */
  storageLabel: string;
  note?: string;
};

export type CryptoHoldingInput = Omit<CryptoHolding, 'id'>;

export const STORAGE_TYPE_LABELS: Record<StorageLocationType, string> = {
  exchange: 'Биржа',
  hot_wallet: 'Горячий кошелёк',
  cold_wallet: 'Холодный кошелёк',
  dex: 'DEX',
  defi: 'DeFi',
  other: 'Другое',
};

export function isStorageLocationType(value: unknown): value is StorageLocationType {
  return typeof value === 'string' && value in STORAGE_TYPE_LABELS;
}

export function normalizeStorageLocationType(value: unknown): StorageLocationType {
  return isStorageLocationType(value) ? value : 'exchange';
}

/** CSS-класс цвета типа хранения: биржа — оранж., горячий — зел., холодный — син., DEX — красн. */
export function storageTypeClass(type: StorageLocationType): string {
  return `storage-type storage-type--${type}`;
}

export function storageTypeBadgeClass(type: StorageLocationType): string {
  return `${storageTypeClass(type)} storage-type-badge`;
}

export function storageTypeLabelClass(type: StorageLocationType): string {
  return `${storageTypeClass(type)} storage-type-label`;
}

/** Цвет названия кошелька / биржи совпадает с типом хранения. */
export function storageBrandClass(label: string): string {
  const normalized = label.trim().toLowerCase();
  if (!normalized) return '';
  if (normalized.includes('hyper')) return 'storage-brand--hyperliquid';
  if (normalized.includes('binance')) return 'storage-brand--binance';
  if (normalized.includes('bybit')) return 'storage-brand--bybit';
  if (normalized === 'okx' || normalized.includes('okx dex')) return 'storage-brand--okx';
  if (normalized.includes('aster')) return 'storage-brand--aster';
  if (normalized.includes('whitebird')) return 'storage-brand--whitebird';
  if (normalized.includes('dzengi')) return 'storage-brand--dzengi';
  if (normalized.includes('kucoin')) return 'storage-brand--kucoin';
  if (normalized.includes('bitget')) return 'storage-brand--bitget';
  if (normalized.includes('gate.io') || normalized.includes('gate ')) return 'storage-brand--gate';
  if (normalized.includes('mexc')) return 'storage-brand--mexc';
  if (normalized.includes('kraken')) return 'storage-brand--kraken';
  if (normalized.includes('coinbase')) return 'storage-brand--coinbase';
  if (normalized.includes('htx')) return 'storage-brand--htx';
  if (normalized.includes('bynex')) return 'storage-brand--bynex';
  if (normalized.includes('uniswap')) return 'storage-brand--uniswap';
  if (normalized.includes('jupiter')) return 'storage-brand--jupiter';
  if (normalized.includes('raydium')) return 'storage-brand--raydium';
  if (normalized.includes('pancakeswap')) return 'storage-brand--pancakeswap';
  if (normalized.includes('dydx')) return 'storage-brand--dydx';
  if (normalized.includes('curve')) return 'storage-brand--curve';
  if (normalized.includes('orca')) return 'storage-brand--orca';
  if (normalized.includes('sushiswap')) return 'storage-brand--sushiswap';
  if (normalized.includes('dexscreener')) return 'storage-brand--dexscreener';
  if (normalized.includes('aave')) return 'storage-brand--aave';
  return '';
}

/** Цвет названия кошелька / биржи: брендовый, если площадка известна. */
export function storageNameClass(type: StorageLocationType, label?: string): string {
  const brand = label ? storageBrandClass(label) : '';
  return `${storageTypeClass(type)} storage-name${brand ? ` ${brand}` : ''}`;
}

export const STORAGE_PRESETS: Record<StorageLocationType, string[]> = {
  exchange: [
    'Binance',
    'Bybit',
    'BybitSub',
    'OKX',
    'Coinbase',
    'Kraken',
    'KuCoin',
    'Bitget',
    'Gate.io',
    'MEXC',
    'HTX',
    'Dzengi.com',
    'WhiteBird',
    'Bynex',
  ],
  hot_wallet: ['MetaMask', 'Trust Wallet', 'Phantom', 'Rabby', 'Telegram Wallet'],
  cold_wallet: ['Ledger', 'Trezor', 'SafePal', 'Keystone'],
  dex: [
    'Hyperliquid',
    'Aster',
    'Uniswap',
    'Jupiter',
    'Raydium',
    'PancakeSwap',
    'dYdX',
    'Curve',
    'Orca',
    'SushiSwap',
    'Dexscreener',
    'OKX DEX',
  ],
  defi: ['Aave', 'Uniswap', 'Lido', 'EigenLayer'],
  other: [],
};

export const PORTFOLIO_ASSETS = POPULAR_ASSETS_CRYPTO;

/** Единый тикер для группировки и подсчёта (ETH, ENA…). */
export function canonicalPortfolioAsset(asset: string): string {
  return resolveAssetSymbol(asset.trim()).toUpperCase();
}

export function normalizeHolding(h: CryptoHolding): CryptoHolding {
  const asset = canonicalPortfolioAsset(h.asset);
  return asset === h.asset ? h : { ...h, asset };
}

export function countUniquePortfolioAssets(holdings: CryptoHolding[]): number {
  return new Set(holdings.map((h) => canonicalPortfolioAsset(h.asset))).size;
}

export function roundHoldingAmount(amount: number): number {
  return Math.round(amount * 1e8) / 1e8;
}

export function formatHoldingAmount(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '0';
  const rounded = roundHoldingAmount(amount);
  const s = rounded.toLocaleString('en-US', { maximumFractionDigits: 8, useGrouping: false });
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
}

export function holdingValueUsd(amount: number, price?: number): number | null {
  if (price == null || price <= 0 || amount <= 0) return null;
  return amount * price;
}

export type HoldingsUsdSummary = {
  totalUsd: number;
  pricedCount: number;
  unpricedCount: number;
};

/** Сумма USD по списку записей портфеля (каждая запись учитывается один раз). */
export function sumHoldingsUsd(
  holdings: CryptoHolding[],
  getPrice: (asset: string) => number | undefined,
): HoldingsUsdSummary {
  let totalUsd = 0;
  let pricedCount = 0;
  let unpricedCount = 0;
  for (const h of holdings) {
    const price = getPrice(h.asset);
    const value = holdingValueUsd(h.amount, price);
    if (value != null) {
      totalUsd += value;
      pricedCount += 1;
    } else {
      unpricedCount += 1;
    }
  }
  return { totalUsd, pricedCount, unpricedCount };
}

export function storageLocationKey(h: Pick<CryptoHolding, 'storageType' | 'storageLabel'>): string {
  return `${h.storageType}:${h.storageLabel}`;
}

/** Записи портфеля по типу хранения и/или конкретному месту (ключ `storageLocationKey`). */
export function filterHoldingsByStoragePlace(
  holdings: CryptoHolding[],
  opts: { storageType?: StorageLocationType | null; locationKey?: string },
): CryptoHolding[] {
  const storageType = opts.storageType ?? null;
  const locationKey = opts.locationKey?.trim() ?? '';
  if (!storageType && !locationKey) return holdings;
  return holdings.filter((h) => {
    if (storageType && h.storageType !== storageType) return false;
    if (locationKey && storageLocationKey(h) !== locationKey) return false;
    return true;
  });
}

/** Сортировка типов мест хранения по подписи (А–Я). */
export function compareStorageLocationTypes(
  a: StorageLocationType,
  b: StorageLocationType,
): number {
  return STORAGE_TYPE_LABELS[a].localeCompare(STORAGE_TYPE_LABELS[b], 'ru');
}

/** Сортировка мест хранения: сначала тип (А–Я), затем название (А–Я). */
export function compareStorageLocationEntries(
  a: Pick<CryptoHolding, 'storageType' | 'storageLabel'>,
  b: Pick<CryptoHolding, 'storageType' | 'storageLabel'>,
): number {
  const byType = STORAGE_TYPE_LABELS[a.storageType].localeCompare(
    STORAGE_TYPE_LABELS[b.storageType],
    'ru',
  );
  if (byType !== 0) return byType;
  return a.storageLabel.localeCompare(b.storageLabel, 'ru');
}

export function formatHoldingValue(amount: number, price?: number): string {
  const value = holdingValueUsd(amount, price);
  if (value == null) return '—';
  return formatMoney(value);
}

export type AssetStorageBreakdown = {
  storageType: StorageLocationType;
  storageLabel: string;
  amount: number;
};

export type AssetAggregate = {
  asset: string;
  totalAmount: number;
  entryCount: number;
  locationCount: number;
  locations: AssetStorageBreakdown[];
};

/** Суммирует записи портфеля по тикеру (ETH на OKX + ETH в Ledger → одна строка). */
export function aggregateHoldingsByAsset(holdings: CryptoHolding[]): AssetAggregate[] {
  const map = new Map<
    string,
    { amount: number; entries: number; locations: Map<string, AssetStorageBreakdown> }
  >();

  for (const h of holdings) {
    const asset = canonicalPortfolioAsset(h.asset);
    const entry = map.get(asset) ?? {
      amount: 0,
      entries: 0,
      locations: new Map<string, AssetStorageBreakdown>(),
    };
    entry.amount += h.amount;
    entry.entries += 1;

    const locationKey = `${h.storageType}:${h.storageLabel}`;
    const existing = entry.locations.get(locationKey);
    if (existing) {
      existing.amount += h.amount;
    } else {
      entry.locations.set(locationKey, {
        storageType: h.storageType,
        storageLabel: h.storageLabel,
        amount: h.amount,
      });
    }
    map.set(asset, entry);
  }

  return [...map.entries()]
    .map(([asset, data]) => {
      const locations = [...data.locations.values()]
        .map((loc) => ({
          ...loc,
          amount: roundHoldingAmount(loc.amount),
        }))
        .sort((a, b) => b.amount - a.amount);
      const totalAmount = roundHoldingAmount(locations.reduce((sum, loc) => sum + loc.amount, 0));
      return {
        asset,
        totalAmount,
        entryCount: data.entries,
        locationCount: data.locations.size,
        locations,
      };
    })
    .sort((a, b) => a.asset.localeCompare(b.asset));
}

export type StorageAssetBreakdown = {
  asset: string;
  amount: number;
};

export type StorageAggregate = {
  storageType: StorageLocationType;
  storageLabel: string;
  assets: StorageAssetBreakdown[];
  assetCount: number;
  entryCount: number;
};

/** Суммирует записи портфеля по месту хранения (OKX → все монеты на OKX). */
export function aggregateHoldingsByStorage(holdings: CryptoHolding[]): StorageAggregate[] {
  const map = new Map<
    string,
    {
      storageType: StorageLocationType;
      storageLabel: string;
      entries: number;
      assets: Map<string, number>;
    }
  >();

  for (const h of holdings) {
    const key = `${h.storageType}:${h.storageLabel}`;
    const asset = canonicalPortfolioAsset(h.asset);
    const entry = map.get(key) ?? {
      storageType: h.storageType,
      storageLabel: h.storageLabel,
      entries: 0,
      assets: new Map<string, number>(),
    };
    entry.entries += 1;
    entry.assets.set(asset, (entry.assets.get(asset) ?? 0) + h.amount);
    map.set(key, entry);
  }

  return [...map.values()]
    .map((data) => ({
      storageType: data.storageType,
      storageLabel: data.storageLabel,
      entryCount: data.entries,
      assetCount: data.assets.size,
      assets: [...data.assets.entries()]
        .map(([asset, amount]) => ({
          asset,
          amount: roundHoldingAmount(amount),
        }))
        .sort((a, b) => a.asset.localeCompare(b.asset, 'ru')),
    }))
    .sort((a, b) => a.storageLabel.localeCompare(b.storageLabel, 'ru'));
}

export function parseHolding(raw: unknown): CryptoHolding | null {
  if (!raw || typeof raw !== 'object') return null;
  const h = raw as Partial<CryptoHolding>;
  if (!h.id || typeof h.id !== 'string') return null;
  if (!h.asset || typeof h.asset !== 'string') return null;
  if (typeof h.amount !== 'number' || h.amount <= 0) return null;
  const storageType = h.storageType;
  if (!storageType || !(storageType in STORAGE_TYPE_LABELS)) return null;
  if (!h.storageLabel || typeof h.storageLabel !== 'string') return null;
  return {
    id: h.id,
    asset: h.asset.trim().toUpperCase(),
    amount: h.amount,
    storageType,
    storageLabel: h.storageLabel.trim(),
    note: h.note?.trim() || undefined,
  };
}

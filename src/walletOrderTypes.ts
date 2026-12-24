import { symbolToAsset, type AsterOpenOrder } from '@/asterApi';
import { type HlOpenOrder } from '@/hyperliquidApi';
import { shortHyperWalletAddress } from '@/hyperliquidSyncWallets';

export type WalletOrderVenue = 'Hyper' | 'Hyper · xyz' | 'Aster';

export type WalletOrderRow = {
  id: string;
  venue: WalletOrderVenue;
  asset: string;
  side: 'buy' | 'sell';
  orderType: string;
  price: number;
  size: number;
  filledSize: number;
  reduceOnly: boolean;
  triggerPrice?: number;
  createdAt: number;
  status: 'open' | 'partial';
  walletAddress?: string;
  walletLabel?: string;
};

export type WalletOrderGroup = {
  id: string;
  title: string;
  address?: string;
  orders: WalletOrderRow[];
};

function hlVenueLabel(dex: string): WalletOrderVenue {
  return dex === 'xyz' ? 'Hyper · xyz' : 'Hyper';
}

function normalizeAsset(coin: string): string {
  if (coin.includes('/')) return coin;
  const cleaned = coin.replace(/^xyz:/i, '').toUpperCase();
  return cleaned === 'CL' ? 'WTIOIL' : cleaned;
}

export function hlOrderToRow(order: HlOpenOrder): WalletOrderRow {
  const filled = Math.max(0, order.origSize - order.size);
  const walletKey = order.walletAddress?.toLowerCase() ?? 'legacy';
  return {
    id: `hl-${walletKey}-${order.dex}-${order.oid}`,
    venue: hlVenueLabel(order.dex),
    asset: normalizeAsset(order.coin),
    side: order.side,
    orderType: order.orderType,
    price: order.price,
    size: order.size,
    filledSize: filled,
    reduceOnly: order.reduceOnly,
    triggerPrice: order.triggerPrice,
    createdAt: order.timestamp,
    status: filled > 0 ? 'partial' : 'open',
    walletAddress: order.walletAddress,
    walletLabel: order.walletAddress ? shortHyperWalletAddress(order.walletAddress) : undefined,
  };
}

export function asterOrderToRow(order: AsterOpenOrder): WalletOrderRow {
  const filled = order.executedQty;
  return {
    id: `aster-${order.orderId}`,
    venue: 'Aster',
    asset: symbolToAsset(order.symbol),
    side: order.side === 'BUY' ? 'buy' : 'sell',
    orderType: order.type,
    price: order.price,
    size: Math.max(0, order.origQty - filled),
    filledSize: filled,
    reduceOnly: order.reduceOnly,
    triggerPrice: order.stopPrice,
    createdAt: order.time,
    status: filled > 0 ? 'partial' : 'open',
  };
}

export function mergeWalletOrders(hl: HlOpenOrder[], aster: AsterOpenOrder[]): WalletOrderRow[] {
  return [...hl.map(hlOrderToRow), ...aster.map(asterOrderToRow)].sort(
    (a, b) => b.createdAt - a.createdAt,
  );
}

type WalletMeta = { address: string; name: string };

export function buildWalletOrderGroups(
  orders: WalletOrderRow[],
  hlWallets: WalletMeta[],
  options: { hasAster: boolean; asterLabel?: string },
): WalletOrderGroup[] {
  const groups: WalletOrderGroup[] = [];
  const usedIds = new Set<string>();

  for (const wallet of hlWallets) {
    const address = wallet.address.toLowerCase();
    const walletOrders = orders
      .filter((row) => row.walletAddress?.toLowerCase() === address)
      .sort((a, b) => b.createdAt - a.createdAt);
    groups.push({
      id: address,
      title: wallet.name.trim() || shortHyperWalletAddress(address),
      address: wallet.address,
      orders: walletOrders,
    });
    usedIds.add(address);
  }

  const legacyHl = orders.filter(
    (row) =>
      row.venue !== 'Aster' &&
      (!row.walletAddress || !usedIds.has(row.walletAddress.toLowerCase())),
  );
  if (legacyHl.length > 0) {
    groups.push({
      id: 'hl-legacy',
      title: 'Hyperliquid',
      orders: legacyHl.sort((a, b) => b.createdAt - a.createdAt),
    });
  }

  if (options.hasAster) {
    const asterOrders = orders
      .filter((row) => row.venue === 'Aster')
      .sort((a, b) => b.createdAt - a.createdAt);
    groups.push({
      id: 'aster',
      title: 'Aster',
      address: options.asterLabel,
      orders: asterOrders,
    });
  }

  return groups;
}

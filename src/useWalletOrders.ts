import { useCallback, useEffect, useMemo, useState } from 'react';
import { useVisibleInterval } from '@/useVisibleInterval';
import { fetchAsterOpenOrders, isValidAsterCredentials, type AsterOpenOrder } from '@/asterApi';
import { loadAsterCredentials } from '@/asterSync';
import { fetchOpenOrders, isValidHyperliquidWallet, type HlOpenOrder } from '@/hyperliquidApi';
import { loadHyperliquidWallet } from '@/hyperliquidSync';
import {
  loadHyperliquidSyncWalletAddresses,
  loadHyperliquidSyncWallets,
  shortHyperWalletAddress,
} from '@/hyperliquidSyncWallets';
import {
  buildWalletOrderGroups,
  mergeWalletOrders,
  type WalletOrderGroup,
  type WalletOrderRow,
} from '@/walletOrderTypes';

const POLL_MS = 30_000;

function readHlSyncWallets(): string[] {
  const syncAddresses = loadHyperliquidSyncWalletAddresses();
  if (syncAddresses.length > 0) return syncAddresses;
  const legacy = loadHyperliquidWallet();
  return isValidHyperliquidWallet(legacy) ? [legacy] : [];
}

function readSources() {
  const hlWallets = readHlSyncWallets();
  const hlWalletMeta = loadHyperliquidSyncWallets().map((wallet) => ({
    address: wallet.address.toLowerCase(),
    name: wallet.name,
  }));
  const creds = loadAsterCredentials();
  return {
    hasHl: hlWallets.length > 0,
    hasAster: isValidAsterCredentials(creds),
    hlWallets,
    hlWalletMeta,
    creds,
    asterLabel: creds.user?.trim() ? creds.user.trim().toLowerCase() : undefined,
  };
}

export function useWalletOrders(enabled: boolean) {
  const [hlOrders, setHlOrders] = useState<HlOpenOrder[]>([]);
  const [asterOrders, setAsterOrders] = useState<AsterOpenOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sources, setSources] = useState(readSources);

  const refresh = useCallback(async () => {
    const nextSources = readSources();
    setSources(nextSources);

    if (!enabled || (!nextSources.hasHl && !nextSources.hasAster)) {
      setHlOrders([]);
      setAsterOrders([]);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const [hlBatches, aster] = await Promise.all([
        nextSources.hasHl
          ? Promise.all(
              nextSources.hlWallets.map(async (wallet) => {
                const normalized = wallet.toLowerCase();
                const orders = await fetchOpenOrders(normalized);
                return orders.map((order) => ({ ...order, walletAddress: normalized }));
              }),
            )
          : Promise.resolve([] as HlOpenOrder[][]),
        nextSources.hasAster
          ? fetchAsterOpenOrders(nextSources.creds)
          : Promise.resolve([] as AsterOpenOrder[]),
      ]);

      setHlOrders(hlBatches.flat());
      setAsterOrders(aster);
      setLastUpdated(new Date());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить ордера');
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  const orders = useMemo(() => mergeWalletOrders(hlOrders, asterOrders), [hlOrders, asterOrders]);

  const orderGroups = useMemo(() => {
    const walletMeta =
      sources.hlWalletMeta.length > 0
        ? sources.hlWalletMeta
        : sources.hlWallets.map((address) => ({
            address: address.toLowerCase(),
            name: shortHyperWalletAddress(address),
          }));
    return buildWalletOrderGroups(orders, walletMeta, {
      hasAster: sources.hasAster,
      asterLabel: sources.asterLabel,
    });
  }, [orders, sources.asterLabel, sources.hasAster, sources.hlWalletMeta, sources.hlWallets]);

  useEffect(() => {
    if (!enabled) return;
    void refresh();
  }, [enabled, refresh]);

  useVisibleInterval(
    () => void refresh(),
    POLL_MS,
    enabled && (sources.hasHl || sources.hasAster),
    { showDebounceMs: 2_000 },
  );

  return {
    orders,
    orderGroups,
    loading,
    lastUpdated,
    error,
    refresh,
    hasHl: sources.hasHl,
    hasAster: sources.hasAster,
    hasSource: sources.hasHl || sources.hasAster,
  };
}

export type { WalletOrderGroup, WalletOrderRow };

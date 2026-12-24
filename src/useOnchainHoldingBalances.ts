import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiMutate } from '@/apiClient';
import { isAmountDiscrepancySignificant } from '@/onchain/onchainBalanceMath';
import { ONCHAIN_CACHE_TTL_MS } from '@/onchain/onchainCache';
import { matchHoldingToEvmWallet } from '@/onchain/matchHoldingWallet';
import { collectTokenRequestsForAssets } from '@/onchain/onchainTokenCatalog';
import type { MyWalletEntry } from '@/myWalletTypes';
import {
  canonicalPortfolioAsset,
  type CryptoHolding,
} from '@/portfolioTypes';

export type OnchainBalanceRow = {
  chain: string;
  kind: 'native' | 'erc20';
  tokenAddress: string | null;
  symbol: string;
  decimals: number;
  amount: number | null;
  error: string | null;
};

type ApiResponse = {
  address: string;
  balances: OnchainBalanceRow[];
  fetchedAt: string;
  cached?: boolean;
  error?: string;
};

export type HoldingOnchainCell = {
  holdingIds: string[];
  address: string | null;
  manualAmount: number;
  onchainAmount: number | null;
  error: string | null;
  significant: boolean;
  chains: string[];
};

function locationKey(asset: string, storageType: string, storageLabel: string): string {
  return `${canonicalPortfolioAsset(asset)}|${storageType}|${storageLabel}`;
}

function sumOnchainForAsset(balances: OnchainBalanceRow[], asset: string): {
  amount: number | null;
  error: string | null;
  chains: string[];
} {
  const want = canonicalPortfolioAsset(asset).toUpperCase();
  const matches = balances.filter(
    (row) => canonicalPortfolioAsset(row.symbol).toUpperCase() === want,
  );
  if (matches.length === 0) {
    return { amount: null, error: null, chains: [] };
  }
  const errors = matches.filter((m) => m.error).map((m) => m.error!);
  const ok = matches.filter((m) => m.amount != null && Number.isFinite(m.amount));
  if (ok.length === 0) {
    return { amount: null, error: errors[0] ?? 'нет данных', chains: matches.map((m) => m.chain) };
  }
  const amount = ok.reduce((sum, row) => sum + (row.amount ?? 0), 0);
  return {
    amount,
    error: errors.length === matches.length ? errors[0]! : null,
    chains: [...new Set(ok.map((m) => m.chain))],
  };
}

export function useOnchainHoldingBalances(
  holdings: CryptoHolding[],
  wallets: MyWalletEntry[],
  enabled: boolean,
) {
  const [byAddress, setByAddress] = useState<Record<string, OnchainBalanceRow[]>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [clientCachedUntil, setClientCachedUntil] = useState(0);

  const assets = useMemo(
    () => [...new Set(holdings.map((h) => canonicalPortfolioAsset(h.asset)))],
    [holdings],
  );

  const addressList = useMemo(() => {
    const set = new Set<string>();
    for (const h of holdings) {
      const match = matchHoldingToEvmWallet(h, wallets);
      if (match) set.add(match.address);
    }
    return [...set];
  }, [holdings, wallets]);

  const tokenPayload = useMemo(() => collectTokenRequestsForAssets(assets), [assets]);

  const refresh = useCallback(
    async (force = false) => {
      if (!enabled || addressList.length === 0 || tokenPayload.length === 0) {
        setByAddress({});
        setError(null);
        setLoading(false);
        return;
      }
      if (!force && Date.now() < clientCachedUntil) return;

      setLoading(true);
      setError(null);
      try {
        const next: Record<string, OnchainBalanceRow[]> = {};
        const errors: string[] = [];
        await Promise.all(
          addressList.map(async (address) => {
            const res = await apiMutate(
              '/api/onchain',
              JSON.stringify({
                address,
                tokens: tokenPayload,
                refresh: force,
              }),
            );
            const body = (await res.json().catch(() => null)) as ApiResponse | null;
            if (!res.ok || !body) {
              errors.push(body?.error ?? `HTTP ${res.status}`);
              next[address] = [];
              return;
            }
            next[address] = body.balances ?? [];
            if (body.error) errors.push(body.error);
          }),
        );
        setByAddress(next);
        setFetchedAt(new Date().toISOString());
        setClientCachedUntil(Date.now() + ONCHAIN_CACHE_TTL_MS);
        setError(errors.length > 0 ? errors[0]! : null);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'On-chain unavailable');
      } finally {
        setLoading(false);
      }
    },
    [addressList, clientCachedUntil, enabled, tokenPayload],
  );

  useEffect(() => {
    void refresh(false);
  }, [refresh]);

  const cells = useMemo(() => {
    const map = new Map<string, HoldingOnchainCell>();
    for (const holding of holdings) {
      const key = locationKey(holding.asset, holding.storageType, holding.storageLabel);
      const match = matchHoldingToEvmWallet(holding, wallets);
      const existing = map.get(key);
      if (existing) {
        existing.holdingIds.push(holding.id);
        existing.manualAmount += holding.amount;
        continue;
      }
      if (!match) {
        map.set(key, {
          holdingIds: [holding.id],
          address: null,
          manualAmount: holding.amount,
          onchainAmount: null,
          error: null,
          significant: false,
          chains: [],
        });
        continue;
      }
      const summed = sumOnchainForAsset(byAddress[match.address] ?? [], holding.asset);
      map.set(key, {
        holdingIds: [holding.id],
        address: match.address,
        manualAmount: holding.amount,
        onchainAmount: summed.amount,
        error: summed.error,
        significant: isAmountDiscrepancySignificant(holding.amount, summed.amount),
        chains: summed.chains,
      });
    }
    // Recompute significance after aggregating manual amounts
    for (const cell of map.values()) {
      if (cell.address && cell.onchainAmount != null) {
        cell.significant = isAmountDiscrepancySignificant(cell.manualAmount, cell.onchainAmount);
      }
    }
    return map;
  }, [byAddress, holdings, wallets]);

  return {
    cells,
    loading,
    error,
    fetchedAt,
    refresh: () => refresh(true),
    hasAddresses: addressList.length > 0,
  };
}

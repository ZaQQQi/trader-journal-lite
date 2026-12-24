import { useCallback, useEffect, useRef, useState } from 'react';
import { useVisibleInterval } from '@/useVisibleInterval';
import {
  isValidAsterAddress,
  isValidAsterCredentials,
  type AsterWalletPosition,
} from '@/asterApi';
import { loadAsterLivePositions } from '@/asterPositionEnrich';
import { fetchAsterPublicBalance } from '@/asterTapi';
import {
  ASTER_CREDENTIALS_CHANGED_EVENT,
  ensureAsterCredentialsLoaded,
  loadAsterCredentials,
} from '@/asterSync';
import {
  fetchWalletSnapshot,
  type HlWalletPosition,
} from '@/hyperliquidApi';
import { shortHyperWalletAddress } from '@/hyperliquidSyncWallets';
import { findMyWalletNameByAddress } from '@/lite/walletLabels';
import { loadMyWalletsLocal } from '@/myWalletStorage';
import {
  filterJournalLiveByConnectedDex,
  keepLiveSnapshotOnError,
  readJournalLiveSourcesFromStorage,
} from '@/journalLiveWalletSources';
import {
  buildDigestLiveCachePayload,
  postJournalDigestLiveCache,
} from '@/journalDigestLiveCacheApi';
import {
  asterBalanceRowFromPublic,
  asterUnavailableBalanceRow,
  type JournalAccountBalanceRow,
  type JournalBalanceVenue,
} from '@/journalAccountBalanceModel';

const POLL_MS = 30_000;

function mapLiveFetchError(err: unknown, venue: string): string {
  const message = err instanceof Error ? err.message : '';
  if (message.includes('Failed to fetch') || message.includes('NetworkError')) {
    return `${venue}: биржа временно недоступна (не ваш интернет) — показаны последние данные`;
  }
  if (message.includes('429')) {
    return `${venue}: слишком много запросов — показаны последние данные`;
  }
  return message || `${venue}: не удалось загрузить данные`;
}

function shouldReplaceLiveSnapshot<T>(error: string | null, next: T[], prev: T[]): T[] | null {
  if (error) return prev.length > 0 ? null : prev;
  return next;
}

function applyLiveSnapshotKeepOnError<T>(
  error: string | null,
  next: T[],
  prev: T[],
  equal: (a: T[], b: T[]) => boolean,
): { value: T[]; changed: boolean } {
  const candidate = keepLiveSnapshotOnError({ error, next, prev });
  if (equal(prev, candidate)) return { value: prev, changed: false };
  return { value: candidate, changed: true };
}

function hlPositionsEqual(a: HlWalletPosition[], b: HlWalletPosition[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i];
    const y = b[i];
    if (
      x.asset !== y.asset ||
      x.side !== y.side ||
      x.size !== y.size ||
      x.entryPrice !== y.entryPrice ||
      x.unrealizedPnl !== y.unrealizedPnl ||
      x.liquidationPrice !== y.liquidationPrice ||
      x.fundingSinceOpen !== y.fundingSinceOpen ||
      x.marginUsed !== y.marginUsed ||
      x.leverage !== y.leverage ||
      x.dex !== y.dex ||
      x.walletAddress !== y.walletAddress
    ) {
      return false;
    }
  }
  return true;
}

function asterPositionsEqual(a: AsterWalletPosition[], b: AsterWalletPosition[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i];
    const y = b[i];
    if (
      x.asset !== y.asset ||
      x.side !== y.side ||
      x.size !== y.size ||
      x.entryPrice !== y.entryPrice ||
      x.unrealizedPnl !== y.unrealizedPnl ||
      x.liquidationPrice !== y.liquidationPrice ||
      x.fundingSinceOpen !== y.fundingSinceOpen ||
      x.marginUsed !== y.marginUsed ||
      x.leverage !== y.leverage ||
      x.symbol !== y.symbol ||
      x.walletAddress !== y.walletAddress ||
      x.markPrice !== y.markPrice ||
      x.fundingKnown !== y.fundingKnown ||
      x.fundingSinceOpen !== y.fundingSinceOpen
    ) {
      return false;
    }
  }
  return true;
}

function journalBalancesEqual(a: JournalWalletBalance[], b: JournalWalletBalance[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i];
    const y = b[i];
    if (
      x.address !== y.address ||
      x.name !== y.name ||
      x.venue !== y.venue ||
      x.spotUsd !== y.spotUsd ||
      Boolean(x.unavailable) !== Boolean(y.unavailable) ||
      x.summary.accountValue !== y.summary.accountValue ||
      x.summary.totalEquity !== y.summary.totalEquity ||
      x.summary.perpUpnl !== y.summary.perpUpnl ||
      x.summary.withdrawable !== y.summary.withdrawable ||
      x.summary.marginUsed !== y.summary.marginUsed
    ) {
      return false;
    }
  }
  return true;
}

/** @deprecated Prefer JournalAccountBalanceRow — kept as alias for live hook consumers. */
export type JournalWalletBalance = JournalAccountBalanceRow;
export type { JournalBalanceVenue };

function resolveWalletDisplayName(
  address: string,
  hlWalletNames: Map<string, string>,
): string {
  const normalized = address.toLowerCase();
  const fromMyWallets = findMyWalletNameByAddress(loadMyWalletsLocal(), normalized);
  if (fromMyWallets) return fromMyWallets;
  return hlWalletNames.get(normalized) ?? shortHyperWalletAddress(normalized);
}

function readSources() {
  const resolved = readJournalLiveSourcesFromStorage();
  const creds = loadAsterCredentials();
  return {
    hasHl: resolved.hasHl,
    hlWallets: resolved.hlWallets,
    hlWalletNames: resolved.hlWalletNames,
    hasAster: resolved.hasAster,
    asterWatchAddresses: resolved.asterWatchAddresses,
    wallet: resolved.hlWallets[0] ?? '',
    creds,
    hasAsterApi: isValidAsterCredentials(creds),
  };
}

async function readSourcesHydrated() {
  await ensureAsterCredentialsLoaded();
  return readSources();
}

export type JournalLiveSnapshot = {
  hlPositions: HlWalletPosition[];
  asterPositions: AsterWalletPosition[];
  loading: boolean;
  hasHl: boolean;
  hasAster: boolean;
  hlError: string | null;
  asterError: string | null;
};

export type JournalLiveData = JournalLiveSnapshot & {
  hlBalances: JournalWalletBalance[];
  /** Aster Connected DEX balance cards (public API). */
  asterBalances: JournalWalletBalance[];
  lastUpdated: Date | null;
  error: string | null;
  refresh: () => void | Promise<void>;
  hasSource: boolean;
};

export function useJournalLivePositions(enabled: boolean, pollMs = POLL_MS) {
  const [hlPositions, setHlPositions] = useState<HlWalletPosition[]>([]);
  const [hlBalances, setHlBalances] = useState<JournalWalletBalance[]>([]);
  const [asterBalances, setAsterBalances] = useState<JournalWalletBalance[]>([]);
  const [asterPositions, setAsterPositions] = useState<AsterWalletPosition[]>([]);
  const [loading, setLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hlError, setHlError] = useState<string | null>(null);
  const [asterError, setAsterError] = useState<string | null>(null);
  const [sources, setSources] = useState(readSources);
  const hasSnapshotRef = useRef(false);

  const refresh = useCallback(async () => {
    const nextSources = await readSourcesHydrated();
    setSources(nextSources);

    if (
      !enabled ||
      (!nextSources.hasHl && !nextSources.hasAster && !nextSources.asterWatchAddresses.length)
    ) {
      setHlPositions([]);
      setHlBalances([]);
      setAsterBalances([]);
      setAsterPositions([]);
      setError(null);
      setHlError(null);
      setAsterError(null);
      hasSnapshotRef.current = false;
      setLoading(false);
      return;
    }

    if (!hasSnapshotRef.current) setLoading(true);

    let nextHl: HlWalletPosition[] = [];
    let nextBalances: JournalWalletBalance[] = [];
    let nextAsterBalances: JournalWalletBalance[] = [];
    let nextAster: AsterWalletPosition[] = [];
    let nextHlError: string | null = null;
    let nextAsterError: string | null = null;

    const tasks: Promise<void>[] = [];

    if (nextSources.hasHl) {
      tasks.push(
        (async () => {
          const walletResults: Array<{ wallet: string; snapshot: Awaited<ReturnType<typeof fetchWalletSnapshot>> }> =
            [];
          for (let i = 0; i < nextSources.hlWallets.length; i += 1) {
            const wallet = nextSources.hlWallets[i]!.toLowerCase();
            try {
              const snapshot = await fetchWalletSnapshot(wallet);
              walletResults.push({ wallet, snapshot });
            } catch (err) {
              if (!nextHlError) nextHlError = mapLiveFetchError(err, 'Hyperliquid');
            }
            if (i + 1 < nextSources.hlWallets.length) {
              await new Promise((resolve) => setTimeout(resolve, 250));
            }
          }
          if (walletResults.length === 0) return;
          nextHl = walletResults.flatMap(({ wallet, snapshot }) =>
            snapshot.positions.map((pos) => ({ ...pos, walletAddress: wallet })),
          );
          nextBalances = walletResults.map(({ wallet, snapshot }) => ({
            address: wallet,
            name: resolveWalletDisplayName(wallet, nextSources.hlWalletNames),
            venue: 'hyperliquid' as const,
            summary: snapshot.summary,
            spotUsd: snapshot.spotBalances.reduce((sum, row) => sum + row.usdValue, 0),
            spotBalances: snapshot.spotBalances
              .filter((row) => row.usdValue > 0 || Math.abs(row.total) > 0)
              .map((row) => ({
                asset: row.coin,
                qty: row.total,
                usdValue: row.usdValue,
              })),
          }));
          if (nextHlError && walletResults.length > 0) nextHlError = null;
        })(),
      );
    }

    if (nextSources.asterWatchAddresses.length > 0) {
      tasks.push(
        (async () => {
          const rows: AsterWalletPosition[] = [];
          const balanceRows: JournalWalletBalance[] = [];
          for (let i = 0; i < nextSources.asterWatchAddresses.length; i += 1) {
            const addr = nextSources.asterWatchAddresses[i]!;
            const displayName = resolveWalletDisplayName(addr, nextSources.hlWalletNames);
            const credsForWallet =
              nextSources.hasAsterApi &&
              nextSources.creds.user.trim().toLowerCase() === addr
                ? nextSources.creds
                : null;

            // Balance card still uses public equity when available.
            try {
              const snap = await fetchAsterPublicBalance(addr);
              balanceRows.push(asterBalanceRowFromPublic(snap, displayName));
            } catch {
              balanceRows.push(asterUnavailableBalanceRow(addr, displayName));
            }

            // Prefer matching-wallet keys; still pass session creds so signed-first
            // can run when hasAsterApi just became true after save.
            const live = await loadAsterLivePositions({
              walletAddress: addr,
              creds: credsForWallet ?? nextSources.creds,
            });
            if (live.source === 'signed' && live.positions.length > 0) {
              rows.push(...live.positions);
            } else if (live.signedError) {
              // Do not fall back to entry=0 public rows when signed keys were attempted.
              if (!nextAsterError) nextAsterError = live.signedError;
            } else if (live.positions.length > 0) {
              rows.push(...live.positions);
              const meta = nextSources.creds;
              if (
                !nextAsterError &&
                isValidAsterAddress(meta.user) &&
                isValidAsterAddress(meta.signer) &&
                !meta.privateKey
              ) {
                nextAsterError =
                  'Aster: для entry / маржи / плеча / фандинга нужен Private key — откройте Aster DEX и сохраните ключи';
              }
            }

            if (i + 1 < nextSources.asterWatchAddresses.length) {
              await new Promise((resolve) => setTimeout(resolve, 200));
            }
          }

          // Rebuild Aster balance from signed positions when public card missing / unavailable.
          if (rows.length > 0 && nextSources.hasAsterApi) {
            const apiUser = nextSources.creds.user.trim().toLowerCase();
            const upnl = rows.reduce((s, p) => s + (p.unrealizedPnl || 0), 0);
            const margin = rows.reduce((s, p) => s + (p.marginUsed || 0), 0);
            const hasGoodCard = balanceRows.some((b) => b.address === apiUser && !b.unavailable);
            if (apiUser && !hasGoodCard) {
              balanceRows.push({
                address: apiUser,
                name: resolveWalletDisplayName(apiUser, nextSources.hlWalletNames),
                venue: 'aster',
                spotUsd: 0,
                summary: {
                  totalEquity: margin + upnl,
                  accountValue: margin + upnl,
                  dexAccountValue: 0,
                  marginUsed: margin,
                  withdrawable: 0,
                  spotUsd: 0,
                  perpUpnl: upnl,
                },
              });
            }
          }

          nextAsterBalances = balanceRows;
          nextAster = rows;
          if (rows.length > 0 && !nextAsterError) nextAsterError = null;
        })(),
      );
    }

    await Promise.all(tasks);

    const hlAllowed = nextSources.hlWallets;
    const asterAllowed = [
      ...nextSources.asterWatchAddresses,
      ...(nextSources.hasAsterApi ? [nextSources.creds.user] : []),
    ];
    nextHl = filterJournalLiveByConnectedDex(nextHl, hlAllowed);
    // Aster live rows/balances only for Aster User — never Hyper Connected DEX wallets.
    nextAster = filterJournalLiveByConnectedDex(nextAster, asterAllowed);
    const hlSet = new Set(
      hlAllowed.map((addr) => addr.trim().toLowerCase()).filter((addr) => addr.length > 0),
    );
    const asterSet = new Set(
      asterAllowed.map((addr) => addr.trim().toLowerCase()).filter((addr) => addr.length > 0),
    );
    nextBalances = nextBalances.filter((row) => hlSet.has(row.address.trim().toLowerCase()));
    nextAsterBalances = nextAsterBalances.filter((row) =>
      asterSet.has(row.address.trim().toLowerCase()),
    );

    let positionsChanged = false;
    setHlPositions((prev) => {
      const candidate = shouldReplaceLiveSnapshot(nextHlError, nextHl, prev);
      if (candidate === null) return prev;
      if (hlPositionsEqual(prev, candidate)) return prev;
      positionsChanged = true;
      return candidate;
    });
    setHlBalances((prev) => {
      const candidate = shouldReplaceLiveSnapshot(nextHlError, nextBalances, prev);
      if (candidate === null) return prev;
      if (journalBalancesEqual(prev, candidate)) return prev;
      positionsChanged = true;
      return candidate;
    });
    setAsterBalances((prev) => {
      // Aster wallet errors become unavailable rows — still apply snapshot so Hyper stays up.
      if (journalBalancesEqual(prev, nextAsterBalances)) return prev;
      positionsChanged = true;
      return nextAsterBalances;
    });
    setAsterPositions((prev) => {
      // On Aster poll error: keep last known positions (do not wipe on «Обновить»).
      const applied = applyLiveSnapshotKeepOnError(
        nextAsterError,
        nextAster,
        prev,
        asterPositionsEqual,
      );
      if (applied.changed) positionsChanged = true;
      return applied.value;
    });
    setHlError(nextHlError);
    setAsterError(nextAsterError);
    setError(
      nextHlError && nextAsterError
        ? `${nextHlError} · ${nextAsterError}`
        : (nextHlError ?? nextAsterError),
    );
    if (
      nextHl.length > 0 ||
      nextAster.length > 0 ||
      nextBalances.length > 0 ||
      nextAsterBalances.length > 0
    ) {
      hasSnapshotRef.current = true;
    }
    if (positionsChanged || (nextSources.hasHl && !nextHlError) ||
      (nextSources.asterWatchAddresses.length > 0 && !nextAsterError)) setLastUpdated(new Date());
    if (!nextHlError && !nextAsterError) {
      void postJournalDigestLiveCache(buildDigestLiveCachePayload(nextHl, nextAster));
    }
    setLoading(false);
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    void refresh();
  }, [enabled, refresh]);

  // Keys saved from Aster modal (without waiting for poll) → re-run signed path.
  useEffect(() => {
    if (!enabled) return;
    const onCreds = () => {
      void refresh();
    };
    window.addEventListener(ASTER_CREDENTIALS_CHANGED_EVENT, onCreds);
    return () => window.removeEventListener(ASTER_CREDENTIALS_CHANGED_EVENT, onCreds);
  }, [enabled, refresh]);

  useVisibleInterval(
    () => void refresh(),
    pollMs,
    enabled && (sources.hasHl || sources.hasAster || sources.asterWatchAddresses.length > 0),
    { showDebounceMs: 2_000 },
  );

  return {
    hlPositions,
    hlBalances,
    asterBalances,
    asterPositions,
    loading,
    lastUpdated,
    error,
    hlError,
    asterError,
    refresh,
    hasHl: sources.hasHl,
    hasAster: sources.hasAster,
    hasSource: sources.hasHl || sources.hasAster,
  };
}

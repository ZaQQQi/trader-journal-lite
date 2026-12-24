import { type Trade } from '@/types';
import { aggregateAsterFills, asterTradesToFills, ASTER_VENUE } from '@/asterFills';
import { matchAsterPosition, asterPositionToMeta } from '@/asterPositionMatch';
import {
  type AsterCredentials,
  discoverAsterSymbols,
  fetchAllAsterUserTrades,
  fetchAsterFundingSince,
  fetchAsterPositionRisk,
  isValidAsterAddress,
  isValidAsterCredentials,
  parseAsterWalletPositions,
  type AsterWalletPosition,
} from '@/asterApi';
import { fetchAllAsterPublicUserTrades, fetchAsterPublicBalance } from '@/asterTapi';
import { reconcileClosedDexTrades } from '@/dexTradeReconcile';
import {
  clearSessionAsterCredentials,
  getSessionAsterCredentials,
  setSessionAsterCredentials,
  type StoredAsterCredentials,
} from '@/asterCredentialsSession';
import { apiGet, apiMutate } from '@/apiClient';

export type AsterSyncResult = {
  trades: Trade[];
  fillCount: number;
  errors: string[];
  closedCount: number;
  openCount: number;
  walletPositions: AsterWalletPosition[];
  positionMismatches: string[];
};

export type { StoredAsterCredentials };

export const ASTER_CREDENTIALS_KEY = 'aster-api-credentials:v1';

function normalizeStoredAsterCredentials(
  creds: StoredAsterCredentials | null | undefined,
): StoredAsterCredentials {
  if (!creds || typeof creds !== 'object') {
    return { user: '', signer: '', privateKey: '' };
  }
  return {
    user: typeof creds.user === 'string' ? creds.user.trim().toLowerCase() : '',
    signer: typeof creds.signer === 'string' ? creds.signer.trim().toLowerCase() : '',
    privateKey: typeof creds.privateKey === 'string' ? creds.privateKey.trim() : '',
  };
}

function persistAsterCredentialsMetaOnly(creds: StoredAsterCredentials): void {
  localStorage.setItem(
    ASTER_CREDENTIALS_KEY,
    JSON.stringify({
      user: creds.user,
      signer: creds.signer,
      privateKey: '',
    }),
  );
}

function readAsterCredentialsFromStorage(): StoredAsterCredentials {
  try {
    const raw = localStorage.getItem(ASTER_CREDENTIALS_KEY);
    if (!raw) return { user: '', signer: '', privateKey: '' };
    return normalizeStoredAsterCredentials(JSON.parse(raw) as StoredAsterCredentials | null);
  } catch {
    return { user: '', signer: '', privateKey: '' };
  }
}

/** Persist sealed keys to Desktop disk. Returns false on auth/network failure (session still keeps key). */
export async function persistAsterCredentialsRemote(
  creds: StoredAsterCredentials,
): Promise<boolean> {
  try {
    const res = await apiMutate(
      '/api/aster-credentials',
      JSON.stringify({
        user: creds.user,
        signer: creds.signer,
        privateKey: creds.privateKey,
      }),
    );
    return res.ok || res.status === 204;
  } catch {
    return false;
  }
}

async function clearAsterCredentialsRemote(): Promise<void> {
  try {
    await apiMutate('/api/aster-credentials', JSON.stringify({ clear: true }));
  } catch {
    /* ignore */
  }
}

async function loadAsterCredentialsRemote(): Promise<StoredAsterCredentials | null> {
  try {
    const res = await apiGet('/api/aster-credentials');
    if (!res.ok) return null;
    if (res.status === 204) return null;
    const data = (await res.json()) as {
      user?: string;
      signer?: string;
      privateKey?: string;
    } | null;
    if (!data) return null;
    const normalized = normalizeStoredAsterCredentials({
      user: data.user ?? '',
      signer: data.signer ?? '',
      privateKey: data.privateKey ?? '',
    });
    return isValidAsterCredentials(normalized) ? normalized : null;
  } catch {
    return null;
  }
}

let hydrateRemoteInFlight: Promise<StoredAsterCredentials | null> | null = null;

async function hydrateAsterCredentialsFromRemote(): Promise<StoredAsterCredentials | null> {
  if (isValidAsterCredentials(getSessionAsterCredentials())) {
    return getSessionAsterCredentials();
  }
  if (hydrateRemoteInFlight) return hydrateRemoteInFlight;
  hydrateRemoteInFlight = (async () => {
    try {
      const remote = await loadAsterCredentialsRemote();
      if (!remote) return null;
      setSessionAsterCredentials(remote);
      persistAsterCredentialsMetaOnly(remote);
      return remote;
    } finally {
      hydrateRemoteInFlight = null;
    }
  })();
  return hydrateRemoteInFlight;
}

/**
 * Wait for sealed Aster API keys from Desktop disk when session only has meta / is empty.
 * Call before signed positionRisk / userTrades / income.
 */
export async function ensureAsterCredentialsLoaded(): Promise<StoredAsterCredentials> {
  const session = getSessionAsterCredentials();
  if (isValidAsterCredentials(session)) return session;

  const remote = await hydrateAsterCredentialsFromRemote();
  if (remote) return remote;

  return loadAsterCredentials();
}

export function loadAsterCredentials(): StoredAsterCredentials {
  const session = getSessionAsterCredentials();
  if (isValidAsterCredentials(session)) return session;

  const stored = readAsterCredentialsFromStorage();
  // Legacy: plaintext key in LS — migrate to meta + sealed server file, then strip.
  if (isValidAsterCredentials(stored) && stored.privateKey) {
    setSessionAsterCredentials(stored);
    persistAsterCredentialsMetaOnly(stored);
    void persistAsterCredentialsRemote(stored);
    return getSessionAsterCredentials();
  }

  // Meta in LS (user ± signer, no privateKey): seed session for public poll, hydrate sealed key.
  if (isValidAsterAddress(stored.user)) {
    if (!isValidAsterAddress(session.user)) {
      setSessionAsterCredentials({
        user: stored.user,
        signer: stored.signer,
        privateKey: '',
      });
    } else if (
      // Keep session privateKey if present; only fill missing signer/user from meta.
      !session.privateKey &&
      stored.signer &&
      !session.signer
    ) {
      setSessionAsterCredentials({
        user: session.user || stored.user,
        signer: stored.signer,
        privateKey: '',
      });
    }
    void hydrateAsterCredentialsFromRemote();
    return getSessionAsterCredentials();
  }

  // Session has public user only — still try sealed disk (do NOT early-return forever).
  if (isValidAsterAddress(session.user) && !session.privateKey) {
    void hydrateAsterCredentialsFromRemote();
    return session;
  }

  void hydrateAsterCredentialsFromRemote();
  return session;
}

/**
 * Aster Connected DEX «User (main wallet)» — public address is enough for live poll / balances.
 */
export function loadAsterConnectedUserAddress(): string | null {
  const creds = loadAsterCredentials();
  const user = creds.user.trim().toLowerCase();
  return isValidAsterAddress(user) ? user : null;
}

export function saveAsterCredentials(creds: StoredAsterCredentials | null | undefined): void {
  void saveAsterCredentialsAsync(creds);
}

/** Save session + meta; await sealed disk persist when full API keys are provided. */
export async function saveAsterCredentialsAsync(
  creds: StoredAsterCredentials | null | undefined,
): Promise<{ ok: boolean; diskPersisted: boolean }> {
  const normalized = normalizeStoredAsterCredentials(creds);
  const prev = getSessionAsterCredentials();
  setSessionAsterCredentials(normalized);
  try {
    if (isValidAsterCredentials(normalized)) {
      // Never persist privateKey in localStorage — meta only; key lives in session + sealed server file.
      persistAsterCredentialsMetaOnly(normalized);
      const diskPersisted = await persistAsterCredentialsRemote(normalized);
      if (
        prev.user !== normalized.user ||
        prev.signer !== normalized.signer ||
        prev.privateKey !== normalized.privateKey
      ) {
        notifyAsterCredentialsChanged();
      }
      return { ok: true, diskPersisted };
    }
    if (isValidAsterAddress(normalized.user)) {
      // Public mode: persist User address only (no API wallet).
      persistAsterCredentialsMetaOnly({
        user: normalized.user,
        signer: '',
        privateKey: '',
      });
      return { ok: true, diskPersisted: false };
    }
    localStorage.removeItem(ASTER_CREDENTIALS_KEY);
    await clearAsterCredentialsRemote();
    return { ok: true, diskPersisted: false };
  } catch {
    return { ok: false, diskPersisted: false };
  }
}

export function clearAsterCredentials(): void {
  clearSessionAsterCredentials();
  try {
    localStorage.removeItem(ASTER_CREDENTIALS_KEY);
  } catch {
    /* ignore */
  }
  void clearAsterCredentialsRemote();
}

export function hasSavedAsterCredentials(): boolean {
  return loadAsterConnectedUserAddress() != null;
}

export type AsterKeyPersistStatus = {
  /** Full API keys available in session (after hydrate). */
  sessionReady: boolean;
  /** Sealed file present on server disk. */
  diskReady: boolean;
  /** Signer for UI mask only (never private key). */
  signer: string;
  user: string;
};

/** Hydrate session from disk and report persist status (no private key returned for UI). */
export async function refreshAsterKeyPersistStatus(): Promise<AsterKeyPersistStatus> {
  const loaded = await ensureAsterCredentialsLoaded();
  let diskReady = false;
  try {
    const res = await apiGet('/api/aster-credentials');
    diskReady = res.ok && res.status !== 204;
  } catch {
    diskReady = false;
  }
  return {
    sessionReady: isValidAsterCredentials(loaded),
    diskReady,
    signer: loaded.signer,
    user: loaded.user,
  };
}

/**
 * Form may leave Private key blank when keys already live in session/disk.
 * Merge so Save / Preview still use the sealed key without putting it in the input.
 */
export function resolveAsterFormCredentials(
  form: StoredAsterCredentials,
): StoredAsterCredentials {
  const session = getSessionAsterCredentials();
  const user = (form.user || session.user).trim().toLowerCase();
  const signer = (form.signer || session.signer).trim().toLowerCase();
  const privateKey = form.privateKey.trim() || session.privateKey;
  return { user, signer, privateKey };
}

/** Browser event after Aster API keys land in session (+ sealed disk attempt). */
export const ASTER_CREDENTIALS_CHANGED_EVENT = 'tj:aster-credentials-changed';

export function notifyAsterCredentialsChanged(): void {
  try {
    window.dispatchEvent(new CustomEvent(ASTER_CREDENTIALS_CHANGED_EVENT));
  } catch {
    /* ignore */
  }
}

/**
 * Patch open Aster journal perps from trusted live rows (entryPrice > 0 = signed).
 * Updates size/entry/margin/lev/funding so scale-ins (2.36→3.12) stick without full re-import.
 */
export function applyAsterLiveMetaToOpenTrades(
  trades: Trade[],
  walletPositions: AsterWalletPosition[],
): Trade[] {
  const trusted = walletPositions.filter((p) => p.entryPrice > 0 && p.size > 0);
  if (trusted.length === 0) return trades;

  let changed = false;
  const next = trades.map((trade) => {
    if (trade.exitPrice != null || trade.instrumentType !== 'perp') return trade;
    if (!String(trade.venue || trade.dex || '')
      .toLowerCase()
      .includes('aster')) {
      return trade;
    }
    const matched = matchAsterPosition(trade, trusted);
    if (!matched) return trade;
    const size = matched.size > 0 ? matched.size : trade.size;
    const entryPrice =
      matched.entryPrice > 0 ? matched.entryPrice : trade.entryPrice;
    const margin = matched.marginUsed ?? trade.margin;
    const leverage = matched.leverage ?? trade.leverage;
    const fundingSinceOpen = matched.fundingKnown
      ? matched.fundingSinceOpen
      : trade.fundingSinceOpen;
    const exchangeUnrealizedPnl = matched.unrealizedPnl ?? trade.exchangeUnrealizedPnl;
    const liquidationPrice = matched.liquidationPrice ?? trade.liquidationPrice;
    if (
      size === trade.size &&
      entryPrice === trade.entryPrice &&
      margin === trade.margin &&
      leverage === trade.leverage &&
      fundingSinceOpen === trade.fundingSinceOpen &&
      exchangeUnrealizedPnl === trade.exchangeUnrealizedPnl &&
      liquidationPrice === trade.liquidationPrice
    ) {
      return trade;
    }
    changed = true;
    return {
      ...trade,
      size,
      entryPrice,
      margin,
      leverage,
      fundingSinceOpen,
      exchangeUnrealizedPnl,
      liquidationPrice,
    };
  });
  return changed ? next : trades;
}

function countByStatus(trades: Trade[]): { closedCount: number; openCount: number } {
  let closedCount = 0;
  let openCount = 0;
  for (const trade of trades) {
    if (trade.exitPrice != null) closedCount++;
    else openCount++;
  }
  return { closedCount, openCount };
}

function positionKey(asset: string, side: string): string {
  return `${asset.toUpperCase()}|${side}`;
}

function compareOpenPositions(trades: Trade[], walletPositions: AsterWalletPosition[]): string[] {
  const mismatches: string[] = [];
  const journalOpen = new Map<string, { size: number }>();

  for (const trade of trades) {
    if (trade.exitPrice != null || trade.instrumentType !== 'perp') continue;
    if (!(trade.venue || trade.dex || '').toLowerCase().includes('aster')) continue;
    const key = positionKey(trade.asset, trade.side);
    const prev = journalOpen.get(key);
    if (!prev) journalOpen.set(key, { size: trade.size });
    else journalOpen.set(key, { size: prev.size + trade.size });
  }

  const walletOpen = new Map<string, AsterWalletPosition>();
  for (const pos of walletPositions) {
    walletOpen.set(positionKey(pos.asset, pos.side), pos);
  }

  for (const [key, pos] of walletOpen) {
    const journal = journalOpen.get(key);
    if (!journal) {
      mismatches.push(`${pos.asset} ${pos.side}: на Aster ${pos.size}, в журнале нет`);
      continue;
    }
    const rel = Math.abs(journal.size - pos.size) / Math.max(pos.size, 1e-8);
    if (rel > 0.001) {
      mismatches.push(
        `${pos.asset} ${pos.side}: Aster ${pos.size.toFixed(4)}, журнал ${journal.size.toFixed(4)}`,
      );
    }
  }

  for (const [key, journal] of journalOpen) {
    if (!walletOpen.has(key)) {
      const [asset, side] = key.split('|');
      mismatches.push(`${asset} ${side}: в журнале ${journal.size.toFixed(4)}, на Aster нет`);
    }
  }

  return mismatches;
}

async function enrichOpenTrades(
  trades: Trade[],
  creds: AsterCredentials,
  walletPositions: AsterWalletPosition[],
): Promise<Trade[]> {
  type EnrichItem = {
    trade: Trade;
    matched: AsterWalletPosition;
    meta: ReturnType<typeof asterPositionToMeta>;
    sinceMs: number;
  };

  const items: EnrichItem[] = [];
  for (const trade of trades) {
    if (trade.exitPrice != null || trade.instrumentType !== 'perp') continue;
    const matched = matchAsterPosition(trade, walletPositions);
    if (!matched) continue;
    items.push({
      trade,
      matched,
      meta: asterPositionToMeta(matched),
      sinceMs: new Date(trade.entryDate).getTime(),
    });
  }

  const fundingMap = new Map<string, number>();
  await Promise.all(
    items.map(async (item) => {
      try {
        const funding = await fetchAsterFundingSince(creds, item.matched.symbol, item.sinceMs);
        fundingMap.set(item.trade.id, funding);
      } catch {
        /* keep stored */
      }
    }),
  );

  const enrichedById = new Map<string, Trade>();
  for (const { trade, matched, meta } of items) {
    enrichedById.set(trade.id, {
      ...trade,
      // Prefer exchange size/entry so missed scale-in fills (доборы) do not leave
      // journal size/avg stuck below Aster (e.g. 2.36 vs 3.12).
      size: matched.size > 0 ? matched.size : trade.size,
      entryPrice:
        meta.entryPrice != null && meta.entryPrice > 0 ? meta.entryPrice : trade.entryPrice,
      exchangeUnrealizedPnl: meta.unrealizedPnl ?? trade.exchangeUnrealizedPnl,
      liquidationPrice: meta.liquidationPrice ?? trade.liquidationPrice,
      fundingSinceOpen:
        fundingMap.get(trade.id) ?? trade.fundingSinceOpen ?? matched.fundingSinceOpen,
      margin: matched.marginUsed ?? trade.margin,
      leverage: matched.leverage ?? trade.leverage,
      note: trade.note?.includes('Aster')
        ? trade.note
        : `${ASTER_VENUE} · ${creds.user.slice(0, 6)}…${creds.user.slice(-4)}`,
    });
  }

  return trades.map((trade) => enrichedById.get(trade.id) ?? trade);
}

export async function syncAsterTradesPublic(address: string): Promise<AsterSyncResult> {
  const normalized = address.trim().toLowerCase();
  if (!/^0x[a-f0-9]{40}$/.test(normalized)) {
    return {
      trades: [],
      fillCount: 0,
      errors: ['Укажите корректный адрес кошелька Aster (0x…)'],
      closedCount: 0,
      openCount: 0,
      walletPositions: [],
      positionMismatches: [],
    };
  }

  try {
    const balance = await fetchAsterPublicBalance(normalized);
    if (balance.accountPrivacy === 'enabled') {
      return {
        trades: [],
        fillCount: 0,
        errors: ['На Aster включена приватность счёта — публичный просмотр недоступен'],
        closedCount: 0,
        openCount: 0,
        walletPositions: [],
        positionMismatches: [],
      };
    }

    const walletPositions = balance.positions;
    const rawTrades = await fetchAllAsterPublicUserTrades(normalized);
    if (rawTrades.length === 0) {
      return {
        trades: [],
        fillCount: 0,
        errors: [],
        closedCount: 0,
        openCount: walletPositions.length,
        walletPositions,
        positionMismatches: [],
      };
    }

    const fills = asterTradesToFills(rawTrades);
    const aggregated = aggregateAsterFills(fills);
    const { trades: closed } = reconcileClosedDexTrades(aggregated, {
      hlPositions: [],
      asterPositions: walletPositions,
      hasHl: false,
      hasAster: true,
    });
    // Public tapi often omits entry; still prefer exchange size for open perps (scale-ins).
    const trades = closed.map((t) => {
      if (t.exitPrice != null || t.instrumentType !== 'perp') return t;
      const matched = matchAsterPosition(t, walletPositions);
      if (!matched || !(matched.size > 0)) return t;
      if (Math.abs(matched.size - t.size) / Math.max(matched.size, 1e-8) <= 0.001) return t;
      return { ...t, size: matched.size };
    });

    const { closedCount, openCount } = countByStatus(trades);
    const positionMismatches = compareOpenPositions(trades, walletPositions);

    return {
      trades,
      fillCount: rawTrades.length,
      errors: [],
      closedCount,
      openCount,
      positionMismatches,
      walletPositions,
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Ошибка синхронизации Aster';
    return {
      trades: [],
      fillCount: 0,
      errors: [msg],
      closedCount: 0,
      openCount: 0,
      walletPositions: [],
      positionMismatches: [],
    };
  }
}

export async function syncAsterTrades(creds: AsterCredentials): Promise<AsterSyncResult> {
  const errors: string[] = [];

  if (!isValidAsterCredentials(creds)) {
    return {
      trades: [],
      fillCount: 0,
      errors: ['Укажите корректные данные API Aster (user, signer, private key)'],
      closedCount: 0,
      openCount: 0,
      walletPositions: [],
      positionMismatches: [],
    };
  }

  try {
    const normalized: AsterCredentials = {
      user: creds.user.trim().toLowerCase(),
      signer: creds.signer.trim().toLowerCase(),
      privateKey: creds.privateKey.trim(),
    };

    const symbols = await discoverAsterSymbols(normalized);
    if (symbols.length === 0) {
      const rawPositions = await fetchAsterPositionRisk(normalized);
      const walletPositions = parseAsterWalletPositions(rawPositions);
      return {
        trades: [],
        fillCount: 0,
        errors: [],
        closedCount: 0,
        openCount: walletPositions.length,
        walletPositions,
        positionMismatches: [],
      };
    }

    const [rawTrades, rawPositions] = await Promise.all([
      fetchAllAsterUserTrades(normalized, symbols),
      fetchAsterPositionRisk(normalized),
    ]);

    const walletPositions = parseAsterWalletPositions(rawPositions);
    const fills = asterTradesToFills(rawTrades);
    const aggregated = aggregateAsterFills(fills);
    const enriched = await enrichOpenTrades(aggregated, normalized, walletPositions);
    const { trades } = reconcileClosedDexTrades(enriched, {
      hlPositions: [],
      asterPositions: walletPositions,
      hasHl: false,
      hasAster: true,
    });

    const { closedCount, openCount } = countByStatus(trades);
    const positionMismatches = compareOpenPositions(trades, walletPositions);

    return {
      trades,
      fillCount: rawTrades.length,
      errors,
      closedCount,
      openCount,
      walletPositions,
      positionMismatches,
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Ошибка синхронизации Aster';
    return {
      trades: [],
      fillCount: 0,
      errors: [msg],
      closedCount: 0,
      openCount: 0,
      walletPositions: [],
      positionMismatches: [],
    };
  }
}

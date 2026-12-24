/** Storage key for My Wallet list (must match src/myWalletStorage.ts). */
export const MY_WALLETS_STORAGE_KEY = 'trade-journal:my-wallets:v1';

type LooseWallet = {
  id?: string;
  name?: string;
  address?: string;
  addresses?: { chain?: string; address?: string }[];
  dexLabels?: string[];
  source?: string;
  relation?: string;
  createdAt?: string;
  updatedAt?: string;
};

function asArray(raw: string | null | undefined): LooseWallet[] {
  if (raw == null || raw === '') return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as LooseWallet[]) : [];
  } catch {
    return [];
  }
}

function primaryAddress(wallet: LooseWallet): string {
  const fromList = wallet.addresses?.find((a) => typeof a?.address === 'string')?.address;
  const raw = (fromList || wallet.address || '').trim();
  return raw.toLowerCase();
}

function addressKeys(wallet: LooseWallet): string[] {
  const keys = new Set<string>();
  const primary = primaryAddress(wallet);
  if (primary) keys.add(primary);
  for (const item of wallet.addresses ?? []) {
    const addr = (item?.address || '').trim().toLowerCase();
    if (addr) keys.add(addr);
  }
  return [...keys];
}

function isWatch(wallet: LooseWallet): boolean {
  return wallet.relation === 'watch';
}

function mergeDexLabels(a: string[] | undefined, b: string[] | undefined): string[] {
  const out = new Set<string>();
  for (const label of [...(a ?? []), ...(b ?? [])]) {
    const trimmed = label.trim();
    if (trimmed) out.add(trimmed);
  }
  return [...out].sort((x, y) => x.localeCompare(y, 'ru'));
}

function mergeAddresses(
  a: LooseWallet['addresses'],
  b: LooseWallet['addresses'],
): { chain: string; address: string }[] {
  const map = new Map<string, { chain: string; address: string }>();
  for (const item of [...(a ?? []), ...(b ?? [])]) {
    const address = (item?.address || '').trim();
    if (!address) continue;
    const chain = (item?.chain || 'evm').trim() || 'evm';
    const key = `${chain}:${address.toLowerCase()}`;
    if (!map.has(key)) map.set(key, { chain, address });
  }
  return [...map.values()];
}

function mergeOne(existing: LooseWallet, incoming: LooseWallet): LooseWallet {
  const addresses = mergeAddresses(existing.addresses, incoming.addresses);
  const primary =
    existing.address?.trim() ||
    incoming.address?.trim() ||
    addresses[0]?.address ||
    '';
  const relation =
    isWatch(existing) || isWatch(incoming) ? 'watch' : (existing.relation || incoming.relation || 'own');
  const preferIncomingName =
    isWatch(incoming) &&
    typeof incoming.name === 'string' &&
    incoming.name.trim() &&
    (!existing.name || existing.source !== 'manual');
  return {
    ...existing,
    ...incoming,
    id: existing.id || incoming.id,
    name: preferIncomingName
      ? incoming.name!.trim()
      : existing.name?.trim() || incoming.name?.trim() || primary,
    address: primary,
    addresses: addresses.length
      ? addresses
      : primary
        ? [{ chain: 'evm', address: primary }]
        : [],
    dexLabels: mergeDexLabels(existing.dexLabels, incoming.dexLabels),
    source: existing.source === 'manual' ? 'manual' : incoming.source || existing.source || 'manual',
    relation,
    createdAt: existing.createdAt || incoming.createdAt,
    updatedAt: new Date().toISOString(),
  };
}

/** Count watch wallets in a my-wallets JSON payload. */
export function countWatchWalletsInRaw(raw: string | null | undefined): number {
  return asArray(raw).filter(isWatch).length;
}

export function countWalletsInRaw(raw: string | null | undefined): number {
  return asArray(raw).length;
}

/**
 * Merge Chrome/web my-wallets into desktop list.
 * - Keeps desktop-only wallets
 * - Adds missing wallets from incoming
 * - Never demotes watch → own when either side is watch
 */
export function mergeMyWalletsRaw(
  existingRaw: string | null | undefined,
  incomingRaw: string | null | undefined,
): string {
  const existing = asArray(existingRaw);
  const incoming = asArray(incomingRaw);
  if (incoming.length === 0) {
    return existingRaw && existingRaw.trim() ? existingRaw : '[]';
  }
  if (existing.length === 0) {
    return JSON.stringify(incoming);
  }

  const byAddress = new Map<string, number>();
  const out: LooseWallet[] = existing.map((w, index) => {
    for (const key of addressKeys(w)) {
      if (!byAddress.has(key)) byAddress.set(key, index);
    }
    return { ...w };
  });

  for (const wallet of incoming) {
    const keys = addressKeys(wallet);
    let hit: number | undefined;
    for (const key of keys) {
      if (byAddress.has(key)) {
        hit = byAddress.get(key);
        break;
      }
    }
    if (hit == null) {
      const index = out.length;
      out.push({ ...wallet });
      for (const key of keys) byAddress.set(key, index);
      continue;
    }
    out[hit] = mergeOne(out[hit]!, wallet);
    for (const key of addressKeys(out[hit]!)) byAddress.set(key, hit);
  }

  return JSON.stringify(out);
}

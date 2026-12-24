export type LedgerFilter = 'all' | 'deposit' | 'withdraw' | 'spotToPerp' | 'perpToSpot';

export type LedgerKind = Exclude<LedgerFilter, 'all'> | 'other';

export type LedgerDirection = 'in' | 'out' | 'move';

export type HlLedgerEntry = {
  time: number;
  hash: string;
  kind: LedgerKind;
  direction: LedgerDirection;
  title: string;
  token: string;
  amount: number;
  detail: string;
};

type RawDelta = {
  type?: string;
  usdc?: string;
  usdcValue?: string;
  amount?: string;
  token?: string;
  toPerp?: boolean;
  isDeposit?: boolean;
  user?: string;
  destination?: string;
  sourceDex?: string;
  destinationDex?: string;
};

type RawUpdate = {
  time?: number;
  hash?: string;
  delta?: RawDelta;
};

function tokenAmount(delta: RawDelta): number {
  const raw = delta.amount ?? delta.usdc ?? delta.usdcValue;
  const value = Number(raw);
  return Number.isFinite(value) ? Math.abs(value) : 0;
}

function tokenSymbol(delta: RawDelta): string {
  const token = delta.token?.trim();
  return token ? token : 'USDC';
}

function shortAddress(address: string): string {
  const value = address.trim();
  if (value.length < 12) return value;
  return `${value.slice(0, 6)}…${value.slice(-4)}`;
}

function dexName(dex: string | undefined): string {
  if (dex === 'spot') return 'spot';
  if (dex == null || dex === '') return 'perp';
  return dex;
}

function routeLabel(delta: RawDelta): string {
  if (delta.sourceDex == null && delta.destinationDex == null) return '';
  const from = dexName(delta.sourceDex);
  const to = dexName(delta.destinationDex);
  return from === to ? from : `${from} → ${to}`;
}

function humanizeType(type: string): string {
  return type.replace(/([A-Z])/g, ' $1').replace(/^./, (char) => char.toUpperCase()).trim();
}

function sameAddress(left: string | undefined, right: string): boolean {
  return (left ?? '').toLowerCase() === right;
}

export function formatTokenAmount(amount: number): string {
  const abs = Math.abs(amount);
  if (!Number.isFinite(abs)) return '0';
  if (abs >= 1_000_000) return `${trimZeros((abs / 1_000_000).toFixed(3))}M`;
  if (abs >= 1_000) return `${trimZeros((abs / 1_000).toFixed(3))}K`;
  if (abs >= 1) return trimZeros(abs.toFixed(4));
  if (abs === 0) return '0';
  return trimZeros(abs.toPrecision(3));
}

function trimZeros(value: string): string {
  return value.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}

export function ledgerEntriesFromUpdates(rows: unknown[], wallet: string): HlLedgerEntry[] {
  const owner = wallet.trim().toLowerCase();
  const entries: HlLedgerEntry[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const update = row as RawUpdate;
    const time = Number(update.time);
    if (!Number.isFinite(time) || !update.delta) continue;
    entries.push({
      time,
      hash: typeof update.hash === 'string' ? update.hash : '',
      ...describeDelta(update.delta, owner),
    });
  }
  entries.sort((a, b) => b.time - a.time);
  return entries;
}

function describeDelta(delta: RawDelta, wallet: string): Omit<HlLedgerEntry, 'time' | 'hash'> {
  const amount = tokenAmount(delta);
  const token = tokenSymbol(delta);
  const from = delta.user ?? '';
  const to = delta.destination ?? '';
  const incoming = sameAddress(to, wallet) && !sameAddress(from, wallet);
  const outgoing = sameAddress(from, wallet) && !sameAddress(to, wallet);
  const ownMove = sameAddress(from, wallet) && (sameAddress(to, wallet) || to === '');
  const route = routeLabel(delta);

  if (delta.type === 'deposit') {
    return { kind: 'deposit', direction: 'in', title: 'Deposit', token, amount, detail: '' };
  }
  if (delta.type === 'withdraw') {
    return { kind: 'withdraw', direction: 'out', title: 'Withdrawal', token, amount, detail: '' };
  }
  if (delta.type === 'accountClassTransfer') {
    const toPerp = delta.toPerp !== false;
    return {
      kind: toPerp ? 'spotToPerp' : 'perpToSpot',
      direction: 'move',
      title: toPerp ? 'Spot → Perp' : 'Perp → Spot',
      token,
      amount,
      detail: '',
    };
  }
  if (delta.type === 'cStakingTransfer') {
    const stakingIn = delta.isDeposit !== false;
    return {
      kind: 'other',
      direction: 'move',
      title: 'c Staking Transfer',
      token,
      amount,
      detail: stakingIn ? 'to staking' : 'from staking',
    };
  }

  const movedDex =
    ownMove &&
    delta.sourceDex != null &&
    delta.destinationDex != null &&
    dexName(delta.sourceDex) !== dexName(delta.destinationDex);
  if (movedDex && dexName(delta.sourceDex) === 'spot' && dexName(delta.destinationDex) === 'perp') {
    return { kind: 'spotToPerp', direction: 'move', title: 'Spot → Perp', token, amount, detail: '' };
  }
  if (movedDex && dexName(delta.sourceDex) === 'perp' && dexName(delta.destinationDex) === 'spot') {
    return { kind: 'perpToSpot', direction: 'move', title: 'Perp → Spot', token, amount, detail: '' };
  }

  if (delta.type === 'send' || delta.type === 'spotTransfer' || delta.type === 'internalTransfer') {
    const detailParts: string[] = [];
    if (incoming && from) detailParts.push(`from ${shortAddress(from)}`);
    if (outgoing && to) detailParts.push(`to ${shortAddress(to)}`);
    if (route && dexName(delta.sourceDex) !== dexName(delta.destinationDex)) detailParts.push(route);
    if (delta.type === 'spotTransfer') detailParts.push('spot transfer');
    const withdrawDest =
      to.toLowerCase() === '0x2000000000000000000000000000000000000000';
    const stable =
      !token ||
      token.toUpperCase() === 'USDC' ||
      token.toUpperCase() === 'USDT' ||
      token.toUpperCase().includes('USDC') ||
      token.toUpperCase().includes('USDT');
    // Bridge-style USDC in → Deposit; non-stable spotTransfer → Transfer in (not your bridge).
    const title = withdrawDest
      ? 'Withdrawal'
      : incoming
        ? stable
          ? 'Deposit'
          : 'Transfer in'
        : outgoing
          ? stable
            ? 'Transfer out'
            : 'Transfer out'
          : 'Transfer';
    return {
      kind: withdrawDest ? 'withdraw' : 'other',
      direction: incoming ? 'in' : outgoing ? 'out' : 'move',
      title,
      token,
      amount,
      detail: detailParts.join(' · '),
    };
  }

  const detailParts: string[] = [];
  if (incoming && from) detailParts.push(`from ${shortAddress(from)}`);
  if (outgoing && to) detailParts.push(`to ${shortAddress(to)}`);
  if (route && delta.sourceDex != null && dexName(delta.sourceDex) !== dexName(delta.destinationDex)) {
    detailParts.push(route);
  }
  return {
    kind: 'other',
    direction: incoming ? 'in' : outgoing ? 'out' : 'move',
    title: delta.type ? humanizeType(delta.type) : 'Transfer',
    token,
    amount,
    detail: detailParts.join(' · '),
  };
}

export function filterLedger(entries: HlLedgerEntry[], filter: LedgerFilter): HlLedgerEntry[] {
  if (filter === 'all') return entries;
  return entries.filter((entry) => entry.kind === filter);
}

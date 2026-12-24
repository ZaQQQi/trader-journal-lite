/** Shared client/server types — keep free of path aliases (server tsconfig has no `@/`). */

export type WalletMoveKind = 'swap' | 'send' | 'receive';

export type WalletMoveLeg = {
  symbol: string;
  amount: number;
  usd: number | null;
};

export type WalletMoveEvent = {
  id: string;
  /** EvmOnChainChain id, e.g. ethereum */
  chain: string;
  time: number;
  kind: WalletMoveKind;
  walletAddress: string;
  sold: WalletMoveLeg | null;
  bought: WalletMoveLeg | null;
  protocol: string | null;
  counterparty: string | null;
  txHash: string;
  explorerUrl: string;
  usdNotional: number;
};

export type EvmWalletActivitySnapshot = {
  address: string;
  events: WalletMoveEvent[];
  loadedChains: string[];
  errors: Record<string, string>;
  fetchedAt: string;
};

export type WalletMoveLocale = 'ru' | 'en';

function formatUsdCompact(usd: number | null | undefined, locale: WalletMoveLocale): string | null {
  if (usd == null || !Number.isFinite(usd) || usd <= 0) return null;
  const abs = Math.abs(usd);
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    const text = m >= 100 ? m.toFixed(0) : m >= 10 ? m.toFixed(1) : m.toFixed(2);
    return locale === 'ru' ? `~$${text.replace('.', ',')} млн` : `~$${text}M`;
  }
  if (abs >= 1_000) {
    const k = abs / 1_000;
    const text = k >= 100 ? k.toFixed(0) : k.toFixed(1);
    return locale === 'ru' ? `~$${text.replace('.', ',')} тыс.` : `~$${text}K`;
  }
  return `~$${abs.toFixed(0)}`;
}

function formatAmount(amount: number): string {
  if (!Number.isFinite(amount)) return '0';
  const abs = Math.abs(amount);
  if (abs >= 1_000_000) return `${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return abs.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (abs >= 1) return abs.toLocaleString('en-US', { maximumFractionDigits: 4 });
  if (abs >= 0.0001) return abs.toPrecision(4);
  return abs.toExponential(2);
}

export type WalletMoveTone = 'receive' | 'sell' | 'buy' | 'send' | 'neutral';

function isStableMoveSymbol(symbol: string): boolean {
  return /^(USD[CT]?|DAI|USDS|USDE|FRAX|GUSD|LUSD|EURC|EUROC|SUSDS|SDAI|USDT0)$/i.test(
    symbol.trim(),
  );
}

/** Visual / wording tone: receive=green, sell=red, buy=yellow. */
export function resolveWalletMoveTone(
  event: Pick<WalletMoveEvent, 'kind' | 'sold' | 'bought'>,
): WalletMoveTone {
  if (event.kind === 'receive') return 'receive';
  if (event.kind === 'send') return 'sell';
  if (event.kind === 'swap' && event.sold && event.bought) {
    const soldStable = isStableMoveSymbol(event.sold.symbol);
    const boughtStable = isStableMoveSymbol(event.bought.symbol);
    // Stable → risk asset: buy. Risk → stable (or stable→stable): sell.
    if (soldStable && !boughtStable) return 'buy';
    return 'sell';
  }
  return 'neutral';
}

/** Build a news-style headline for a classified wallet move. */
export function buildWalletMoveHeadline(
  event: Pick<WalletMoveEvent, 'kind' | 'sold' | 'bought' | 'protocol' | 'usdNotional'>,
  walletName: string,
  locale: WalletMoveLocale = 'ru',
): string {
  const name = walletName.trim() || (locale === 'ru' ? 'Кошелёк' : 'Wallet');
  const via =
    event.protocol != null && event.protocol.trim()
      ? locale === 'ru'
        ? ` через ${event.protocol}`
        : ` via ${event.protocol}`
      : '';

  if (event.kind === 'swap' && event.sold && event.bought) {
    const tone = resolveWalletMoveTone(event);
    if (tone === 'buy') {
      const usd =
        formatUsdCompact(event.bought.usd ?? event.usdNotional, locale) ??
        formatUsdCompact(event.sold.usd, locale);
      const usdPart = usd ? ` (${usd})` : '';
      if (locale === 'ru') {
        return `${name} купил ${formatAmount(event.bought.amount)} $${event.bought.symbol}${usdPart} за $${event.sold.symbol}${via}`;
      }
      return `${name} bought ${formatAmount(event.bought.amount)} $${event.bought.symbol}${usdPart} for $${event.sold.symbol}${via}`;
    }
    const usd =
      formatUsdCompact(event.sold.usd ?? event.usdNotional, locale) ??
      formatUsdCompact(event.bought.usd, locale);
    const usdPart = usd ? ` (${usd})` : '';
    if (locale === 'ru') {
      return `${name} продал ${formatAmount(event.sold.amount)} $${event.sold.symbol}${usdPart} за $${event.bought.symbol}${via}`;
    }
    return `${name} sold ${formatAmount(event.sold.amount)} $${event.sold.symbol}${usdPart} for $${event.bought.symbol}${via}`;
  }

  if (event.kind === 'send' && event.sold) {
    const usd = formatUsdCompact(event.sold.usd ?? event.usdNotional, locale);
    const usdPart = usd ? ` (${usd})` : '';
    if (locale === 'ru') {
      return `${name} отправил ${formatAmount(event.sold.amount)} $${event.sold.symbol}${usdPart}${via}`;
    }
    return `${name} sent ${formatAmount(event.sold.amount)} $${event.sold.symbol}${usdPart}${via}`;
  }

  if (event.kind === 'receive' && event.bought) {
    const usd = formatUsdCompact(event.bought.usd ?? event.usdNotional, locale);
    const usdPart = usd ? ` (${usd})` : '';
    if (locale === 'ru') {
      return `${name} получил ${formatAmount(event.bought.amount)} $${event.bought.symbol}${usdPart}${via}`;
    }
    return `${name} received ${formatAmount(event.bought.amount)} $${event.bought.symbol}${usdPart}${via}`;
  }

  return locale === 'ru' ? `${name}: движение средств` : `${name}: token move`;
}

export function classifyTransferGroup(input: {
  chain: string;
  txHash: string;
  time: number;
  walletAddress: string;
  outbound: WalletMoveLeg[];
  inbound: WalletMoveLeg[];
  protocol: string | null;
  counterparty: string | null;
  explorerUrl: string;
}): WalletMoveEvent {
  const sold = pickPrimaryLeg(input.outbound);
  const bought = pickPrimaryLeg(input.inbound);
  let kind: WalletMoveKind = 'send';
  if (sold && bought) kind = 'swap';
  else if (bought && !sold) kind = 'receive';
  else kind = 'send';

  const usdNotional = Math.max(
    sold?.usd != null && Number.isFinite(sold.usd) ? Math.abs(sold.usd) : 0,
    bought?.usd != null && Number.isFinite(bought.usd) ? Math.abs(bought.usd) : 0,
  );

  return {
    id: `${input.chain}:${input.txHash}`,
    chain: input.chain,
    time: input.time,
    kind,
    walletAddress: input.walletAddress.toLowerCase(),
    sold,
    bought,
    protocol: input.protocol,
    counterparty: input.counterparty,
    txHash: input.txHash,
    explorerUrl: input.explorerUrl,
    usdNotional,
  };
}

function pickPrimaryLeg(legs: WalletMoveLeg[]): WalletMoveLeg | null {
  if (legs.length === 0) return null;
  const sorted = [...legs].sort((a, b) => (b.usd ?? 0) - (a.usd ?? 0) || b.amount - a.amount);
  const top = sorted[0]!;
  // Merge same-symbol legs
  const same = legs.filter((l) => l.symbol.toUpperCase() === top.symbol.toUpperCase());
  if (same.length === 1) return top;
  return {
    symbol: top.symbol,
    amount: same.reduce((s, l) => s + l.amount, 0),
    usd: same.every((l) => l.usd != null)
      ? same.reduce((s, l) => s + (l.usd ?? 0), 0)
      : top.usd,
  };
}

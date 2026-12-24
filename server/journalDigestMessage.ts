/** Серверный формат Telegram-дайджеста и общий набор открытых позиций. */
import { cleanHlAsset } from '../src/cleanHlAsset.ts';
import { buildJournalOpenPositionSet } from '../src/journalOpenPositionSet.ts';

export type DigestTrade = {
  id: string;
  asset: string;
  side: 'long' | 'short';
  entryDate: string;
  entryPrice: number;
  size: number;
  quoteVolume?: number;
  exitDate?: string;
  exitPrice?: number;
  fee?: number;
  realizedPnl?: number;
  closeFillPnl?: number;
  exchangeUnrealizedPnl?: number;
  margin?: number;
  positionValue?: number;
  venue?: string;
  dex?: string;
  hlDex?: string;
  walletAddress?: string;
  staleCache?: boolean;
};

export type DigestLocale = 'ru' | 'en';

export type DigestContentOptions = {
  includeOpenPositions: boolean;
  includeSummary: boolean;
  includeClosedPeriod: boolean;
  closedPeriodDays: number;
  messageLocale: DigestLocale;
};

function migrateDigestTrade(raw: Partial<DigestTrade> & { id: string }): DigestTrade {
  const legacy = raw as Record<string, unknown>;
  const oldUnit = legacy.volumeUnit as string | undefined;
  const legacyVolume = legacy.volume as number | undefined;
  let quoteVolume = raw.quoteVolume;
  if (quoteVolume == null && legacyVolume != null && oldUnit && oldUnit !== 'coins') {
    quoteVolume = legacyVolume;
  }
  const size =
    raw.size ??
    (legacyVolume != null && oldUnit && oldUnit !== 'coins' ? 0 : (legacyVolume ?? 0));
  return {
    id: raw.id,
    asset: raw.asset ?? '',
    side: raw.side === 'short' ? 'short' : 'long',
    entryDate: raw.entryDate ?? '',
    entryPrice: raw.entryPrice ?? 0,
    size,
    quoteVolume,
    exitDate: raw.exitDate,
    exitPrice: raw.exitPrice,
    fee: raw.fee,
    realizedPnl: raw.realizedPnl,
    closeFillPnl: raw.closeFillPnl,
    exchangeUnrealizedPnl: raw.exchangeUnrealizedPnl,
    margin: raw.margin,
    positionValue: raw.positionValue,
    venue: raw.venue,
    dex: raw.dex,
    hlDex: raw.hlDex,
    staleCache: raw.staleCache === true,
    walletAddress:
      typeof (legacy.walletAddress as string | undefined) === 'string'
        ? (legacy.walletAddress as string).trim().toLowerCase()
        : raw.walletAddress,
  };
}

export function parseDigestTrades(raw: string): DigestTrade[] {
  try {
    const parsed = JSON.parse(raw) as Array<Partial<DigestTrade> & { id: string }>;
    if (!Array.isArray(parsed)) return [];
    return parsed.map((p) => migrateDigestTrade(p));
  } catch {
    return [];
  }
}

function isOpen(t: DigestTrade): boolean {
  return t.exitPrice == null;
}

function isHyperliquidVenue(t: DigestTrade): boolean {
  const v = `${t.venue ?? ''} ${t.dex ?? ''}`.toLowerCase();
  return v.includes('hyper');
}

function isAsterVenue(t: DigestTrade): boolean {
  return (t.venue ?? '').toLowerCase().includes('aster');
}

/** Journal file + live HL/Aster opens (same idea as «Актуальные позиции»). */
export function mergeDigestTradesWithLiveOpens(
  trades: DigestTrade[],
  liveOpens: DigestTrade[],
): DigestTrade[] {
  const closed = trades.filter((t) => !isOpen(t));
  const journalOpens = trades.filter(isOpen);
  const journalMatchTrades = journalOpens.map((trade) => ({
    id: trade.id,
    asset: trade.asset,
    side: trade.side,
    venue: trade.venue,
    dex: trade.dex,
    hlDex: trade.hlDex,
    walletAddress: trade.walletAddress,
    raw: trade,
  }));
  const liveMatchPositions = liveOpens
    .filter((trade) => isOpen(trade) && (isHyperliquidVenue(trade) || isAsterVenue(trade)))
    .map((trade) => ({
      source: isHyperliquidVenue(trade) ? 'hyperliquid' as const : 'aster' as const,
      asset: trade.asset,
      side: trade.side,
      dex: trade.dex ?? trade.hlDex,
      walletAddress: trade.walletAddress,
      unrealizedPnl: trade.exchangeUnrealizedPnl ?? 0,
      raw: trade,
    }));
  const positionSet = buildJournalOpenPositionSet(journalMatchTrades, liveMatchPositions);
  const mergedOpens: DigestTrade[] = positionSet.livePositions.map(({ position, matchedTrades }) => {
    const live = position.raw;
    const journal = matchedTrades[0]?.raw;
    return {
      ...journal,
      ...live,
      id: journal?.id ?? live.id,
      asset: position.source === 'hyperliquid'
        ? cleanHlAsset(position.asset)
        : position.asset,
      side: position.side,
      entryPrice: live.entryPrice > 0 ? live.entryPrice : journal?.entryPrice ?? 0,
      size: live.size > 0 ? live.size : journal?.size ?? 0,
      exchangeUnrealizedPnl: position.unrealizedPnl,
      margin: live.margin ?? journal?.margin,
      positionValue: live.positionValue ?? journal?.positionValue,
      venue: live.venue ?? journal?.venue,
      dex: live.dex ?? journal?.dex,
      hlDex: live.hlDex ?? journal?.hlDex,
      walletAddress: live.walletAddress ?? journal?.walletAddress,
    };
  });
  return [...closed, ...mergedOpens, ...positionSet.journalTrades.map(({ raw }) => raw)];
}

function isClosed(t: DigestTrade): boolean {
  return t.exitPrice != null;
}

function notional(t: DigestTrade): { size: number } | null {
  if (t.size > 0) return { size: t.size };
  if (t.quoteVolume != null && t.quoteVolume > 0 && t.entryPrice > 0) {
    return { size: t.quoteVolume / t.entryPrice };
  }
  return null;
}

function pnlBase(t: DigestTrade, pnl: number): number {
  if (t.margin != null && t.margin > 0) return t.margin;
  if (t.positionValue != null && t.positionValue > 0) return t.positionValue;
  const n = notional(t);
  if (n && t.entryPrice > 0) return Math.abs(n.size * t.entryPrice);
  return Math.abs(pnl) || 1;
}

function openPnlBase(t: DigestTrade): number | null {
  if (t.margin != null && t.margin > 0) return t.margin;
  if (t.positionValue != null && t.positionValue > 0) return t.positionValue;
  const n = notional(t);
  return n && t.entryPrice > 0 ? Math.abs(n.size * t.entryPrice) : null;
}

function tradePnl(t: DigestTrade): { pnl: number; pnlPct: number | null } {
  if (isClosed(t) && t.closeFillPnl != null) {
    const pnl = t.closeFillPnl;
    const base = pnlBase(t, pnl);
    return { pnl, pnlPct: base !== 0 ? (pnl / base) * 100 : 0 };
  }
  if (isClosed(t) && t.realizedPnl != null) {
    const pnl = t.realizedPnl;
    const base = pnlBase(t, pnl);
    return { pnl, pnlPct: base !== 0 ? (pnl / base) * 100 : 0 };
  }
  if (isOpen(t) && t.exchangeUnrealizedPnl != null) {
    const pnl = t.exchangeUnrealizedPnl;
    const base = openPnlBase(t);
    return { pnl, pnlPct: base != null ? (pnl / base) * 100 : null };
  }
  const n = notional(t);
  if (!n) return { pnl: 0, pnlPct: 0 };
  const exit = t.exitPrice ?? t.entryPrice;
  const diff = t.side === 'long' ? exit - t.entryPrice : t.entryPrice - exit;
  const fee = t.fee ?? 0;
  const pnl = isClosed(t) ? n.size * diff - fee : n.size * diff;
  const base = isOpen(t) ? openPnlBase(t) : pnlBase(t, pnl);
  return { pnl, pnlPct: base != null ? (pnl / base) * 100 : 0 };
}

function formatMoney(n: number): string {
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  return (
    sign + '$' + abs.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  );
}

function formatPct(n: number | null): string {
  if (n == null) return '—';
  const sign = n < 0 ? '-' : '+';
  return (
    sign +
    Math.abs(n).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) +
    '%'
  );
}

const LABELS = {
  ru: {
    title: '📒 Trader Journal',
    openHeader: 'Открытые позиции',
    openEmpty: 'Нет открытых позиций',
    walletsUnknown: 'Не удалось определить кошельки',
    summaryHeader: 'Сводка',
    openCount: 'Открыто',
    closedCount: 'Закрыто за период',
    pnlOpen: 'uPnL открытых',
    pnlClosed: 'PnL закрытых за период',
    closedHeader: 'Закрытые за {days} дн.',
    closedEmpty: 'Нет закрытых сделок за период',
    truncated: '… ещё {n}',
    long: 'Long',
    short: 'Short',
  },
  en: {
    title: '📒 Trader Journal',
    openHeader: 'Open positions',
    openEmpty: 'No open positions',
    walletsUnknown: 'Could not determine wallets',
    summaryHeader: 'Summary',
    openCount: 'Open',
    closedCount: 'Closed in period',
    pnlOpen: 'Open uPnL',
    pnlClosed: 'Closed PnL in period',
    closedHeader: 'Closed last {days}d',
    closedEmpty: 'No closed trades in period',
    truncated: '… +{n} more',
    long: 'Long',
    short: 'Short',
  },
} as const;

export type DigestMessageExtras = {
  /** Own wallets could not be resolved (no LS / trades / last-known). */
  walletsUnknown?: boolean;
  incomplete?: boolean;
  failedSourceCount?: number;
  sourceCount?: number;
};

function closedInPeriod(trades: DigestTrade[], days: number, now: Date): DigestTrade[] {
  const cutoff = new Date(now);
  cutoff.setDate(cutoff.getDate() - days);
  const cutoffMs = cutoff.getTime();
  return trades.filter((t) => {
    if (!isClosed(t)) return false;
    const d = t.exitDate ?? t.entryDate;
    if (!d) return false;
    const ms = Date.parse(d);
    return Number.isFinite(ms) && ms >= cutoffMs;
  });
}

function sumPnl(trades: DigestTrade[]): number {
  return trades.reduce((acc, t) => acc + tradePnl(t).pnl, 0);
}

function formatLine(t: DigestTrade, locale: DigestLocale): string {
  const L = LABELS[locale];
  const side = t.side === 'short' ? L.short : L.long;
  const { pnl, pnlPct } = tradePnl(t);
  const asset = isOpen(t) && isHyperliquidVenue(t) ? cleanHlAsset(t.asset) : t.asset;
  const stale = t.staleCache ? (locale === 'ru' ? ' (нет свежих данных)' : ' (no fresh data)') : '';
  return `${asset || '?'} ${side} · ${formatMoney(pnl)} (${formatPct(pnlPct)})${stale}`;
}

export function buildJournalDigestTelegramMessage(
  options: DigestContentOptions,
  trades: DigestTrade[],
  now: Date = new Date(),
  extras?: DigestMessageExtras,
): string {
  const L = LABELS[options.messageLocale];
  const lines: string[] = [L.title, ''];

  const open = trades.filter(isOpen);
  const closedPeriod = options.includeClosedPeriod
    ? closedInPeriod(trades, options.closedPeriodDays, now)
    : [];
  const walletsUnknown = Boolean(extras?.walletsUnknown) && open.length === 0;

  if (options.includeSummary) {
    lines.push(L.summaryHeader);
    const incompleteSuffix =
      options.messageLocale === 'ru'
        ? ' (неполные)'
        : ' (incomplete)';
    lines.push(`${L.openCount}: ${open.length}${extras?.incomplete ? incompleteSuffix : ''}`);
    if (open.length > 0) {
      lines.push(`${L.pnlOpen}: ${formatMoney(sumPnl(open))}${extras?.incomplete ? incompleteSuffix : ''}`);
    }
    if (options.includeClosedPeriod) {
      lines.push(`${L.closedCount}: ${closedPeriod.length}`);
      if (closedPeriod.length > 0) {
        lines.push(`${L.pnlClosed}: ${formatMoney(sumPnl(closedPeriod))}`);
      }
    }
    lines.push('');
  }

  if (extras?.incomplete) {
    const failed = extras.failedSourceCount ?? 0;
    const total = extras.sourceCount ?? 0;
    lines.push(
      options.messageLocale === 'ru'
        ? `⚠️ Данные неполные: не ответили ${failed} из ${total} источников`
        : `⚠️ Data incomplete: ${failed} of ${total} sources did not respond`,
    );
    lines.push('');
  }

  if (options.includeOpenPositions) {
    lines.push(L.openHeader);
    if (open.length === 0) {
      lines.push(walletsUnknown ? L.walletsUnknown : L.openEmpty);
    } else {
      const max = 18;
      for (const t of open.slice(0, max)) {
        lines.push(`• ${formatLine(t, options.messageLocale)}`);
      }
      if (open.length > max) {
        lines.push(L.truncated.replace('{n}', String(open.length - max)));
      }
    }
    lines.push('');
  }

  if (options.includeClosedPeriod) {
    const header = L.closedHeader.replace('{days}', String(options.closedPeriodDays));
    lines.push(header);
    if (closedPeriod.length === 0) {
      lines.push(L.closedEmpty);
    } else {
      const max = 12;
      for (const t of closedPeriod.slice(0, max)) {
        lines.push(`• ${formatLine(t, options.messageLocale)}`);
      }
      if (closedPeriod.length > max) {
        lines.push(L.truncated.replace('{n}', String(closedPeriod.length - max)));
      }
    }
  }

  return lines.join('\n').trim();
}

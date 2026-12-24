/**
 * Pure helpers for Telegram trades JSON export (filename, payload, wallet labels).
 * No keys / tokens / full addresses in the output.
 */

const FULL_EVM_RE = /^0x[a-f0-9]{40}$/i;
const XYZ_PREFIX_RE = /^\s*xyz\s*[·•.\-–—]\s*/i;

export type TradesExportPosition = {
  asset: string;
  side: 'long' | 'short';
  size: number;
  entry: number;
  mark: number | null;
  upnl: number;
  leverage: number | null;
  venue: string;
  wallet: string;
  /** YYYY-MM-DD from journal open trade entryDate; null when unknown. */
  openedAt: string | null;
};

export type TradesExportFile = {
  exportedAt: string;
  positions: TradesExportPosition[];
  incomplete?: boolean;
  sources?: { source: string; status: string; rows: number }[];
};

export type TradesExportLiveRow = {
  asset: string;
  side: 'long' | 'short';
  size: number;
  entry: number;
  mark?: number | null;
  upnl: number;
  leverage?: number | null;
  venue: string;
  /** Internal only — never written to JSON. */
  walletAddress?: string;
  /** YYYY-MM-DD when known (journal / trades-open). */
  openedAt?: string | null;
};

/** Journal / assistant open-row hint for openedAt (same match as trades-open entryDate). */
export type TradesExportOpenedAtHint = {
  asset: string;
  side: 'long' | 'short';
  entryDate?: string;
};

export function resolveTradesExportOpenedAt(
  asset: string,
  side: 'long' | 'short',
  hints: TradesExportOpenedAtHint[],
): string | null {
  const want = asset.replace(/^xyz:/i, '').toUpperCase();
  for (const hint of hints) {
    if (hint.side !== side) continue;
    if (hint.asset.replace(/^xyz:/i, '').toUpperCase() !== want) continue;
    const day = (hint.entryDate ?? '').trim().slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
  }
  return null;
}

/** Strip venue noise like «xyz ·» and reject full addresses. */
export function sanitizeTradesExportWalletLabel(raw: string | undefined | null): string {
  if (!raw) return '';
  let label = raw.trim();
  label = label.replace(XYZ_PREFIX_RE, '').trim();
  // Drop trailing/leading «xyz ·» fragments inside composed names.
  label = label.replace(/\s*xyz\s*[·•]\s*/gi, ' ').trim();
  if (!label || FULL_EVM_RE.test(label)) return '';
  if (/0x[a-f0-9]{40}/i.test(label)) {
    label = label.replace(/0x[a-f0-9]{40}/gi, '').replace(/\s*[·•]\s*/g, ' ').trim();
  }
  return label.slice(0, 64);
}

export function resolveTradesExportWalletName(
  walletAddress: string | undefined,
  labels: Record<string, string>,
  fallbackLabel?: string,
): string {
  const addr = walletAddress?.trim().toLowerCase();
  if (addr && labels[addr]) {
    return sanitizeTradesExportWalletLabel(labels[addr]);
  }
  return sanitizeTradesExportWalletLabel(fallbackLabel);
}

/**
 * `trades_YYYY-MM-DD_HHMM.json` in the given IANA timezone.
 */
export function buildTradesExportFilename(
  now: Date = new Date(),
  timeZone: string = 'Europe/Minsk',
): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '00';
  const day = `${get('year')}-${get('month')}-${get('day')}`;
  const hm = `${get('hour')}${get('minute')}`;
  return `trades_${day}_${hm}.json`;
}

/** ISO-like timestamp with numeric offset for the timezone (Europe/Minsk → +03:00). */
export function formatTradesExportExportedAt(
  now: Date = new Date(),
  timeZone: string = 'Europe/Minsk',
): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'longOffset',
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '00';
  const tzName = parts.find((p) => p.type === 'timeZoneName')?.value ?? 'GMT';
  let offset = '+00:00';
  const m = tzName.match(/GMT([+-]\d{1,2})(?::?(\d{2}))?/i);
  if (m) {
    const sign = m[1]!.startsWith('-') ? '-' : '+';
    const hh = String(Math.abs(Number.parseInt(m[1]!, 10))).padStart(2, '0');
    const mm = (m[2] ?? '00').padStart(2, '0');
    offset = `${sign}${hh}:${mm}`;
  } else if (timeZone === 'Europe/Minsk') {
    offset = '+03:00';
  }
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}:${get('second')}${offset}`;
}

export function buildTradesExportFile(
  rows: TradesExportLiveRow[],
  labels: Record<string, string>,
  now: Date = new Date(),
  timeZone: string = 'Europe/Minsk',
  openedAtHints: TradesExportOpenedAtHint[] = [],
  metadata?: {
    incomplete: boolean;
    sources: { source: string; status: string; rows: number }[];
  },
): TradesExportFile {
  const positions: TradesExportPosition[] = rows.map((row) => {
    const asset = row.asset.replace(/^xyz:/i, '').toUpperCase();
    const side = row.side === 'short' ? 'short' : 'long';
    const openedAt =
      row.openedAt != null && /^\d{4}-\d{2}-\d{2}$/.test(row.openedAt)
        ? row.openedAt
        : resolveTradesExportOpenedAt(asset, side, openedAtHints);
    return {
      asset,
      side,
      size: row.size,
      entry: row.entry,
      mark: row.mark != null && Number.isFinite(row.mark) && row.mark > 0 ? row.mark : null,
      upnl: row.upnl,
      leverage:
        row.leverage != null && Number.isFinite(row.leverage) && row.leverage > 0
          ? row.leverage
          : null,
      venue: row.venue,
      wallet: resolveTradesExportWalletName(row.walletAddress, labels),
      openedAt,
    };
  });
  const file: TradesExportFile = {
    exportedAt: formatTradesExportExportedAt(now, timeZone),
    positions,
  };
  if (metadata) {
    file.incomplete = metadata.incomplete;
    file.sources = metadata.sources;
  }
  return file;
}

/** Assert payload has no full EVM addresses (for tests / guards). */
export function tradesExportContainsFullAddress(file: TradesExportFile): boolean {
  const blob = JSON.stringify(file);
  return /0x[a-f0-9]{40}/i.test(blob);
}

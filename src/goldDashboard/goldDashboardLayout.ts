/** Gold Dashboard block registry + mosaic layout helpers (12-col grid). */

export const GOLD_DASH_COLS = 12;
/** Bump when default geom / enabled set changes incompatibly — triggers geom migrate. */
/** Shared mosaic prefs (`goldDashboardLayout`) — not scoped per AppLayoutId. */
export const GOLD_DASH_LAYOUT_VERSION = 7;

export const GOLD_DASH_CHART_GRIDS = [1, 2, 4] as const;
export type GoldDashChartGrid = (typeof GOLD_DASH_CHART_GRIDS)[number];

export const GOLD_DASH_CHART_INTERVALS = ['15', '60', '240', 'D'] as const;
export type GoldDashChartInterval = (typeof GOLD_DASH_CHART_INTERVALS)[number];

export type GoldDashChartPane = {
  asset: string;
  interval: GoldDashChartInterval;
};

/** Mosaic row height targets so 2×2 chart panes fit without clipping. */
export const GOLD_DASH_CHART_GRID_MIN_H: Record<GoldDashChartGrid, number> = {
  1: 7,
  2: 9,
  4: 11,
};

export const GOLD_DASH_BLOCK_IDS = [
  'pnlByDays',
  'pnlByAssets',
  'tradesRing',
  'gauge',
  'recent',
  'watchlist',
  'accountBalance',
  'spotPortfolio',
  'openPositions',
  'fundingFees',
  'pnlCalendar',
  'pnlByVenue',
  'upcomingEvents',
  'orders',
  'chart',
  'movers',
  'fearGreed',
  'btcDominance',
  'marketFunding',
  'openInterest',
  'marketSessions',
] as const;

export type GoldDashBlockId = (typeof GOLD_DASH_BLOCK_IDS)[number];
export type GoldDashBlockSize = 'narrow' | 'wide';

export type GoldDashMosaicItem = {
  i: GoldDashBlockId;
  x: number;
  y: number;
  w: number;
  h: number;
  minW?: number;
  minH?: number;
};

export type GoldDashBlockConfig = {
  id: GoldDashBlockId;
  enabled: boolean;
  /** Legacy size hint kept for Configure UI; mosaic uses w/h. */
  size: GoldDashBlockSize;
  x: number;
  y: number;
  w: number;
  h: number;
};

export type GoldDashTradesMode = 'open' | 'closed' | 'all';

/** Dash period pills (maps to JournalPeriodPreset; 1D = 24h). */
export type GoldDashPeriodId = '24h' | '7d' | '30d' | '1y' | 'all';

export type GoldDashboardLayoutPrefs = {
  version?: number;
  blocks: GoldDashBlockConfig[];
  tradesMode?: GoldDashTradesMode;
  tradesLive?: boolean;
  /** Per-block period override; omit → use dashboard filter. */
  blockPeriods?: Partial<Record<GoldDashBlockId, GoldDashPeriodId>>;
  /** Calendar cursor YYYY-MM (local). */
  calendarMonth?: string;
  /** Chart block mosaic: 1 | 2 side-by-side | 4 as 2×2. */
  chartGrid?: GoldDashChartGrid;
  /** Up to 4 panes (asset + TF); extras kept when switching to a smaller grid. */
  chartPanes?: GoldDashChartPane[];
};

type DefaultGeom = { x: number; y: number; w: number; h: number; size: GoldDashBlockSize };

/**
 * Default mosaic (content-sized heights, aligned row bottoms):
 * 1 PnL days + assets
 * 2 Trades + Gauge + Balance
 * 3 Open positions
 * 4 Orders + Chart
 * 5 Watchlist + Movers + OI
 * 6 Calendar + Events + Sessions + Venue
 */
const DEFAULT_GEOM: Record<GoldDashBlockId, DefaultGeom> = {
  pnlByDays: { x: 0, y: 0, w: 8, h: 6, size: 'wide' },
  pnlByAssets: { x: 8, y: 0, w: 4, h: 6, size: 'narrow' },
  // Compact row: content-sized (no empty under trades / above gauge)
  tradesRing: { x: 0, y: 6, w: 4, h: 6, size: 'narrow' },
  gauge: { x: 4, y: 6, w: 4, h: 6, size: 'narrow' },
  accountBalance: { x: 8, y: 6, w: 4, h: 6, size: 'narrow' },
  openPositions: { x: 0, y: 12, w: 12, h: 4, size: 'wide' },
  // orders/chart same h (room for chart grid 2×2); next row on one baseline
  orders: { x: 0, y: 16, w: 5, h: 10, size: 'narrow' },
  chart: { x: 5, y: 16, w: 7, h: 10, size: 'wide' },
  // Tall enough for last watchlist/movers row without clipping
  watchlist: { x: 0, y: 26, w: 4, h: 7, size: 'narrow' },
  movers: { x: 4, y: 26, w: 5, h: 7, size: 'narrow' },
  openInterest: { x: 9, y: 26, w: 3, h: 7, size: 'narrow' },
  pnlCalendar: { x: 0, y: 33, w: 3, h: 8, size: 'narrow' },
  upcomingEvents: { x: 3, y: 33, w: 3, h: 8, size: 'narrow' },
  marketSessions: { x: 6, y: 33, w: 3, h: 8, size: 'narrow' },
  pnlByVenue: { x: 9, y: 33, w: 3, h: 8, size: 'narrow' },
  // Optional — same-row heights so FNG+BTC+Funding pack as 3+3+6 without holes
  recent: { x: 0, y: 41, w: 4, h: 8, size: 'narrow' },
  spotPortfolio: { x: 4, y: 41, w: 4, h: 8, size: 'narrow' },
  fundingFees: { x: 8, y: 41, w: 4, h: 8, size: 'narrow' },
  fearGreed: { x: 0, y: 49, w: 3, h: 5, size: 'narrow' },
  btcDominance: { x: 3, y: 49, w: 3, h: 5, size: 'narrow' },
  marketFunding: { x: 6, y: 49, w: 6, h: 5, size: 'narrow' },
};

/** Floor heights so content is not clipped; also used as RGL minH. */
export const GOLD_DASH_MIN_H: Record<GoldDashBlockId, number> = {
  pnlByDays: 5,
  pnlByAssets: 4,
  tradesRing: 6,
  gauge: 6,
  recent: 7,
  watchlist: 6,
  accountBalance: 5,
  spotPortfolio: 4,
  openPositions: 3,
  fundingFees: 5,
  pnlCalendar: 7,
  pnlByVenue: 5,
  upcomingEvents: 5,
  orders: 5,
  chart: 7,
  movers: 6,
  fearGreed: 4,
  btcDominance: 4,
  marketFunding: 4,
  openInterest: 5,
  marketSessions: 5,
};

const DEFAULT_ENABLED: Record<GoldDashBlockId, boolean> = {
  pnlByDays: true,
  pnlByAssets: true,
  tradesRing: true,
  gauge: true,
  recent: false,
  watchlist: true,
  accountBalance: true,
  spotPortfolio: false,
  openPositions: true,
  fundingFees: false,
  pnlCalendar: true,
  pnlByVenue: true,
  upcomingEvents: true,
  orders: true,
  chart: true,
  movers: true,
  fearGreed: false,
  btcDominance: false,
  marketFunding: false,
  openInterest: true,
  marketSessions: true,
};

const DEFAULT_ORDER: GoldDashBlockId[] = [...GOLD_DASH_BLOCK_IDS];

export function defaultChartPanes(seedAssets: string[] = []): GoldDashChartPane[] {
  const fallback = ['BTC', 'ETH', 'SOL', 'HYPE'];
  const assets = [...seedAssets.map((a) => a.trim().toUpperCase()).filter(Boolean), ...fallback];
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const a of assets) {
    if (seen.has(a)) continue;
    seen.add(a);
    unique.push(a);
    if (unique.length >= 4) break;
  }
  while (unique.length < 4) unique.push(fallback[unique.length]!);
  const intervals: GoldDashChartInterval[] = ['60', '60', '240', 'D'];
  return unique.map((asset, i) => ({ asset, interval: intervals[i]! }));
}

export function normalizeGoldDashChartGrid(raw: unknown): GoldDashChartGrid {
  const n = typeof raw === 'number' ? raw : Number(raw);
  return (GOLD_DASH_CHART_GRIDS as readonly number[]).includes(n) ? (n as GoldDashChartGrid) : 1;
}

export function normalizeGoldDashChartInterval(raw: unknown): GoldDashChartInterval {
  return typeof raw === 'string' && (GOLD_DASH_CHART_INTERVALS as readonly string[]).includes(raw)
    ? (raw as GoldDashChartInterval)
    : '60';
}

export function normalizeGoldDashChartPanes(
  raw: unknown,
  seedAssets: string[] = [],
): GoldDashChartPane[] {
  const fallback = defaultChartPanes(seedAssets);
  if (!Array.isArray(raw)) return fallback;
  const out: GoldDashChartPane[] = [];
  for (let i = 0; i < 4; i += 1) {
    const item = raw[i];
    const fb = fallback[i]!;
    if (!item || typeof item !== 'object') {
      out.push({ ...fb });
      continue;
    }
    const assetRaw = (item as { asset?: unknown }).asset;
    const asset =
      typeof assetRaw === 'string' && assetRaw.trim()
        ? assetRaw.trim().toUpperCase()
        : fb.asset;
    out.push({
      asset,
      interval: normalizeGoldDashChartInterval((item as { interval?: unknown }).interval),
    });
  }
  return out;
}

export function defaultGoldDashboardLayout(): GoldDashboardLayoutPrefs {
  return {
    version: GOLD_DASH_LAYOUT_VERSION,
    tradesMode: 'all',
    tradesLive: true,
    blockPeriods: {},
    chartGrid: 1,
    chartPanes: defaultChartPanes(),
    blocks: DEFAULT_ORDER.map((id) => {
      const g = DEFAULT_GEOM[id];
      return {
        id,
        enabled: DEFAULT_ENABLED[id],
        size: g.size,
        x: g.x,
        y: g.y,
        w: g.w,
        h: g.h,
      };
    }),
  };
}

/** Ensure chart mosaic height fits the selected grid; repacks to avoid collisions. */
export function applyChartGridToLayout(
  prefs: GoldDashboardLayoutPrefs,
  grid: GoldDashChartGrid,
): GoldDashboardLayoutPrefs {
  const floor = GOLD_DASH_CHART_GRID_MIN_H[grid];
  const blocks = prefs.blocks.map((b) => {
    if (b.id !== 'chart') return b;
    return { ...b, h: Math.max(b.h, floor, GOLD_DASH_MIN_H.chart) };
  });
  return packLayoutPrefs({
    ...prefs,
    version: GOLD_DASH_LAYOUT_VERSION,
    chartGrid: grid,
    blocks,
  });
}

const PERIOD_IDS: GoldDashPeriodId[] = ['24h', '7d', '30d', '1y', 'all'];
const TRADES_MODES: GoldDashTradesMode[] = ['open', 'closed', 'all'];

export function normalizeGoldDashPeriodId(raw: unknown): GoldDashPeriodId | null {
  return typeof raw === 'string' && (PERIOD_IDS as string[]).includes(raw)
    ? (raw as GoldDashPeriodId)
    : null;
}

export function normalizeTradesMode(raw: unknown): GoldDashTradesMode {
  return typeof raw === 'string' && (TRADES_MODES as string[]).includes(raw)
    ? (raw as GoldDashTradesMode)
    : 'all';
}

function clampInt(n: unknown, fallback: number, min: number, max: number): number {
  const v = typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : fallback;
  return Math.max(min, Math.min(max, v));
}

export function mosaicItemsCollide(a: GoldDashMosaicItem, b: GoldDashMosaicItem): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/** True if any pair of items overlaps. */
export function mosaicHasCollisions(items: GoldDashMosaicItem[]): boolean {
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      if (mosaicItemsCollide(items[i], items[j])) return true;
    }
  }
  return false;
}

/** Soft migrate: floor heights and pack (keeps w/x when possible). */
export function migrateLayoutPack(
  blocks: GoldDashBlockConfig[],
): GoldDashboardLayoutPrefs {
  const next = blocks.map((b) => {
    const g = DEFAULT_GEOM[b.id];
    return {
      ...b,
      // Adopt current default heights on version bump (then 2D-pack).
      h: Math.max(GOLD_DASH_MIN_H[b.id], g.h),
      w: Math.min(Math.max(b.w >= 2 ? b.w : g.w, 2), GOLD_DASH_COLS),
    };
  });
  return { version: GOLD_DASH_LAYOUT_VERSION, ...packLayoutPrefs({ blocks: next }) };
}

/** Hard reset geometry from DEFAULT_GEOM, keep enabled flags, pack, stamp version. */
export function migrateLayoutGeometry(
  blocks: GoldDashBlockConfig[],
): GoldDashboardLayoutPrefs {
  const next = blocks.map((b) => {
    const g = DEFAULT_GEOM[b.id];
    const w = b.w >= 2 && b.w <= GOLD_DASH_COLS ? b.w : g.w;
    const size: GoldDashBlockSize = w >= 6 ? 'wide' : 'narrow';
    return {
      ...b,
      x: g.x,
      y: g.y,
      w,
      h: Math.max(g.h, GOLD_DASH_MIN_H[b.id], b.h || 0),
      size,
    };
  });
  return { version: GOLD_DASH_LAYOUT_VERSION, ...packLayoutPrefs({ blocks: next }) };
}

function readUiPrefs(raw: object): Pick<
  GoldDashboardLayoutPrefs,
  'tradesMode' | 'tradesLive' | 'blockPeriods' | 'calendarMonth' | 'chartGrid' | 'chartPanes'
> {
  const tradesMode = normalizeTradesMode((raw as { tradesMode?: unknown }).tradesMode);
  const tradesLive =
    typeof (raw as { tradesLive?: unknown }).tradesLive === 'boolean'
      ? (raw as { tradesLive: boolean }).tradesLive
      : true;
  const blockPeriods: Partial<Record<GoldDashBlockId, GoldDashPeriodId>> = {};
  const rawPeriods = (raw as { blockPeriods?: unknown }).blockPeriods;
  if (rawPeriods && typeof rawPeriods === 'object') {
    for (const [k, v] of Object.entries(rawPeriods as Record<string, unknown>)) {
      if (!(GOLD_DASH_BLOCK_IDS as readonly string[]).includes(k)) continue;
      const p = normalizeGoldDashPeriodId(v);
      if (p) blockPeriods[k as GoldDashBlockId] = p;
    }
  }
  const calendarMonthRaw = (raw as { calendarMonth?: unknown }).calendarMonth;
  const calendarMonth =
    typeof calendarMonthRaw === 'string' && /^\d{4}-\d{2}$/.test(calendarMonthRaw)
      ? calendarMonthRaw
      : undefined;
  const chartGrid = normalizeGoldDashChartGrid((raw as { chartGrid?: unknown }).chartGrid);
  const chartPanes = normalizeGoldDashChartPanes((raw as { chartPanes?: unknown }).chartPanes);
  return { tradesMode, tradesLive, blockPeriods, calendarMonth, chartGrid, chartPanes };
}

export function normalizeGoldDashboardLayout(raw: unknown): GoldDashboardLayoutPrefs {
  const fallback = defaultGoldDashboardLayout();
  if (!raw || typeof raw !== 'object') return fallback;
  const ui = readUiPrefs(raw);
  const blocksRaw = (raw as { blocks?: unknown }).blocks;
  if (!Array.isArray(blocksRaw)) return { ...fallback, ...ui };

  const seen = new Set<string>();
  const out: GoldDashBlockConfig[] = [];
  for (const item of blocksRaw) {
    if (!item || typeof item !== 'object') continue;
    const id = (item as { id?: unknown }).id;
    if (typeof id !== 'string' || !(GOLD_DASH_BLOCK_IDS as readonly string[]).includes(id)) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    const bid = id as GoldDashBlockId;
    const geom = DEFAULT_GEOM[bid];
    const enabled =
      typeof (item as { enabled?: unknown }).enabled === 'boolean'
        ? (item as { enabled: boolean }).enabled
        : DEFAULT_ENABLED[bid];
    const sizeRaw = (item as { size?: unknown }).size;
    let w = clampInt((item as { w?: unknown }).w, geom.w, 2, GOLD_DASH_COLS);
    const floorH = GOLD_DASH_MIN_H[bid];
    let h = clampInt((item as { h?: unknown }).h, geom.h, floorH, 24);
    if (h < floorH) h = floorH;
    if ((item as { w?: unknown }).w == null && (sizeRaw === 'wide' || sizeRaw === 'narrow')) {
      w = sizeRaw === 'wide' ? Math.max(geom.w, 8) : Math.min(geom.w, 4);
    }
    const size: GoldDashBlockSize =
      sizeRaw === 'wide' || sizeRaw === 'narrow' ? sizeRaw : w >= 6 ? 'wide' : 'narrow';
    out.push({
      id: bid,
      enabled,
      size,
      x: clampInt((item as { x?: unknown }).x, geom.x, 0, GOLD_DASH_COLS - 1),
      y: clampInt((item as { y?: unknown }).y, geom.y, 0, 200),
      w,
      h,
    });
  }
  for (const id of GOLD_DASH_BLOCK_IDS) {
    if (seen.has(id)) continue;
    const g = DEFAULT_GEOM[id];
    out.push({
      id,
      enabled: DEFAULT_ENABLED[id],
      size: g.size,
      x: g.x,
      y: g.y,
      w: g.w,
      h: g.h,
    });
  }

  // Any schema version (incl. bumps): keep saved x/y/w/h when collision-free.
  // Schema/app version alone must not rearrange a valid mosaic — pack only on
  // real overlaps; hard-reset geom only if pack still collides (corrupt).
  const stamped: GoldDashboardLayoutPrefs = {
    version: GOLD_DASH_LAYOUT_VERSION,
    blocks: out,
    ...ui,
  };
  const mosaicItems = blocksToMosaicItems(out);
  if (!mosaicHasCollisions(mosaicItems)) return stamped;

  const packed = packLayoutPrefs(stamped);
  if (mosaicHasCollisions(blocksToMosaicItems(packed.blocks))) {
    return { ...migrateLayoutGeometry(out), ...ui };
  }
  return packed;
}

/** Pack enabled items top-left (2D) so disabled blocks leave no holes. */
export function packMosaicItems(items: GoldDashMosaicItem[]): GoldDashMosaicItem[] {
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const placed: GoldDashMosaicItem[] = [];
  for (const item of sorted) {
    const minH = item.minH ?? GOLD_DASH_MIN_H[item.i] ?? 2;
    const h = Math.max(item.h, minH);
    const w = Math.min(Math.max(item.w, 2), GOLD_DASH_COLS);
    let found: GoldDashMosaicItem | null = null;
    for (let y = 0; y <= 400 && !found; y += 1) {
      for (let x = 0; x <= GOLD_DASH_COLS - w; x += 1) {
        const candidate: GoldDashMosaicItem = { ...item, x, y, w, h, minH };
        if (!placed.some((p) => mosaicItemsCollide(candidate, p))) {
          found = candidate;
          break;
        }
      }
    }
    placed.push(
      found ?? {
        ...item,
        w,
        h,
        minH,
        x: 0,
        y: placed.reduce((m, p) => Math.max(m, p.y + p.h), 0),
      },
    );
  }
  return placed;
}

/** Map enabled blocks → mosaic items (clamped h), without re-packing. */
export function blocksToMosaicItems(blocks: GoldDashBlockConfig[]): GoldDashMosaicItem[] {
  return blocks
    .filter((b) => b.enabled)
    .map((b) => {
      const minH = GOLD_DASH_MIN_H[b.id];
      return {
        i: b.id,
        x: b.x,
        y: b.y,
        w: b.w,
        h: Math.max(b.h, minH),
        minW: 2,
        minH,
      };
    });
}

/**
 * Mosaic for the live grid. Keep saved x/y/w/h when collision-free so user
 * drag/resize is not reset on every render; pack only when items overlap.
 */
export function layoutToMosaic(blocks: GoldDashBlockConfig[]): GoldDashMosaicItem[] {
  const raw = blocksToMosaicItems(blocks);
  if (!mosaicHasCollisions(raw)) return raw;
  return packMosaicItems(raw);
}

export function applyMosaicToLayout(
  prefs: GoldDashboardLayoutPrefs,
  mosaic: Array<{ i: string; x: number; y: number; w: number; h: number }>,
): GoldDashboardLayoutPrefs {
  const byId = new Map(mosaic.map((m) => [m.i, m]));
  return {
    ...prefs,
    version: GOLD_DASH_LAYOUT_VERSION,
    blocks: prefs.blocks.map((b) => {
      const m = byId.get(b.id);
      if (!m) return b;
      const w = clampInt(m.w, b.w, 2, GOLD_DASH_COLS);
      const floorH = GOLD_DASH_MIN_H[b.id];
      return {
        ...b,
        x: clampInt(m.x, b.x, 0, GOLD_DASH_COLS - 1),
        y: clampInt(m.y, b.y, 0, 200),
        w,
        h: clampInt(m.h, b.h, floorH, 24),
        size: w >= 6 ? 'wide' : 'narrow',
      };
    }),
  };
}

/** Compare mosaic geometry (x/y/w/h/enabled) — ignore UI-only prefs. */
export function blocksGeomEqual(
  a: GoldDashBlockConfig[],
  b: GoldDashBlockConfig[],
): boolean {
  if (a.length !== b.length) return false;
  const byId = new Map(b.map((block) => [block.id, block]));
  for (const left of a) {
    const right = byId.get(left.id);
    if (!right) return false;
    if (
      left.enabled !== right.enabled ||
      left.x !== right.x ||
      left.y !== right.y ||
      left.w !== right.w ||
      left.h !== right.h
    ) {
      return false;
    }
  }
  return true;
}

/** Rewrite x/y of enabled blocks into a packed mosaic (no holes). Always packs. */
export function packLayoutPrefs(prefs: GoldDashboardLayoutPrefs): GoldDashboardLayoutPrefs {
  return applyMosaicToLayout(prefs, packMosaicItems(blocksToMosaicItems(prefs.blocks)));
}

export function setBlockEnabled(
  prefs: GoldDashboardLayoutPrefs,
  id: GoldDashBlockId,
  enabled: boolean,
): GoldDashboardLayoutPrefs {
  return {
    ...prefs,
    version: GOLD_DASH_LAYOUT_VERSION,
    blocks: prefs.blocks.map((b) => (b.id === id ? { ...b, enabled } : b)),
  };
}

export function reorderBlocks(
  prefs: GoldDashboardLayoutPrefs,
  orderedIds: GoldDashBlockId[],
): GoldDashboardLayoutPrefs {
  const map = new Map(prefs.blocks.map((b) => [b.id, b]));
  const next: GoldDashBlockConfig[] = [];
  for (const id of orderedIds) {
    const b = map.get(id);
    if (b) next.push(b);
  }
  for (const b of prefs.blocks) {
    if (!orderedIds.includes(b.id)) next.push(b);
  }
  return { version: GOLD_DASH_LAYOUT_VERSION, blocks: next };
}

export function normalizeGoldDashboardWatchlist(raw: unknown): string[] | null {
  if (raw == null) return null;
  if (!Array.isArray(raw)) return null;
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const asset = item.trim().toUpperCase();
    if (!asset || seen.has(asset)) continue;
    seen.add(asset);
    out.push(asset);
  }
  return out;
}

/** Open first, then closed assets by frequency. */
export function defaultWatchlistFromTrades(
  trades: Array<{ asset: string; open: boolean }>,
): string[] {
  const openAssets: string[] = [];
  const openSeen = new Set<string>();
  const closedFreq = new Map<string, number>();
  for (const t of trades) {
    const asset = t.asset.trim().toUpperCase();
    if (!asset) continue;
    if (t.open) {
      if (!openSeen.has(asset)) {
        openSeen.add(asset);
        openAssets.push(asset);
      }
    } else {
      closedFreq.set(asset, (closedFreq.get(asset) ?? 0) + 1);
    }
  }
  const closedSorted = [...closedFreq.entries()]
    .filter(([a]) => !openSeen.has(a))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([a]) => a);
  return [...openAssets, ...closedSorted];
}

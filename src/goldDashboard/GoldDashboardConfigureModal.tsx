import { useMemo, useState } from 'react';
import { GripVertical, X } from 'lucide-react';
import {
  defaultGoldDashboardLayout,
  packLayoutPrefs,
  type GoldDashBlockConfig,
  type GoldDashBlockId,
  type GoldDashBlockSize,
  type GoldDashboardLayoutPrefs,
} from '@/goldDashboard/goldDashboardLayout';
import { usePreferences } from '@/PreferencesContext';
import type { MessageKey } from '@/i18n';

export const BLOCK_LABEL: Record<GoldDashBlockId, MessageKey> = {
  pnlByDays: 'layouts.dashPnlByDays',
  pnlByAssets: 'layouts.dashPnlByAssets',
  tradesRing: 'layouts.dashTradesRing',
  gauge: 'layouts.dashGauge',
  recent: 'layouts.dashRecent',
  watchlist: 'layouts.dashWatchlist',
  accountBalance: 'layouts.dashAccountBalance',
  spotPortfolio: 'layouts.dashSpotPortfolio',
  openPositions: 'layouts.dashOpenPositions',
  fundingFees: 'layouts.dashFundingFees',
  pnlCalendar: 'layouts.dashPnlCalendar',
  pnlByVenue: 'layouts.dashPnlByVenue',
  upcomingEvents: 'layouts.dashUpcomingEvents',
  orders: 'layouts.dashOrders',
  chart: 'layouts.dashChart',
  movers: 'layouts.dashMovers',
  fearGreed: 'layouts.dashFearGreed',
  btcDominance: 'layouts.dashBtcDominance',
  marketFunding: 'layouts.dashMarketFunding',
  openInterest: 'layouts.dashOpenInterest',
  marketSessions: 'layouts.dashMarketSessions',
};

type LayoutUpdater =
  | GoldDashboardLayoutPrefs
  | ((prev: GoldDashboardLayoutPrefs) => GoldDashboardLayoutPrefs);

type Props = {
  value: GoldDashboardLayoutPrefs;
  onChange: (next: LayoutUpdater) => void;
  onClose: () => void;
};

export default function GoldDashboardConfigureModal({ value, onChange, onClose }: Props) {
  const { t } = usePreferences();
  const [blocks, setBlocks] = useState<GoldDashBlockConfig[]>(() => value.blocks.map((b) => ({ ...b })));
  const [dragId, setDragId] = useState<string | null>(null);

  const enabledCount = useMemo(() => blocks.filter((b) => b.enabled).length, [blocks]);

  function commit(next: GoldDashBlockConfig[]) {
    const packed = packLayoutPrefs({ blocks: next });
    setBlocks(packed.blocks);
    onChange(packed);
  }

  function toggle(id: GoldDashBlockId) {
    commit(blocks.map((b) => (b.id === id ? { ...b, enabled: !b.enabled } : b)));
  }

  function setSize(id: GoldDashBlockId, size: GoldDashBlockSize) {
    commit(
      blocks.map((b) =>
        b.id === id
          ? {
              ...b,
              size,
              w: size === 'wide' ? Math.max(b.w, 8) : Math.min(b.w, 4),
            }
          : b,
      ),
    );
  }

  function onDrop(targetId: string) {
    if (!dragId || dragId === targetId) return;
    const next = [...blocks];
    const from = next.findIndex((b) => b.id === dragId);
    const to = next.findIndex((b) => b.id === targetId);
    if (from < 0 || to < 0) return;
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item!);
    commit(next);
    setDragId(null);
  }

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4"
      data-testid="gold-dash-configure-modal"
    >
      <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-[22px] border border-white/10 bg-ink-900 shadow-xl">
        <header className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div>
            <h2 className="text-base font-semibold text-ink-100">{t('layouts.dashConfigure')}</h2>
            <p className="text-[11px] text-ink-500">
              {t('layouts.dashConfigureHint')} · {enabledCount}
            </p>
          </div>
          <button type="button" className="fluent-focus rounded-full p-1.5 text-ink-400" onClick={onClose}>
            <X size={16} />
          </button>
        </header>
        <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto p-3">
          {blocks.map((block) => (
            <li
              key={block.id}
              draggable
              onDragStart={() => setDragId(block.id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => onDrop(block.id)}
              className="flex items-center gap-2 rounded-xl border border-white/10 bg-ink-850 px-2 py-2"
            >
              <GripVertical size={14} className="shrink-0 text-ink-600" />
              <label className="flex min-w-0 flex-1 items-center gap-2 text-sm text-ink-100">
                <input
                  type="checkbox"
                  checked={block.enabled}
                  onChange={() => toggle(block.id)}
                  className="accent-[var(--color-accent)]"
                />
                <span className="truncate">{t(BLOCK_LABEL[block.id])}</span>
              </label>
              <select
                value={block.size}
                onChange={(e) => setSize(block.id, e.target.value as GoldDashBlockSize)}
                className="rounded-md border border-ink-700 bg-ink-900 px-1.5 py-1 text-[11px] text-ink-200"
              >
                <option value="narrow">{t('layouts.dashSizeNarrow')}</option>
                <option value="wide">{t('layouts.dashSizeWide')}</option>
              </select>
            </li>
          ))}
        </ul>
        <footer className="flex items-center justify-between gap-2 border-t border-white/10 px-4 py-3">
          <button
            type="button"
            className="fluent-focus rounded-lg border border-ink-700 px-3 py-1.5 text-xs text-ink-300"
            onClick={() => commit(defaultGoldDashboardLayout().blocks)}
          >
            {t('layouts.dashResetLayout')}
          </button>
          <button
            type="button"
            className="fluent-focus rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-ink-950"
            onClick={onClose}
          >
            {t('common.close')}
          </button>
        </footer>
      </div>
    </div>
  );
}

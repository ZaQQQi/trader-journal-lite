import { useCallback, useEffect, useMemo, useState } from 'react';
import { Columns2, LayoutGrid, Lock, Square } from 'lucide-react';
import GoldDashCandlePane, {
  type DashChartMarker,
} from '@/goldDashboard/GoldDashCandlePane';
import GoldDashboardAssetPicker, {
  fetchHlUniverseAssets,
} from '@/goldDashboard/GoldDashboardAssetPicker';
import {
  applyChartGridToLayout,
  type GoldDashChartGrid,
  type GoldDashChartInterval,
  type GoldDashChartPane,
  type GoldDashboardLayoutPrefs,
  normalizeGoldDashChartPanes,
} from '@/goldDashboard/goldDashboardLayout';
import { usePreferences } from '@/PreferencesContext';
import { isTradeClosed, type Trade } from '@/types';

const INTERVALS: Array<{ id: GoldDashChartInterval; label: string }> = [
  { id: '15', label: '15m' },
  { id: '60', label: '1H' },
  { id: '240', label: '4H' },
  { id: 'D', label: '1D' },
];

const GRID_OPTIONS: Array<{ id: GoldDashChartGrid; label: string; Icon: typeof Square }> = [
  { id: 1, label: '1', Icon: Square },
  { id: 2, label: '2', Icon: Columns2 },
  { id: 4, label: '4', Icon: LayoutGrid },
];

type LayoutUpdater =
  | GoldDashboardLayoutPrefs
  | ((prev: GoldDashboardLayoutPrefs) => GoldDashboardLayoutPrefs);

type Props = {
  trades: Trade[];
  defaultAsset?: string;
  layout: GoldDashboardLayoutPrefs;
  onLayoutChange: (next: LayoutUpdater) => void;
  /** When true, grid switcher is rendered by the card header instead. */
  hideGridSwitcher?: boolean;
};

function markersForAsset(trades: Trade[], asset: string): DashChartMarker[] {
  return trades
    .filter((tr) => tr.asset.trim().toUpperCase() === asset.toUpperCase())
    .flatMap((tr) => {
      const rows: DashChartMarker[] = [];
      if (tr.entryAt || tr.entryDate) {
        rows.push({
          kind: 'entry',
          at: tr.entryAt || tr.entryDate,
          price: tr.entryPrice,
          side: tr.side,
        });
      }
      if (isTradeClosed(tr) && (tr.exitAt || tr.exitDate) && tr.exitPrice != null) {
        rows.push({
          kind: 'exit',
          at: tr.exitAt || tr.exitDate!,
          price: tr.exitPrice,
          side: tr.side,
        });
      }
      return rows;
    })
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, 12);
}

function gridClass(grid: GoldDashChartGrid): string {
  if (grid === 1) return 'grid grid-cols-1 grid-rows-1 gap-2';
  if (grid === 2) return 'grid grid-cols-2 grid-rows-1 gap-2';
  return 'grid grid-cols-2 grid-rows-2 gap-2';
}

export function GoldDashChartGridSwitcher({
  value,
  onChange,
}: {
  value: GoldDashChartGrid;
  onChange: (grid: GoldDashChartGrid) => void;
}) {
  const { t } = usePreferences();
  return (
    <div
      className="inline-flex items-center gap-0.5 rounded-full border border-ink-700/80 p-0.5"
      role="group"
      aria-label={t('layouts.dashChartGrid')}
    >
      {GRID_OPTIONS.map(({ id, label, Icon }) => {
        const proLocked = id === 4;
        return (
          <button
            key={id}
            type="button"
            title={proLocked ? t('lite.pro.chartGrid') : `${label}`}
            aria-pressed={value === id}
            disabled={proLocked}
            onClick={() => {
              if (proLocked) {
                window.alert(t('lite.pro.chartGrid'));
                return;
              }
              onChange(id);
            }}
            className={`fluent-focus inline-flex h-6 w-6 items-center justify-center rounded-full ${
              value === id ? 'bg-accent/20 text-accent' : 'text-ink-400 hover:text-accent'
            } ${proLocked ? 'cursor-not-allowed opacity-60' : ''}`}
          >
            {proLocked ? <Lock size={11} aria-hidden /> : <Icon size={13} strokeWidth={2} />}
          </button>
        );
      })}
    </div>
  );
}

export default function GoldDashboardChartBlock({
  trades,
  defaultAsset,
  layout,
  onLayoutChange,
  hideGridSwitcher = false,
}: Props) {
  const { preferences, t } = usePreferences();
  const preferred = useMemo(() => {
    const set = new Set<string>();
    for (const tr of trades) {
      const a = tr.asset?.trim().toUpperCase();
      if (a) set.add(a);
    }
    return [...set];
  }, [trades]);

  const seed = useMemo(() => {
    const list = [...preferred];
    if (defaultAsset) list.unshift(defaultAsset);
    return list;
  }, [preferred, defaultAsset]);

  const grid: GoldDashChartGrid = layout.chartGrid === 2 || layout.chartGrid === 4 ? layout.chartGrid : 1;
  const panes = useMemo(
    () => normalizeGoldDashChartPanes(layout.chartPanes, seed),
    [layout.chartPanes, seed],
  );
  const compact = grid > 1;

  const [universe, setUniverse] = useState<string[]>([]);
  const [universeLoading, setUniverseLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void fetchHlUniverseAssets()
      .then((list) => {
        if (!cancelled) setUniverse(list);
      })
      .finally(() => {
        if (!cancelled) setUniverseLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const patchPanes = useCallback(
    (nextPanes: GoldDashChartPane[]) => {
      onLayoutChange((prev) => ({
        ...prev,
        chartPanes: nextPanes,
      }));
    },
    [onLayoutChange],
  );

  const setPaneAsset = useCallback(
    (index: number, asset: string) => {
      const next = panes.map((p, i) => (i === index ? { ...p, asset } : p));
      patchPanes(next);
    },
    [panes, patchPanes],
  );

  const setPaneInterval = useCallback(
    (index: number, interval: GoldDashChartInterval) => {
      const next = panes.map((p, i) => (i === index ? { ...p, interval } : p));
      patchPanes(next);
    },
    [panes, patchPanes],
  );

  const setGrid = useCallback(
    (next: GoldDashChartGrid) => {
      onLayoutChange((prev) =>
        applyChartGridToLayout({ ...prev, chartPanes: panes }, next),
      );
    },
    [onLayoutChange, panes],
  );

  const visibleCount = grid;
  const listMarkers = !compact ? markersForAsset(trades, panes[0]?.asset ?? 'BTC') : [];

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      {!hideGridSwitcher ? (
        <div className="flex shrink-0 items-center justify-between gap-2">
          <GoldDashChartGridSwitcher value={grid} onChange={setGrid} />
        </div>
      ) : null}

      <div className={`min-h-0 flex-1 ${gridClass(grid)}`}>
        {panes.map((pane, index) => {
          const active = index < visibleCount;
          if (!active) return null;
          const paneMarkers = markersForAsset(trades, pane.asset);
          return (
            <div
              key={`pane-${index}`}
              className="flex min-h-0 min-w-0 flex-col gap-1"
              data-testid={`gold-dash-chart-pane-${index}`}
            >
              <div
                className={`flex shrink-0 items-center gap-1 ${compact ? 'flex-nowrap' : 'flex-wrap'}`}
              >
                <div className={compact ? 'min-w-0 flex-1' : 'min-w-[7.5rem]'}>
                  <GoldDashboardAssetPicker
                    value={pane.asset}
                    onChange={(a) => setPaneAsset(index, a)}
                    preferred={preferred}
                    universe={universe}
                    loading={universeLoading}
                  />
                </div>
                <div className="flex shrink-0 items-center gap-0.5">
                  {INTERVALS.map((iv) => (
                    <button
                      key={iv.id}
                      type="button"
                      onClick={() => setPaneInterval(index, iv.id)}
                      className={`rounded-full border px-1.5 py-0.5 text-[10px] ${
                        pane.interval === iv.id
                          ? 'border-accent text-accent'
                          : 'border-ink-700 text-ink-400 hover:border-accent'
                      }`}
                    >
                      {iv.label}
                    </button>
                  ))}
                </div>
              </div>
              <GoldDashCandlePane
                asset={pane.asset}
                interval={pane.interval}
                markers={paneMarkers}
                active={active}
                key={`${preferences.theme}-${pane.asset}-${pane.interval}-${index}`}
              />
            </div>
          );
        })}
      </div>

      {!compact ? (
        listMarkers.length > 0 ? (
          <ul className="max-h-[5.5rem] shrink-0 space-y-1.5 overflow-y-auto pr-1 text-[10px]">
            {listMarkers.map((m, idx) => (
              <li
                key={`${m.kind}-${m.at}-${idx}`}
                className="gold-dash-flat-tile flex items-center justify-between gap-3 px-2 py-1 text-ink-300"
              >
                <span className={m.kind === 'entry' ? 'text-accent' : 'text-ink-400'}>
                  {m.kind === 'entry' ? 'Entry' : 'Exit'} · {m.side}
                </span>
                <span className="tabular-nums">
                  {m.price} ·{' '}
                  {new Date(m.at).toLocaleString(preferences.locale === 'ru' ? 'ru-RU' : 'en-US', {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="shrink-0 text-[10px] text-ink-500">{t('layouts.dashEmpty')}</p>
        )
      ) : null}
    </div>
  );
}

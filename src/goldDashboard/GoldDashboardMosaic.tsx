import { useMemo, useCallback, type ReactNode } from 'react';
import GridLayout, {
  useContainerWidth,
  verticalCompactor,
  type Compactor,
  type Layout,
  type LayoutItem,
} from 'react-grid-layout';
import {
  GOLD_DASH_COLS,
  applyMosaicToLayout,
  blocksGeomEqual,
  layoutToMosaic,
  type GoldDashBlockId,
  type GoldDashboardLayoutPrefs,
} from '@/goldDashboard/goldDashboardLayout';
import 'react-grid-layout/css/styles.css';

/** Push neighbors on drag/resize (default vertical pack); never block the dragged item. */
const goldDashCompactor: Compactor = {
  ...verticalCompactor,
  allowOverlap: false,
  preventCollision: false,
};

export type GoldDashLayoutUpdater =
  | GoldDashboardLayoutPrefs
  | ((prev: GoldDashboardLayoutPrefs) => GoldDashboardLayoutPrefs);

type Props = {
  layout: GoldDashboardLayoutPrefs;
  editing: boolean;
  onLayoutChange: (next: GoldDashLayoutUpdater) => void;
  renderBlock: (id: GoldDashBlockId) => ReactNode;
};

function mosaicFromLayout(next: Layout): Array<{ i: string; x: number; y: number; w: number; h: number }> {
  return next.map((m) => ({ i: m.i, x: m.x, y: m.y, w: m.w, h: m.h }));
}

export default function GoldDashboardMosaic({
  layout,
  editing,
  onLayoutChange,
  renderBlock,
}: Props) {
  const { width, containerRef, mounted } = useContainerWidth({ initialWidth: 1200 });
  const mosaic = useMemo(() => layoutToMosaic(layout.blocks), [layout.blocks]);
  const enabled = useMemo(() => layout.blocks.filter((b) => b.enabled), [layout.blocks]);

  /** Persist only after user drag/resize — never from onLayoutChange (fires on mount/compact). */
  const commitUserMosaic = useCallback(
    (next: Layout) => {
      if (!editing) return;
      const positions = mosaicFromLayout(next);
      onLayoutChange((prev) => {
        const applied = applyMosaicToLayout(prev, positions);
        if (blocksGeomEqual(applied.blocks, prev.blocks)) return prev;
        return applied;
      });
    },
    [editing, onLayoutChange],
  );

  const onDragStop = useCallback(
    (next: Layout, _oldItem: LayoutItem | null, _newItem: LayoutItem | null) => {
      commitUserMosaic(next);
    },
    [commitUserMosaic],
  );

  const onResizeStop = useCallback(
    (next: Layout, _oldItem: LayoutItem | null, _newItem: LayoutItem | null) => {
      commitUserMosaic(next);
    },
    [commitUserMosaic],
  );

  return (
    <div
      ref={containerRef}
      className={`gold-dashboard-mosaic w-full min-w-0 ${editing ? 'gold-dashboard-mosaic--editing' : ''}`}
      data-testid="gold-dashboard-mosaic"
    >
      {mounted && width > 0 ? (
        <GridLayout
          width={width}
          layout={mosaic}
          gridConfig={{
            cols: GOLD_DASH_COLS,
            rowHeight: 36,
            margin: [12, 12] as const,
            containerPadding: [0, 0] as const,
            maxRows: Infinity,
          }}
          dragConfig={{
            enabled: editing,
            handle: '.gold-dash-drag-handle',
          }}
          resizeConfig={{
            enabled: editing,
            handles: ['se'],
          }}
          compactor={goldDashCompactor}
          onDragStop={onDragStop}
          onResizeStop={onResizeStop}
        >
          {enabled.map((block) => (
            <div
              key={block.id}
              className={`gold-dash-grid-item ${editing ? 'overflow-visible' : 'overflow-hidden'}`}
            >
              <div className="h-full min-h-0 overflow-hidden">{renderBlock(block.id)}</div>
            </div>
          ))}
        </GridLayout>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {enabled.map((block) => (
            <div key={block.id}>{renderBlock(block.id)}</div>
          ))}
        </div>
      )}
    </div>
  );
}

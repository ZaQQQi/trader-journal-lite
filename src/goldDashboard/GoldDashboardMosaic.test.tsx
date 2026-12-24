/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import {
  applyMosaicToLayout,
  defaultGoldDashboardLayout,
  layoutToMosaic,
} from '@/goldDashboard/goldDashboardLayout';

const gridPropsLog: Array<Record<string, unknown>> = [];

vi.mock('react-grid-layout', async () => {
  const React = await import('react');
  function MockGrid(props: Record<string, unknown>) {
    gridPropsLog.push(props);
    return React.createElement('div', { 'data-testid': 'mock-grid' }, props.children as never);
  }
  return {
    __esModule: true,
    default: MockGrid,
    useContainerWidth: () => ({
      width: 1200,
      containerRef: { current: null },
      mounted: true,
    }),
    verticalCompactor: { type: 'vertical', allowOverlap: false, preventCollision: false },
  };
});

import GoldDashboardMosaic from '@/goldDashboard/GoldDashboardMosaic';

describe('GoldDashboardMosaic persist', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    flushSync(() => {
      root?.unmount();
    });
    root = null;
    host?.remove();
    host = null;
    gridPropsLog.length = 0;
  });

  it('does not call onLayoutChange on mount (even while editing)', () => {
    const onLayoutChange = vi.fn();
    const layout = defaultGoldDashboardLayout();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    flushSync(() => {
      root!.render(
        <GoldDashboardMosaic
          layout={layout}
          editing
          onLayoutChange={onLayoutChange}
          renderBlock={() => <div>block</div>}
        />,
      );
    });
    expect(gridPropsLog.length).toBeGreaterThan(0);
    // Mount must not wire onLayoutChange — only drag/resize stop.
    expect(gridPropsLog.at(-1)?.onLayoutChange).toBeUndefined();
    expect(onLayoutChange).not.toHaveBeenCalled();
  });

  it('saves layout after onDragStop when editing', () => {
    const onLayoutChange = vi.fn();
    const layout = defaultGoldDashboardLayout();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    flushSync(() => {
      root!.render(
        <GoldDashboardMosaic
          layout={layout}
          editing
          onLayoutChange={onLayoutChange}
          renderBlock={() => <div>block</div>}
        />,
      );
    });

    const mosaic = layoutToMosaic(layout.blocks).map((m) =>
      m.i === 'pnlByDays' ? { ...m, x: 1, y: 2, w: 10, h: 7 } : m,
    );
    const onDragStop = gridPropsLog.at(-1)?.onDragStop as
      | ((layout: typeof mosaic, a: null, b: null) => void)
      | undefined;
    expect(onDragStop).toBeTypeOf('function');
    flushSync(() => {
      onDragStop!(mosaic, null, null);
    });

    expect(onLayoutChange).toHaveBeenCalledTimes(1);
    const arg = onLayoutChange.mock.calls[0]![0];
    expect(typeof arg).toBe('function');
    const next = (arg as (prev: typeof layout) => typeof layout)(layout);
    expect(next.blocks.find((b) => b.id === 'pnlByDays')).toMatchObject({
      x: 1,
      y: 2,
      w: 10,
      h: 7,
    });
  });

  it('saves layout after onResizeStop when editing', () => {
    const onLayoutChange = vi.fn();
    const layout = defaultGoldDashboardLayout();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    flushSync(() => {
      root!.render(
        <GoldDashboardMosaic
          layout={layout}
          editing
          onLayoutChange={onLayoutChange}
          renderBlock={() => <div>block</div>}
        />,
      );
    });

    const mosaic = layoutToMosaic(layout.blocks).map((m) =>
      m.i === 'chart' ? { ...m, w: 8, h: 12 } : m,
    );
    const onResizeStop = gridPropsLog.at(-1)?.onResizeStop as
      | ((layout: typeof mosaic, a: null, b: null) => void)
      | undefined;
    flushSync(() => {
      onResizeStop!(mosaic, null, null);
    });
    expect(onLayoutChange).toHaveBeenCalledTimes(1);
    const next = (
      onLayoutChange.mock.calls[0]![0] as (prev: typeof layout) => typeof layout
    )(layout);
    expect(next.blocks.find((b) => b.id === 'chart')).toMatchObject({ w: 8, h: 12 });
  });

  it('does not save drag when not editing', () => {
    const onLayoutChange = vi.fn();
    const layout = defaultGoldDashboardLayout();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    flushSync(() => {
      root!.render(
        <GoldDashboardMosaic
          layout={layout}
          editing={false}
          onLayoutChange={onLayoutChange}
          renderBlock={() => <div>block</div>}
        />,
      );
    });
    const mosaic = layoutToMosaic(layout.blocks);
    const onDragStop = gridPropsLog.at(-1)?.onDragStop as
      | ((layout: typeof mosaic, a: null, b: null) => void)
      | undefined;
    flushSync(() => {
      onDragStop!(mosaic, null, null);
    });
    expect(onLayoutChange).not.toHaveBeenCalled();
  });

  it('round-trips mosaic through applyMosaicToLayout after remount-style reload', () => {
    const base = defaultGoldDashboardLayout();
    const mosaic = layoutToMosaic(base.blocks).map((m) =>
      m.i === 'pnlByDays' ? { ...m, w: 10 } : m.i === 'pnlByAssets' ? { ...m, x: 10, w: 2 } : m,
    );
    const saved = applyMosaicToLayout(base, mosaic);
    // Simulate remount: feed saved prefs back into layoutToMosaic
    const again = layoutToMosaic(saved.blocks);
    expect(again.find((m) => m.i === 'pnlByDays')).toMatchObject({ w: 10 });
    expect(again.find((m) => m.i === 'pnlByAssets')).toMatchObject({ x: 10, w: 2 });
  });
});

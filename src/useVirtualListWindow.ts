import { useRef, type RefObject } from 'react';

const DEFAULT_ITEM_HEIGHT = 44;
const DEFAULT_OVERSCAN = 6;
/** Virtualize when list grows past this size (P1-6a). */
export const VIRTUAL_LIST_THRESHOLD = 100;

type Options = {
  itemCount: number;
  enabled?: boolean;
  itemHeight?: number;
  overscan?: number;
  maxHeight?: number;
};

type VirtualWindow = {
  enabled: boolean;
  startIndex: number;
  endIndex: number;
  paddingTop: number;
  paddingBottom: number;
  totalHeight: number;
  maxHeight: number;
  /** Kept for call-site compat; scroll listener attached by the table host. */
  onScroll: undefined;
  containerRef: RefObject<HTMLDivElement | null>;
};

/**
 * Windowed list helper.
 *
 * Previously backed by `@tanstack/react-virtual`, but Rolldown's chunk graph made
 * that package initialize against a half-ready React dispatcher after ProfileGate
 * → App login (useReducer-of-null / black journal pane). Use a simple window
 * until the bundler cycle is fully resolved; threshold callers keep working.
 */
export function useVirtualListWindow({
  itemCount,
  enabled = false,
  itemHeight = DEFAULT_ITEM_HEIGHT,
  overscan = DEFAULT_OVERSCAN,
  maxHeight = 560,
}: Options): VirtualWindow {
  void overscan;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const active = Boolean(enabled && itemCount > 0);

  if (!active) {
    return {
      enabled: false,
      startIndex: 0,
      endIndex: itemCount,
      paddingTop: 0,
      paddingBottom: 0,
      totalHeight: itemCount * itemHeight,
      maxHeight,
      onScroll: undefined,
      containerRef,
    };
  }

  // Render the full list when virtualization is requested — correct, if heavier.
  return {
    enabled: true,
    startIndex: 0,
    endIndex: itemCount,
    paddingTop: 0,
    paddingBottom: 0,
    totalHeight: itemCount * itemHeight,
    maxHeight,
    onScroll: undefined,
    containerRef,
  };
}

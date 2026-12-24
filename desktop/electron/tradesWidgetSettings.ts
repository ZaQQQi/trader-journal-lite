import { centerSizeInWorkArea, fitBoundsToWorkArea, type BoundsRect } from './fitWindowBounds.ts';

export type TradesWidgetSettings = {
  bounds: BoundsRect;
  collapsedBounds: BoundsRect;
  alwaysOnTop: boolean;
  collapsed: boolean;
  autoOpen: boolean;
};

const defaultBounds = { x: 0, y: 0, width: 340, height: 560 };
const iconSize = 48;
const expandedMinWidth = 280;
const expandedMinHeight = 180;

export function normalizeTradesWidgetSettings(
  input: unknown,
  workAreas: BoundsRect[],
): TradesWidgetSettings {
  if (workAreas.length === 0) throw new Error('No display work areas available');
  const obj = input && typeof input === 'object' ? input as Record<string, unknown> : {};
  const validBounds = (value: unknown): value is BoundsRect => {
    if (!value || typeof value !== 'object') return false;
    const raw = value as Partial<BoundsRect>;
    return [raw.x, raw.y, raw.width, raw.height].every(
      (item) => typeof item === 'number' && Number.isFinite(item),
    ) && raw.width! > 0 && raw.height! > 0;
  };
  const areaFor = (bounds: BoundsRect) => workAreas.reduce((best, candidate) => {
    const overlap = (a: BoundsRect) =>
      Math.max(0, Math.min(bounds.x + bounds.width, a.x + a.width) - Math.max(bounds.x, a.x)) *
      Math.max(0, Math.min(bounds.y + bounds.height, a.y + a.height) - Math.max(bounds.y, a.y));
    return overlap(candidate) > overlap(best) ? candidate : best;
  });
  const options = { minWidth: expandedMinWidth, minHeight: expandedMinHeight };
  let bounds: BoundsRect;
  if (validBounds(obj.bounds)) {
    const area = areaFor(obj.bounds);
    const minW = Math.min(expandedMinWidth, area.width);
    const minH = Math.min(expandedMinHeight, area.height);
    const repaired = {
      ...obj.bounds,
      width: Math.max(obj.bounds.width, minW),
      height: Math.max(obj.bounds.height, minH),
    };
    bounds = fitBoundsToWorkArea(repaired, area, options);
  } else {
    bounds = centerSizeInWorkArea(defaultBounds.width, defaultBounds.height, workAreas[0]!, options);
  }
  const icon = validBounds(obj.collapsedBounds) ? obj.collapsedBounds : bounds;
  const collapsedBounds = fitBoundsToWorkArea(
    { ...icon, width: iconSize, height: iconSize },
    areaFor({ ...icon, width: iconSize, height: iconSize }),
    { minWidth: iconSize, minHeight: iconSize, maxWidth: iconSize, maxHeight: iconSize },
  );
  return {
    bounds,
    collapsedBounds,
    alwaysOnTop: obj.alwaysOnTop === true,
    collapsed: obj.collapsed === true,
    autoOpen: obj.autoOpen === true,
  };
}

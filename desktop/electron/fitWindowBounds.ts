/** Pure workArea fitting for BrowserWindow bounds (DPI / taskbar safe). */

export type BoundsRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type WorkAreaRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export const DEFAULT_MIN_WIDTH = 960;
export const DEFAULT_MIN_HEIGHT = 640;
export const DEFAULT_MAX_WIDTH = 7680;
export const DEFAULT_MAX_HEIGHT = 4320;

/**
 * Fit window bounds entirely inside a display workArea (excludes taskbar).
 * Min size never exceeds the workArea; oversized saved sizes are shrunk.
 */
export function fitBoundsToWorkArea(
  bounds: BoundsRect,
  workArea: WorkAreaRect,
  opts?: {
    minWidth?: number;
    minHeight?: number;
    maxWidth?: number;
    maxHeight?: number;
  },
): BoundsRect {
  const areaW = Math.max(1, Math.round(workArea.width));
  const areaH = Math.max(1, Math.round(workArea.height));
  const minW = Math.min(opts?.minWidth ?? DEFAULT_MIN_WIDTH, areaW);
  const minH = Math.min(opts?.minHeight ?? DEFAULT_MIN_HEIGHT, areaH);
  const maxW = Math.min(opts?.maxWidth ?? DEFAULT_MAX_WIDTH, areaW);
  const maxH = Math.min(opts?.maxHeight ?? DEFAULT_MAX_HEIGHT, areaH);

  let width = Math.round(Number(bounds.width));
  let height = Math.round(Number(bounds.height));
  let x = Math.round(Number(bounds.x));
  let y = Math.round(Number(bounds.y));

  if (!Number.isFinite(width) || width < 1) width = Math.min(1440, maxW);
  if (!Number.isFinite(height) || height < 1) height = Math.min(900, maxH);
  if (!Number.isFinite(x)) x = workArea.x;
  if (!Number.isFinite(y)) y = workArea.y;

  width = Math.min(Math.max(width, minW), maxW);
  height = Math.min(Math.max(height, minH), maxH);

  const maxX = workArea.x + areaW - width;
  const maxY = workArea.y + areaH - height;
  x = Math.min(Math.max(x, workArea.x), Math.max(workArea.x, maxX));
  y = Math.min(Math.max(y, workArea.y), Math.max(workArea.y, maxY));

  return { x, y, width, height };
}

/** Center a size inside workArea (used when no saved position). */
export function centerSizeInWorkArea(
  width: number,
  height: number,
  workArea: WorkAreaRect,
  opts?: { minWidth?: number; minHeight?: number },
): BoundsRect {
  return fitBoundsToWorkArea(
    {
      x: workArea.x + Math.floor((workArea.width - width) / 2),
      y: workArea.y + Math.floor((workArea.height - height) / 2),
      width,
      height,
    },
    workArea,
    opts,
  );
}

import { describe, expect, it } from 'vitest';
import {
  centerSizeInWorkArea,
  fitBoundsToWorkArea,
} from './fitWindowBounds.ts';

describe('fitBoundsToWorkArea', () => {
  const area = { x: 0, y: 0, width: 1920, height: 1040 };

  it('clamps oversized height/width into workArea (taskbar-safe)', () => {
    const fitted = fitBoundsToWorkArea(
      { x: 0, y: 0, width: 2000, height: 1400 },
      area,
    );
    expect(fitted.width).toBe(1920);
    expect(fitted.height).toBe(1040);
    expect(fitted.x).toBe(0);
    expect(fitted.y).toBe(0);
  });

  it('pulls off-screen bottom-right back into workArea', () => {
    const fitted = fitBoundsToWorkArea(
      { x: 1800, y: 900, width: 1440, height: 900 },
      area,
    );
    expect(fitted.x + fitted.width).toBeLessThanOrEqual(area.x + area.width);
    expect(fitted.y + fitted.height).toBeLessThanOrEqual(area.y + area.height);
    expect(fitted.x).toBe(area.x + area.width - fitted.width);
    expect(fitted.y).toBe(area.y + area.height - fitted.height);
  });

  it('respects negative workArea origin (secondary / scaled displays)', () => {
    const left = { x: -1920, y: 0, width: 1920, height: 1080 };
    const fitted = fitBoundsToWorkArea(
      { x: -3000, y: -100, width: 1200, height: 800 },
      left,
    );
    expect(fitted.x).toBeGreaterThanOrEqual(left.x);
    expect(fitted.y).toBeGreaterThanOrEqual(left.y);
    expect(fitted.x + fitted.width).toBeLessThanOrEqual(left.x + left.width);
    expect(fitted.y + fitted.height).toBeLessThanOrEqual(left.y + left.height);
  });

  it('allows min size below defaults when workArea is short (125/150% scale)', () => {
    const short = { x: 0, y: 0, width: 1280, height: 555 };
    const fitted = fitBoundsToWorkArea(
      { x: 0, y: 0, width: 1280, height: 900 },
      short,
    );
    expect(fitted.height).toBe(555);
    expect(fitted.width).toBe(1280);
  });

  it('centers default size inside workArea', () => {
    const fitted = centerSizeInWorkArea(1440, 900, area);
    expect(fitted.width).toBe(1440);
    expect(fitted.height).toBe(900);
    expect(fitted.x).toBe(Math.floor((1920 - 1440) / 2));
    expect(fitted.y).toBe(Math.floor((1040 - 900) / 2));
  });
});

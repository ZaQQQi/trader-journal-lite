import { describe, expect, it } from 'vitest';
import { normalizeTradesWidgetSettings } from './tradesWidgetSettings.ts';

const displays = [
  { x: 0, y: 0, width: 1920, height: 1040 },
  { x: -1280, y: 0, width: 1280, height: 984 },
];

describe('trades widget settings', () => {
  it('uses safe defaults for invalid saved data', () => {
    const settings = normalizeTradesWidgetSettings({ bounds: { x: NaN } }, displays);
    expect(settings.bounds).toEqual({ x: 790, y: 240, width: 340, height: 560 });
    expect(settings.autoOpen).toBe(false);
  });

  it('keeps visible bounds on the correct display and restores preferences', () => {
    const bounds = { x: -500, y: 10, width: 340, height: 560 };
    expect(normalizeTradesWidgetSettings({
      bounds, alwaysOnTop: true, collapsed: true, autoOpen: true,
    }, displays)).toEqual({
      bounds, collapsedBounds: { x: -500, y: 10, width: 48, height: 48 },
      alwaysOnTop: true, collapsed: true, autoOpen: true,
    });
  });

  it('fits the expanded window and icon independently to their displays', () => {
    const result = normalizeTradesWidgetSettings({
      bounds: { x: -500, y: 10, width: 340, height: 560 },
      collapsedBounds: { x: 1800, y: 990, width: 48, height: 48 },
    }, displays);
    expect(result.bounds).toEqual({ x: -500, y: 10, width: 340, height: 560 });
    expect(result.collapsedBounds).toEqual({ x: 1800, y: 990, width: 48, height: 48 });
    const unplugged = normalizeTradesWidgetSettings(result, [displays[0]!]);
    expect(unplugged.bounds).toEqual({ x: 0, y: 10, width: 340, height: 560 });
    expect(unplugged.collapsedBounds).toEqual(result.collapsedBounds);
  });

  it('moves an off-screen or oversized window into a visible work area', () => {
    const { bounds } = normalizeTradesWidgetSettings({
      bounds: { x: 9000, y: 9000, width: 5000, height: 5000 },
    }, displays);
    expect(bounds).toEqual({ x: 0, y: 0, width: 1920, height: 1040 });
  });

  it('repairs corrupted expanded dimensions and fits the icon independently', () => {
    const result = normalizeTradesWidgetSettings({
      bounds: { x: -8, y: -8, width: 64, height: 65 },
      collapsedBounds: { x: 1900, y: 1020, width: 64, height: 65 },
    }, displays);
    expect(result.bounds).toEqual({ x: 0, y: 0, width: 280, height: 180 });
    expect(result.collapsedBounds).toEqual({ x: 1872, y: 992, width: 48, height: 48 });
    const small = normalizeTradesWidgetSettings({
      bounds: { x: 0, y: 0, width: 64, height: 65 },
    }, [{ x: 0, y: 0, width: 240, height: 160 }]);
    expect(small.bounds).toEqual({ x: 0, y: 0, width: 240, height: 160 });
  });
});

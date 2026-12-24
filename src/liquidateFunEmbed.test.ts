import { describe, expect, it } from 'vitest';
import {
  LIQUIDATE_FUN_IFRAME_ALLOW,
  LIQUIDATE_FUN_IFRAME_SANDBOX,
  LIQUIDATE_FUN_LAYOUT_FILL_CLASS,
} from '@/liquidateFunEmbed';

describe('liquidateFunEmbed', () => {
  it('sandbox includes allow-same-origin so the SPA can use storage/APIs', () => {
    expect(LIQUIDATE_FUN_IFRAME_SANDBOX.split(/\s+/)).toEqual(
      expect.arrayContaining(['allow-scripts', 'allow-same-origin']),
    );
  });

  it('does not rely on empty allow= (needs webgl for heatmap)', () => {
    expect(LIQUIDATE_FUN_IFRAME_ALLOW).toMatch(/webgl/i);
    expect(LIQUIDATE_FUN_IFRAME_ALLOW).toMatch(/fullscreen/i);
  });

  it('layout fill class keeps flex/height chain for the iframe', () => {
    const tokens = LIQUIDATE_FUN_LAYOUT_FILL_CLASS.split(/\s+/);
    expect(tokens).toEqual(
      expect.arrayContaining(['flex', 'h-full', 'min-h-0', 'flex-1', 'flex-col']),
    );
  });
});

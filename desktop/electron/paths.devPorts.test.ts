import { afterEach, describe, expect, it } from 'vitest';
import {
  DESKTOP_DEV_API_PORT,
  DESKTOP_DEV_UI_PORT,
  DESKTOP_FIXED_PORT,
  resolveDesktopApiPort,
  resolveDesktopUiPort,
} from './paths.ts';

describe('desktop:dev ports', () => {
  const prev: Record<string, string | undefined> = {};

  afterEach(() => {
    for (const key of Object.keys(prev)) {
      const v = prev[key];
      if (v === undefined) delete process.env[key];
      else process.env[key] = v;
      delete prev[key];
    }
  });

  function stash(key: string) {
    if (!(key in prev)) prev[key] = process.env[key];
  }

  it('defaults desktop:dev API to 5189 (not packaged Lite 5179)', () => {
    stash('DESKTOP_DEV_MODE');
    stash('TJ_DESKTOP_API_PORT');
    process.env.DESKTOP_DEV_MODE = '1';
    delete process.env.TJ_DESKTOP_API_PORT;
    expect(resolveDesktopApiPort(process.env, DESKTOP_FIXED_PORT)).toBe(DESKTOP_DEV_API_PORT);
    expect(DESKTOP_DEV_API_PORT).toBe(5189);
    expect(DESKTOP_FIXED_PORT).toBe(5179);
  });

  it('defaults desktop:dev UI to 5188', () => {
    stash('DESKTOP_UI_PORT');
    stash('TJ_DESKTOP_UI_PORT');
    delete process.env.DESKTOP_UI_PORT;
    delete process.env.TJ_DESKTOP_UI_PORT;
    expect(resolveDesktopUiPort()).toBe(DESKTOP_DEV_UI_PORT);
    expect(DESKTOP_DEV_UI_PORT).toBe(5188);
  });

  it('respects explicit TJ_DESKTOP_API_PORT override', () => {
    stash('DESKTOP_DEV_MODE');
    stash('TJ_DESKTOP_API_PORT');
    process.env.DESKTOP_DEV_MODE = '1';
    process.env.TJ_DESKTOP_API_PORT = '5199';
    expect(resolveDesktopApiPort()).toBe(5199);
  });
});

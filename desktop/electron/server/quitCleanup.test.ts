import { describe, expect, it, vi } from 'vitest';
import { flushRendererPreferencesForQuit, type QuitWindow } from './quitCleanup.ts';

describe('flushRendererPreferencesForQuit', () => {
  it('does not access webContents after a window is destroyed', async () => {
    const webContents = vi.fn((): never => {
      throw new Error('Object has been destroyed');
    });
    const win: QuitWindow = {
      isDestroyed: () => true,
      get webContents() {
        return webContents();
      },
    };

    await expect(flushRendererPreferencesForQuit(win)).resolves.toBeUndefined();
    expect(webContents).not.toHaveBeenCalled();
  });

  it('absorbs a destroyed-object race while retrieving webContents', async () => {
    const win: QuitWindow = {
      isDestroyed: () => false,
      get webContents(): never {
        throw new Error('Object has been destroyed');
      },
    };

    await expect(flushRendererPreferencesForQuit(win)).resolves.toBeUndefined();
  });
});

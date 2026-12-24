/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { ViewErrorBoundary, isChunkLoadErrorForTests } from '@/ViewErrorBoundary';

function Boom(): never {
  throw new Error('boom-from-lazy');
}

describe('ViewErrorBoundary', () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    flushSync(() => {
      root?.unmount();
    });
    root = null;
    host?.remove();
    host = null;
    vi.unstubAllGlobals();
  });

  it('catches a crashing lazy child and shows reload UI', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    flushSync(() => {
      root!.render(
        <ViewErrorBoundary label="Оповещения">
          <Boom />
        </ViewErrorBoundary>,
      );
    });
    expect(host.textContent).toContain('Раздел не загрузился');
    expect(host.querySelector('button')?.textContent).toBe('Перезагрузить');
    spy.mockRestore();
  });

  it('reload button triggers location.reload', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const reload = vi.fn();
    vi.stubGlobal('location', { reload });
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    flushSync(() => {
      root!.render(
        <ViewErrorBoundary>
          <Boom />
        </ViewErrorBoundary>,
      );
    });
    flushSync(() => {
      host!.querySelector('button')?.click();
    });
    expect(reload).toHaveBeenCalled();
    spy.mockRestore();
  });

  it('detects chunk-load errors for auto-reload', () => {
    expect(
      isChunkLoadErrorForTests(new Error('Failed to fetch dynamically imported module: ./x.js')),
    ).toBe(true);
    expect(isChunkLoadErrorForTests(new Error('boom-from-lazy'))).toBe(false);
  });
});

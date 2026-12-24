import { describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { LayoutErrorBoundary } from '@/layouts/LayoutErrorBoundary';

function Boom(): React.ReactElement {
  throw new Error('layout fail');
}

describe('LayoutErrorBoundary', () => {
  it('renders fallback instead of crashing', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await act(async () => {
      root.render(
        <LayoutErrorBoundary title="fail" hint="classic" fallback={<div>CLASSIC</div>}>
          <Boom />
        </LayoutErrorBoundary>,
      );
    });
    expect(host.textContent).toContain('CLASSIC');
    expect(host.textContent).toContain('fail');
    spy.mockRestore();
    root.unmount();
    host.remove();
  });
});

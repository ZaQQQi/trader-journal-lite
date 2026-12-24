import { useEffect, useState } from 'react';

export function useDeferredMount(delayMs = 0): boolean {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const enable = () => setReady(true);

    if (delayMs > 0) {
      const id = window.setTimeout(enable, delayMs);
      return () => window.clearTimeout(id);
    }

    const ric = window.requestIdleCallback?.bind(window);
    if (ric) {
      const id = ric(enable, { timeout: 2000 });
      return () => window.cancelIdleCallback(id);
    }

    const id = window.setTimeout(enable, 1);
    return () => window.clearTimeout(id);
  }, [delayMs]);

  return ready;
}

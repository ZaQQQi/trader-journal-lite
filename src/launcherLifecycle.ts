import { isElectronDesktop, isLauncherAppWindow } from '@/windowControls';

const HEARTBEAT_MS = 2000;

function postHeartbeat(path: string): void {
  try {
    void fetch(path, { method: 'POST', keepalive: true, cache: 'no-store' });
  } catch {
    /* ignore */
  }
}

function startHeartbeat(path: string): void {
  const ping = () => postHeartbeat(path);
  ping();

  // Do NOT pause on document.hidden — tray kills the server if ageMs ≥ 180s.
  // Chrome already throttles background timers; worker keeps a fallback pulse.
  window.setInterval(ping, HEARTBEAT_MS);

  const onVisible = () => {
    if (document.visibilityState === 'visible') ping();
  };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('focus', ping);
  window.addEventListener('pageshow', ping);
  window.addEventListener('pointerdown', ping, { passive: true });

  try {
    const worker = new Worker(
      URL.createObjectURL(
        new Blob(
          [`setInterval(() => postMessage('ping'), ${HEARTBEAT_MS});`],
          { type: 'text/javascript' },
        ),
      ),
    );
    worker.onmessage = () => ping();
  } catch {
    /* Worker недоступен — хватает interval + visibility */
  }
}

/**
 * Держит vite/tray живыми, пока открыто окно журнала или отдельное окно графиков.
 * В фоне Chrome сильно троттлит setInterval — worker + visibility/pointer.
 */
export function setupLauncherLifecycle(): void {
  if (!isLauncherAppWindow() && !isElectronDesktop()) return;
  startHeartbeat('/api/launcher-heartbeat');
}

export function setupMultiChartsServerHeartbeat(): void {
  startHeartbeat('/api/multi-charts-heartbeat');
}

import { usePageVisible } from '@/usePageVisible';

/** True when the main renderer document is visible (not minimized to tray / hidden). */
export function isDocumentVisible(): boolean {
  if (typeof document === 'undefined') return true;
  return document.visibilityState === 'visible';
}

/**
 * React hook: false while `document.visibilityState === 'hidden'`.
 * Use with {@link useVisibleInterval} or pause heavy UI work when the window is in tray.
 */
export function usePageVisibility(options?: { hideDelayMs?: number }): boolean {
  return usePageVisible(options);
}
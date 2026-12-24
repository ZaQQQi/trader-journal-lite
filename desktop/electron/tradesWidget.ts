import type { BrowserWindow, WebContents } from 'electron';

/** Lite: floating trades widget is Pro-only — no-op stub for main process. */
type Deps = Record<string, unknown>;

export function createTradesWidget(_deps: Deps) {
  return {
    open: () => {},
    lock: () => {},
    isOpen: () => false,
    isWidget: (_win: BrowserWindow) => false,
    openOnStartup: () => {},
    persistSettings: () => {},
  };
}

export type TradesWidgetController = ReturnType<typeof createTradesWidget>;
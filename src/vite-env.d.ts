/// <reference types="vite/client" />

/** From root package.json via Vite `define` (see vite.config.ts). */
declare const __APP_VERSION__: string;

interface Window {
  __JOURNAL_BOOTSTRAP__?: string;
  traderJournalDesktop?: {
    tradesWidget?: {
      open?: () => void;
      setUnlocked?: (unlocked: boolean) => void;
    };
  };
}

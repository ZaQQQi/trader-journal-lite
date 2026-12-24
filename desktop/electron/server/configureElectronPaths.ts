import type { App } from 'electron';
import {
  applyDesktopProcessEnv,
  getLogsDir,
  getProfilesDir,
  getTraderJournalAppDir,
} from './desktopStorage.ts';

/** Route Electron userData/logs into %LOCALAPPDATA%\\TraderJournal\\. Call before app.whenReady(). */
export function configureElectronAppPaths(app: App): void {
  applyDesktopProcessEnv();
  const appDir = getTraderJournalAppDir();
  app.setPath('userData', getProfilesDir());
  app.setPath('logs', getLogsDir());
  app.setName('Trader Journal Lite');
  // Keep crash dumps / GPU cache under profiles subtree, not project folder.
  if (!process.env.ELECTRON_OVERRIDE_DIST_PATH) {
    app.setPath('crashDumps', `${appDir}\\crash-dumps`);
  }
}

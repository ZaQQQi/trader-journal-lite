/**
 * Pre-install backup for Desktop auto-update — same deploy-backups layout as
 * `npm run desktop:deploy`, without touching %LOCALAPPDATA%\\TraderJournal\\app-data.
 */
import path from 'node:path';
import {
  createDeployBackup,
  deployBackupsRoot,
  installedResourcesDir,
} from '../scripts/deploySafeLib.mjs';

export function backupDesktopInstallBeforeUpdate(
  localAppData = process.env.LOCALAPPDATA ?? '',
): string | null {
  try {
    const resourcesDir = installedResourcesDir(localAppData);
    const backupsRoot = deployBackupsRoot(localAppData);
    const backupDir = createDeployBackup(resourcesDir, backupsRoot, { localAppData });
    return path.resolve(backupDir);
  } catch (err) {
    console.warn(
      '[desktop-updates] backup before install failed:',
      err instanceof Error ? err.message : err,
    );
    return null;
  }
}

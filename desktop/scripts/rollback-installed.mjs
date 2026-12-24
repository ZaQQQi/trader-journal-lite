/**
 * Restore the newest deploy backup (by creation time) into the installed
 * Trader Journal resources.
 * Usage: npm run desktop:rollback [--dry-run]
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  apiTokenPath,
  deployBackupsRoot,
  describeDeployBackup,
  installedExePath,
  installedResourcesDir,
  latestDeployBackup,
  restoreDeployBackup,
  softStopInstalled,
  startInstalledApp,
  waitForHealth,
  healthUrl,
  traderJournalAppDir,
  writeDeployMarker,
  clearDeployMarker,
} from './deploySafeLib.mjs';

const localAppData = process.env.LOCALAPPDATA ?? '';
const resourcesDir = installedResourcesDir(localAppData);
const backupsRoot = deployBackupsRoot(localAppData);
const exePath = installedExePath(localAppData);
const tokenFile = apiTokenPath(localAppData);
const dryRun = process.argv.includes('--dry-run');
const appDir = traderJournalAppDir(localAppData);

function log(msg) {
  console.log(`[desktop:rollback] ${msg}`);
}

async function main() {
  const latest = latestDeployBackup(backupsRoot);
  if (!latest) {
    console.error(`[desktop:rollback] no backups in ${backupsRoot}`);
    process.exitCode = 1;
    return;
  }

  const info = describeDeployBackup(latest);
  log(`newest backup (by time): ${path.basename(latest)}`);
  log(`will restore ${info.label}`);
  log(`path: ${latest}`);
  if (dryRun) {
    log('--dry-run: would restore app.asar / app.asar.unpacked / .deploy-main.sha256 (+ extras)');
    log(`target: ${resourcesDir}`);
    return;
  }

  writeDeployMarker(appDir, 'rollback');
  await softStopInstalled({
    exePath,
    tokenFile,
    waitMs: 10_000,
    log: (m) => log(m),
  });

  restoreDeployBackup(latest, resourcesDir);
  log(`restored ${info.label} → ${resourcesDir}`);

  if (fs.existsSync(exePath)) {
    startInstalledApp(exePath);
    const ok = await waitForHealth({ timeoutMs: 20_000 });
    log(ok ? `health ok (${healthUrl()})` : `health timeout — check ${healthUrl()} manually`);
    clearDeployMarker(appDir);
  } else {
    log(`exe missing: ${exePath}`);
  }
}

main().catch((err) => {
  console.error(`[desktop:rollback] ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
});

/**
 * Deploy to installed Trader Journal (no full NSIS installer) — safe path (P0-7):
 * check:versions → soft stop (token + PID by exe path) → backup → sync/build/repack →
 * verify sha256 → start → health; auto-rollback on failure.
 *
 * Usage (from repo root):
 *   npm run desktop:deploy -- --dry-run
 *   npm run desktop:deploy -- --confirm
 *   TJ_DEPLOY_CONFIRM=1 npm run desktop:deploy
 *
 * Flags:
 *   --confirm     required for a real deploy (or env TJ_DEPLOY_CONFIRM=1)
 *   --dry-run     show stop/backup/replace plan; change nothing (no --confirm needed)
 *   --ui-only     sync + UI build + mirror dist (skip electron bundle / asar)
 *   --skip-asar   build + bundle, but skip asar repack (when only vendor/dist changed)
 * Env:
 *   TJ_DEPLOY_CONFIRM=1
 *   DESKTOP_DEPLOY_UI_ONLY=1
 *   DESKTOP_DEPLOY_SKIP_ASAR=1
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  apiTokenPath,
  createDeployBackup,
  deployBackupsRoot,
  hashFile,
  hashDeployAsarBundle,
  shouldRepackInstalledAsar,
  healthUrl,
  installedExePath,
  installedResourcesDir,
  isDeployConfirmed,
  planDryRun,
  replaceWithRollback,
  softStopInstalled,
  startInstalledApp,
  waitForHealth,
  writeDeployMarker,
  clearDeployMarker,
  traderJournalAppDir,
  rotatePreDeployBackups,
} from './deploySafeLib.mjs';

const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.dirname(desktopRoot);
const vendorDist = path.join(desktopRoot, 'vendor', 'dist');
const packedAsar = path.join(desktopRoot, 'release', 'app.asar');
const localAppData = process.env.LOCALAPPDATA ?? '';
const resourcesDir = installedResourcesDir(localAppData);
const installedDist = path.join(resourcesDir, 'vendor', 'dist');
const installedAsarMainStamp = path.join(resourcesDir, '.deploy-main.sha256');
const installedAsar = path.join(resourcesDir, 'app.asar');
const exePath = installedExePath(localAppData);
const tokenFile = apiTokenPath(localAppData);
const backupsRoot = deployBackupsRoot(localAppData);
const appDir = traderJournalAppDir(localAppData);

const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const uiOnly =
  args.has('--ui-only') || process.env.DESKTOP_DEPLOY_UI_ONLY === '1';
const skipAsar =
  uiOnly ||
  args.has('--skip-asar') ||
  process.env.DESKTOP_DEPLOY_SKIP_ASAR === '1';

function assertDeployConfirmed() {
  if (isDeployConfirmed(args, process.env)) return;
  console.error(
    '[desktop:deploy] refused: real deploy requires --confirm or TJ_DEPLOY_CONFIRM=1\n' +
      '  Preview:  npm run desktop:deploy -- --dry-run\n' +
      '  Deploy:   npm run desktop:deploy -- --confirm',
  );
  process.exit(1);
}

function log(step, msg) {
  console.log(`[desktop:deploy] ${step} ${msg}`);
}

function run(label, command, argsList, cwd) {
  log(label, `${command} ${argsList.join(' ')}`);
  // On Windows only npm/npx need shell (.cmd). Never shell-wrap node with paths that contain spaces.
  const useShell =
    process.platform === 'win32' &&
    (command === 'npm' || command === 'npx' || command === 'npm.cmd' || command === 'npx.cmd');
  execFileSync(command, argsList, {
    cwd,
    stdio: 'inherit',
    shell: useShell,
  });
}

function sleepMs(ms) {
  execFileSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', `Start-Sleep -Milliseconds ${ms}`],
    { stdio: 'ignore', windowsHide: true },
  );
}

function mirrorDist() {
  if (!fs.existsSync(vendorDist)) {
    throw new Error('vendor/dist missing — build failed?');
  }
  fs.mkdirSync(installedDist, { recursive: true });
  if (process.platform === 'win32') {
    try {
      execFileSync(
        'robocopy',
        [vendorDist, installedDist, '/MIR', '/NFL', '/NDL', '/NJH', '/NJS', '/nc', '/ns', '/np'],
        { stdio: 'inherit' },
      );
    } catch (e) {
      const code = e && typeof e === 'object' && 'status' in e ? e.status : null;
      if (code != null && code < 8) {
        /* robocopy 0–7 = copied files / no changes */
      } else {
        throw e;
      }
    }
  } else {
    fs.cpSync(vendorDist, installedDist, { recursive: true, force: true });
  }
  log('5', `vendor/dist → ${installedDist}`);

  // Packaged extraResources equivalent for soft deploy (asar-independent scripts).
  const obsBackupSrc = path.join(repoRoot, 'scripts', 'observation-backup');
  const obsBackupDest = path.join(resourcesDir, 'observation-backup');
  if (fs.existsSync(path.join(obsBackupSrc, 'install.ps1'))) {
    fs.mkdirSync(obsBackupDest, { recursive: true });
    if (process.platform === 'win32') {
      try {
        execFileSync(
          'robocopy',
          [obsBackupSrc, obsBackupDest, '/E', '/NFL', '/NDL', '/NJH', '/NJS', '/nc', '/ns', '/np'],
          { stdio: 'inherit' },
        );
      } catch (e) {
        const code = e && typeof e === 'object' && 'status' in e ? e.status : null;
        if (code != null && code < 8) {
          /* robocopy 0–7 = ok */
        } else {
          throw e;
        }
      }
    } else {
      fs.cpSync(obsBackupSrc, obsBackupDest, { recursive: true, force: true });
    }
    log('5b', `observation-backup → ${obsBackupDest}`);
  }
}

function repackIntoResources() {
  const max = 3;
  for (let attempt = 1; attempt <= max; attempt++) {
    try {
      // resourcesDir via argv (execFile, no shell) — spaces in LOCALAPPDATA user name are OK
      run(`4.${attempt}`, process.execPath, ['scripts/repack-app-asar.mjs', resourcesDir], desktopRoot);
      return;
    } catch (e) {
      if (attempt >= max) throw e;
      log('4', `repack EPERM — retry ${attempt + 1}/${max}…`);
      sleepMs(1500);
    }
  }
}

async function main() {
  assertDeployConfirmed();
  run('0', 'npm', ['run', 'check:versions'], repoRoot);

  if (dryRun) {
    const plan = planDryRun({
      exePath,
      resourcesDir,
      backupsRoot,
      tokenFile,
    });
    console.log('[desktop:deploy] --dry-run (no changes)');
    console.log(JSON.stringify(plan, null, 2));
    log('done', 'dry-run complete — install untouched');
    return;
  }

  log('confirm', 'TJ deploy confirmed (--confirm or TJ_DEPLOY_CONFIRM=1)');
  let appVersion = 'unknown';
  try {
    appVersion = JSON.parse(fs.readFileSync(path.join(desktopRoot, 'package.json'), 'utf8')).version || 'unknown';
  } catch {
    /* marker version best-effort */
  }
  writeDeployMarker(appDir, appVersion);
  let backupDir = null;

  try {
    // Build + mandatory smoke WHILE live install may still be on :5175.
    // Soft-stop only after smoke passes (avoids long downtime and race on first fail).
    run('1', 'npm', ['run', 'desktop:sync'], repoRoot);
    run('2', 'npm', ['run', 'desktop:build'], desktopRoot);

    if (!uiOnly) {
      run('3', 'npm', ['run', 'desktop:bundle'], desktopRoot);
    }

    log('3b', 'verify-desktop-build (dist + staged smoke)');
    run(
      '3b',
      process.execPath,
      ['scripts/verify-desktop-build.mjs', uiOnly ? 'dist' : 'all'],
      desktopRoot,
    );
    if (uiOnly) {
      // ui-only still needs smoke of current main.cjs + new dist
      run(
        '3c',
        process.execPath,
        ['--import', 'tsx', 'scripts/smoke-staged-asar.mjs'],
        desktopRoot,
      );
    }

    const stop = await softStopInstalled({
      exePath,
      tokenFile,
      waitMs: 15_000,
      log: (msg) => log('stop', msg),
    });
    if (stop && stop.portFree === false) {
      try {
        startInstalledApp(exePath);
      } catch {
        /* best effort */
      }
      throw new Error(
        `Port :5175 still busy after soft-stop — refuse replace (would hit EADDRINUSE / second-instance). pids remaining=${(stop.remaining || []).join(',')}`,
      );
    }

    if (uiOnly) {
      log('4', 'skip bundle/asar (--ui-only)');
      backupDir = createDeployBackup(resourcesDir, backupsRoot);
      log('backup', backupDir);
      replaceWithRollback({
        resourcesDir,
        backupDir,
        apply: () => {
          mirrorDist();
        },
      });
      await startAndVerifyHealth(backupDir);
      rotatePreDeployBackups(backupsRoot, { keep: 3, log: (msg) => log('backups', msg) });
      log('done', `UI mirrored. resources: ${resourcesDir}`);
      return;
    }

    const nextAsarBundleHash = hashDeployAsarBundle(desktopRoot);
    const installedHash = fs.existsSync(installedAsarMainStamp)
      ? fs.readFileSync(installedAsarMainStamp, 'utf8').trim()
      : '';

    const needAsar = shouldRepackInstalledAsar({
      skipAsar,
      nextBundleHash: nextAsarBundleHash,
      installedStamp: installedHash,
    });

    if (skipAsar) {
      log('4', 'skip asar repack (--skip-asar)');
    } else if (!needAsar) {
      log('4', 'skip asar repack (dist-electron bundle unchanged vs last deploy)');
    }

    backupDir = createDeployBackup(resourcesDir, backupsRoot);
    log('backup', backupDir);

    let expectedAsarHash = '';
    replaceWithRollback({
      resourcesDir,
      backupDir,
      apply: () => {
        if (needAsar) {
          repackIntoResources();
          if (!fs.existsSync(packedAsar) && fs.existsSync(installedAsar)) {
            /* repack writes directly to resources + release/app.asar */
          }
          expectedAsarHash = hashFile(installedAsar);
          if (!expectedAsarHash) {
            throw new Error('app.asar missing after repack');
          }
          const again = hashFile(installedAsar);
          if (again !== expectedAsarHash) {
            throw new Error('app.asar sha256 mismatch right after write');
          }
          try {
            fs.writeFileSync(installedAsarMainStamp, `${nextAsarBundleHash}\n`, 'utf8');
          } catch {
            /* ignore stamp write */
          }
        }
        mirrorDist();
      },
    });

    if (needAsar) {
      const post = hashFile(installedAsar);
      if (!post || (expectedAsarHash && post !== expectedAsarHash)) {
        throw new Error(
          `post-replace app.asar sha256 mismatch (got ${post}, expected ${expectedAsarHash})`,
        );
      }
      log('verify', `app.asar sha256=${post.slice(0, 12)}…`);
    }

    await startAndVerifyHealth(backupDir);
    rotatePreDeployBackups(backupsRoot, { keep: 3, log: (msg) => log('backups', msg) });
    log('done', `Deploy OK. resources: ${resourcesDir}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (backupDir && fs.existsSync(backupDir) && !msg.includes('Restored previous')) {
      try {
        await softStopInstalled({
          exePath,
          tokenFile,
          waitMs: 10_000,
          log: (m) => log('stop', m),
        });
        const { restoreDeployBackup } = await import('./deploySafeLib.mjs');
        restoreDeployBackup(backupDir, resourcesDir);
        log('rollback', `restored from ${backupDir}`);
        try {
          startInstalledApp(exePath);
        } catch {
          /* best effort */
        }
      } catch (re) {
        log('rollback', `FAILED: ${re instanceof Error ? re.message : String(re)}`);
      }
    } else if (!backupDir) {
      /* stopped but never replaced — try to bring old install back up */
      try {
        startInstalledApp(exePath);
        log('recover', 'restarted previous install after pre-replace failure');
      } catch {
        /* ignore */
      }
    }
    console.error(`[desktop:deploy] FAILED: ${msg}`);
    clearDeployMarker(appDir);
    process.exitCode = 1;
  }
}

async function startAndVerifyHealth(backupDir) {
  log('start', exePath);
  try {
    startInstalledApp(exePath);
  } catch (e) {
    throw new Error(e instanceof Error ? e.message : String(e));
  }
  log('health', `waiting ≤45s for ${healthUrl()}`);
  const ok = await waitForHealth({ timeoutMs: 45_000 });
  if (!ok) {
    const bootFailPath = path.join(
      process.env.LOCALAPPDATA || '',
      'TraderJournal',
      'logs',
      'boot-fail.txt',
    );
    const bootProgressPath = path.join(
      process.env.LOCALAPPDATA || '',
      'TraderJournal',
      'logs',
      'boot-progress.txt',
    );
    let diag = '';
    try {
      if (fs.existsSync(bootFailPath)) {
        diag += `\nboot-fail.txt:\n${fs.readFileSync(bootFailPath, 'utf8')}`;
      }
      if (fs.existsSync(bootProgressPath)) {
        diag += `\nboot-progress.txt:\n${fs.readFileSync(bootProgressPath, 'utf8')}`;
      }
    } catch {
      /* ignore */
    }
    if (backupDir) {
      // Release app.asar lock before restore (EPERM if still running).
      await softStopInstalled({
        exePath,
        tokenFile,
        waitMs: 10_000,
        log: (msg) => log('stop', msg),
      });
      const { restoreDeployBackup } = await import('./deploySafeLib.mjs');
      restoreDeployBackup(backupDir, resourcesDir);
      try {
        startInstalledApp(exePath);
      } catch {
        /* ignore */
      }
      throw new Error(
        `App did not answer ${healthUrl()} within 45s. Restored previous install from ${backupDir}.${diag}`,
      );
    }
    throw new Error(`App did not answer ${healthUrl()} within 45s.${diag}`);
  }
  log('health', 'ok');
  clearDeployMarker(appDir);
}

const thisFile = fileURLToPath(import.meta.url);
const invokedAsScript =
  typeof process.argv[1] === 'string' && path.resolve(process.argv[1]) === path.resolve(thisFile);
if (invokedAsScript) {
  main();
}

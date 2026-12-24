/**
 * Optional prune of %LOCALAPPDATA%\TraderJournal\deploy-backups.
 * Dry-run by default. Never deletes the newest backup or backups of the
 * current desktop package version.
 *
 * Usage:
 *   npm run desktop:backups:prune -- --keep 5
 *   npm run desktop:backups:prune -- --keep 5 --confirm
 */
import path from 'node:path';
import {
  deployBackupsRoot,
  parseDeployBackupVersion,
  planPruneDeployBackups,
  pruneDeployBackups,
  readDesktopAppVersion,
} from './deploySafeLib.mjs';

function parseArgs(argv) {
  const args = argv.slice(2);
  let keep = null;
  let confirm = false;
  let dryRunFlag = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--confirm') confirm = true;
    else if (a === '--dry-run') dryRunFlag = true;
    else if (a === '--keep') {
      keep = args[++i];
    } else if (a.startsWith('--keep=')) {
      keep = a.slice('--keep='.length);
    }
  }
  return { keep, confirm, dryRunFlag };
}

function usage() {
  console.log(`Usage: npm run desktop:backups:prune -- --keep N [--confirm]

  --keep N     Max backups to retain (required). Newest + current-version
               backups are never deleted even if that exceeds N.
  --confirm    Actually delete. Without this flag: dry-run only.
  --dry-run    Explicit dry-run (default when --confirm is absent).

Backups live in: ${deployBackupsRoot()}
Current app version: ${readDesktopAppVersion()}`);
}

function main() {
  const { keep, confirm, dryRunFlag } = parseArgs(process.argv);
  if (keep == null || keep === '') {
    usage();
    process.exitCode = 1;
    return;
  }
  const keepN = Number(keep);
  if (!Number.isInteger(keepN) || keepN < 0) {
    console.error(`[desktop:backups:prune] invalid --keep ${keep}`);
    process.exitCode = 1;
    return;
  }

  const backupsRoot = deployBackupsRoot();
  const currentVersion = readDesktopAppVersion();
  const doDelete = confirm && !dryRunFlag;

  const result = pruneDeployBackups(backupsRoot, {
    keep: keepN,
    currentVersion,
    confirm: doDelete,
  });
  const plan = result.plan;

  console.log(`[desktop:backups:prune] root: ${backupsRoot}`);
  console.log(`[desktop:backups:prune] currentVersion: ${currentVersion}`);
  console.log(`[desktop:backups:prune] keep: ${keepN}`);
  console.log(`[desktop:backups:prune] mode: ${result.dryRun ? 'dry-run (no deletes)' : 'CONFIRM — deleting'}`);
  console.log(`[desktop:backups:prune] total: ${plan.all.length}`);
  console.log(`[desktop:backups:prune] protected (${plan.protected.length}):`);
  for (const dir of plan.protected) {
    const ver = parseDeployBackupVersion(dir) || '?';
    console.log(`  keep  ${path.basename(dir)}  (v${ver})`);
  }
  console.log(`[desktop:backups:prune] toDelete (${plan.toDelete.length}):`);
  if (plan.toDelete.length === 0) {
    console.log('  (none)');
  } else {
    for (const dir of plan.toDelete) {
      const ver = parseDeployBackupVersion(dir) || '?';
      console.log(`  ${result.dryRun ? 'would rm' : 'rm'}  ${path.basename(dir)}  (v${ver})`);
    }
  }
  if (result.dryRun && plan.toDelete.length > 0) {
    console.log('[desktop:backups:prune] re-run with --confirm to delete the list above');
  }
  if (!result.dryRun) {
    console.log(`[desktop:backups:prune] deleted ${result.deleted.length} backup(s)`);
  }
}

main();

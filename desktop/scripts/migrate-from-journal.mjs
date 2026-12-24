import fs from 'node:fs';
import path from 'node:path';
import { MIGRATION_STATE_FILE } from '../electron/migrate/constants.ts';
import { resolveMigrationPaths } from '../electron/migrate/discoverSources.ts';
import {
  applyMigrationPlan,
  buildMigrationPlan,
  printMigrationPlan,
} from '../electron/migrate/runMigration.ts';
import { ensureDesktopStorageLayout } from '../electron/server/desktopStorage.ts';

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const force = args.includes('--force');

const journalRootArg = args.find((a) => a.startsWith('--journal-root='));
const journalRoot = journalRootArg?.slice('--journal-root='.length);

ensureDesktopStorageLayout();
const { sources, targets } = resolveMigrationPaths(journalRoot ? { journalRoot } : undefined);

console.log('\nTrader Journal — desktop migration\n');
console.log(`Target app-data: ${targets.appDataDir}`);
if (sources.journalDataDir) console.log(`Source journal:  ${sources.journalDataDir}`);
if (sources.chromeProfileDir) console.log(`Chrome profile:  ${sources.chromeProfileDir}`);
console.log(`Mode: ${apply ? 'APPLY' : 'DRY-RUN'}${force ? ' (force)' : ''}\n`);

const plan = await buildMigrationPlan(sources, targets, { force });
printMigrationPlan(plan);

const hasWork = plan.some((a) => a.kind === 'copy-json' || a.kind === 'browser-snapshot');
if (!hasWork) {
  console.log('\nNothing to migrate.');
  process.exit(0);
}

if (!apply) {
  console.log('\nDry-run only. Re-run with --apply to copy (sources are not modified/deleted).');
  process.exit(0);
}

const result = await applyMigrationPlan(plan, sources, targets);

const state = {
  version: 1,
  appliedAt: new Date().toISOString(),
  dryRun: false,
  copiedJson: result.copiedJson,
  browserKeys: result.browserKeys,
  sources,
};

fs.writeFileSync(
  path.join(targets.appDir, MIGRATION_STATE_FILE),
  `${JSON.stringify(state, null, 2)}\n`,
  'utf8',
);

console.log('\nMigration applied.');
console.log(`  JSON copied: ${result.copiedJson.join(', ') || '(none)'}`);
console.log(`  Browser keys pending: ${result.browserKeys} (applied on next desktop:dev start)`);
console.log(`  State: ${path.join(targets.appDir, MIGRATION_STATE_FILE)}`);
console.log('\nOld Chrome/journal files were NOT deleted.\n');

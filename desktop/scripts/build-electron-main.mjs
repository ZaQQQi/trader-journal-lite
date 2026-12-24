import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vendorRoot = path.join(desktopRoot, 'vendor');
const outDir = path.join(desktopRoot, 'dist-electron');
const outfile = path.join(outDir, 'main.cjs');

if (!fs.existsSync(path.join(vendorRoot, 'server', 'appDataPaths.ts'))) {
  console.error('[build-electron] vendor/server missing. Run: npm run desktop:sync (or npm run sync --prefix desktop)');
  process.exit(1);
}

fs.mkdirSync(outDir, { recursive: true });

/** Banner runs before bundled modules resolve DATA_DIR / TOKEN_FILE at import time. */
const desktopEnvBanner = `
(() => {
  const path = require('node:path');
  const os = require('node:os');
  if (!process.env.TJ_APP_DIR || !String(process.env.TJ_APP_DIR).trim()) {
    const base = process.env.LOCALAPPDATA || process.env.APPDATA || os.homedir();
    process.env.TJ_APP_DIR = path.join(base, 'TraderJournalLite');
  }
  if (!process.env.TJ_TOKEN_FILE || !String(process.env.TJ_TOKEN_FILE).trim()) {
    process.env.TJ_TOKEN_FILE = path.join(String(process.env.TJ_APP_DIR).trim(), '.api-token');
  }
})();
`;

const bundleOpts = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['electron', 'classic-level', 'electron-updater'],
  sourcemap: true,
  logLevel: 'info',
  mainFields: ['module', 'main'],
  conditions: ['node', 'import'],
};

await esbuild.build({
  absWorkingDir: desktopRoot,
  entryPoints: [path.join(desktopRoot, 'electron', 'main.ts')],
  outfile,
  ...bundleOpts,
  banner: { js: desktopEnvBanner },
});

console.log(`[build-electron] → ${outfile}`);

const preloadEntries = [
  { in: 'journalBridgePreload.ts', out: 'journal-bridge-preload.cjs' },
  { in: 'hyperScanGuestPreload.ts', out: 'hyperscan-guest-preload.cjs' },
];

for (const entry of preloadEntries) {
  const preloadOut = path.join(outDir, entry.out);
  await esbuild.build({
    absWorkingDir: desktopRoot,
    entryPoints: [path.join(desktopRoot, 'electron', entry.in)],
    outfile: preloadOut,
    ...bundleOpts,
  });
  console.log(`[build-electron] → ${preloadOut}`);
}

/**
 * Automated QA for desktop parity (phase 6).
 * Manual UI checks remain in docs/QA-CHECKLIST.md.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import http from 'node:http';

const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vendorRoot = path.join(desktopRoot, 'vendor');
const releaseDir = path.join(desktopRoot, 'release');

/** @typedef {{ name: string; ok: boolean; detail?: string; manual?: boolean }} QaCheck */

/** @type {QaCheck[]} */
const checks = [];

function record(name, ok, detail = '') {
  checks.push({ name, ok, detail });
  const mark = ok ? 'PASS' : 'FAIL';
  console.log(`${mark}  ${name}${detail ? ` — ${detail}` : ''}`);
}

function runNpm(cwd, args) {
  return spawnSync('npm', args, {
    cwd,
    stdio: 'pipe',
    encoding: 'utf8',
    shell: true,
  });
}

function fileExists(rel) {
  return fs.existsSync(path.join(desktopRoot, rel));
}

console.log('\nTrader Journal Desktop — automated QA\n');

// --- Structure ---
record('vendor/ present', fs.existsSync(vendorRoot));
record('vendor/dist/index.html', fs.existsSync(path.join(vendorRoot, 'dist', 'index.html')));
record('dist-electron/main.cjs', fileExists('dist-electron/main.cjs'));

const installers = fs.existsSync(releaseDir)
  ? fs.readdirSync(releaseDir).filter((n) => n.endsWith('.exe') && n.includes('Setup'))
  : [];
record(
  'release Setup.exe',
  installers.length > 0,
  installers[0] ?? 'run npm run desktop:pack',
);

record(
  'win-unpacked resources/vendor/dist',
  fs.existsSync(path.join(releaseDir, 'win-unpacked', 'resources', 'vendor', 'dist', 'index.html')),
);

// --- Env-driven storage paths (P1-3, no vendor code patch) ---
const appDataPaths = fs.readFileSync(path.join(vendorRoot, 'server', 'appDataPaths.ts'), 'utf8');
record(
  'vendor appDataPaths TJ_APP_DIR',
  appDataPaths.includes('TJ_APP_DIR') && appDataPaths.includes("'app-data'"),
);

const tokenSrc = fs.readFileSync(path.join(vendorRoot, 'server', 'localApiSecurity.ts'), 'utf8');
record('API token via getApiTokenFilePath', tokenSrc.includes('getApiTokenFilePath'));

// --- Vendor tests (parity with baseline 124/124) ---
console.log('\nRunning vendor tests (may take ~30s)…');
const testRun = runNpm(vendorRoot, ['test']);
const testOut = `${testRun.stdout ?? ''}\n${testRun.stderr ?? ''}`;
const testMatch = testOut.match(/Tests\s+(\d+)\s+passed/i) ?? testOut.match(/(\d+)\s+passed/i);
const passed = testMatch ? Number(testMatch[1]) : 0;
record('vendor npm test', testRun.status === 0, passed ? `${passed} passed` : 'see output above');
if (testRun.status !== 0) {
  console.log(testOut.slice(-2000));
}

// --- Vendor build ---
console.log('\nRunning vendor build…');
const buildRun = runNpm(vendorRoot, ['run', 'build']);
record('vendor npm run build', buildRun.status === 0);

// --- Migration dry-run ---
console.log('\nMigration dry-run…');
const migrateRun = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/migrate-from-journal.mjs'], {
  cwd: desktopRoot,
  stdio: 'pipe',
  encoding: 'utf8',
});
record('migrate:dry-run exits 0', migrateRun.status === 0);

// --- API smoke: GET journal without token → 401 ---
console.log('\nAPI security smoke…');
try {
  const { createJournalHttpServer } = await import('../electron/server/createJournalHttpServer.ts');
  const server = await createJournalHttpServer({
    hooks: { onWindowControl: () => {}, onShutdown: () => {} },
    distDir: null,
    allowEphemeralPort: true,
  });

  const status = await new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port: server.port,
        path: '/api/journal',
        method: 'GET',
      },
      (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      },
    );
    req.on('error', reject);
    req.end();
  });

  server.server.close();
  record('GET /api/journal without token → 401', status === 401, `got ${status}`);
} catch (err) {
  record('GET /api/journal without token → 401', false, err instanceof Error ? err.message : String(err));
}

// --- PIN handling (static check) ---
const journalRoot = path.resolve(desktopRoot, '..');
record(
  'Emergency snapshot strips PIN wrap',
  fs
    .readFileSync(path.join(journalRoot, 'src', 'emergencyBrowserSnapshot.ts'), 'utf8')
    .includes('stripPinFromProfileRecordJson'),
);
record(
  'Chrome→desktop migration keeps PIN wrap',
  !fs
    .readFileSync(path.join(desktopRoot, 'electron', 'migrate', 'readChromeLocalStorage.ts'), 'utf8')
    .includes('sanitizeBrowserStorageSnapshot'),
);

// --- Summary ---
const failed = checks.filter((c) => !c.ok);
const passedChecks = checks.filter((c) => c.ok);

console.log(`\n--- Summary: ${passedChecks.length}/${checks.length} automated checks passed ---\n`);

const resultsPath = path.join(desktopRoot, 'docs', 'QA-AUTOMATED-RESULTS.md');
const md = `# QA automated results

Generated: ${new Date().toISOString()}

| Check | Result | Detail |
|-------|--------|--------|
${checks.map((c) => `| ${c.name} | ${c.ok ? '✅' : '❌'} | ${c.detail ?? ''} |`).join('\n')}

## Manual checklist

See [QA-CHECKLIST.md](./QA-CHECKLIST.md) for UI/profile flows (PIN, HL sync, MultiCharts, tray, …).

Command: \`npm run qa\`
`;

fs.writeFileSync(resultsPath, md, 'utf8');
console.log(`Results written: docs/QA-AUTOMATED-RESULTS.md`);

process.exit(failed.length === 0 ? 0 : 1);

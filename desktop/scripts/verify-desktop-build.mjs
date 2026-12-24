import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyVendorSource } from './syncCore.mjs';
import { DEPLOY_ASAR_BUNDLE_REL_PATHS } from './deploySafeLib.mjs';

const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vendorRoot = path.join(desktopRoot, 'vendor');
const journalRoot = path.resolve(desktopRoot, '..');

export { verifyVendorSource } from './syncCore.mjs';

const asarCli = path.join(desktopRoot, 'node_modules', '@electron', 'asar', 'bin', 'asar.js');

/**
 * @param {string} asarPath
 * @returns {{ ok: boolean; missing: string[]; log: string[] }}
 */
export function verifyAsarDistElectronBundle(asarPath) {
  /** @type {string[]} */
  const log = [];
  /** @type {string[]} */
  const missing = [];
  if (!fs.existsSync(asarPath)) {
    return { ok: false, missing: [asarPath], log: [`MISSING: ${asarPath}`] };
  }
  if (!fs.existsSync(asarCli)) {
    return { ok: false, missing: ['@electron/asar'], log: ['MISSING: @electron/asar CLI'] };
  }
  const listing = execFileSync(process.execPath, [asarCli, 'list', asarPath], {
    encoding: 'utf8',
  });
  const normalized = listing.replace(/\\/g, '/');
  for (const rel of DEPLOY_ASAR_BUNDLE_REL_PATHS) {
    const needle = rel.startsWith('/') ? rel.slice(1) : rel;
    if (!normalized.includes(needle)) {
      missing.push(rel);
      log.push(`MISSING in asar: ${rel}`);
    } else {
      log.push(`ok: asar contains ${rel}`);
    }
  }
  return { ok: missing.length === 0, missing, log };
}

function assertNoBakedBootstrap(indexPath, label, missing, log) {
  const indexHtml = fs.readFileSync(indexPath, 'utf8');
  // Bootstrap must be injected at HTML serve time only — never baked into build output.
  if (/__JOURNAL_BOOTSTRAP__/.test(indexHtml)) {
    missing.push(`baked __JOURNAL_BOOTSTRAP__ in ${label}`);
    log.push(`BAD: ${label} still contains __JOURNAL_BOOTSTRAP__`);
  } else {
    log.push(`ok: ${label} (no baked __JOURNAL_BOOTSTRAP__)`);
  }
  // Hex token blob often sits next to the marker; flag long hex literals as extra guard.
  if (/window\.__JOURNAL_BOOTSTRAP__\s*=\s*["'][a-f0-9]{32,}["']/i.test(indexHtml)) {
    missing.push(`baked bootstrap token literal in ${label}`);
    log.push(`BAD: ${label} contains baked bootstrap token`);
  }
}

/**
 * Mandatory staged smoke: built Electron + vendor/dist on a temp TJ_APP_DIR copy.
 * Skipped only with --skip-smoke (deploy must NOT skip).
 */
export function runStagedAsarSmoke({ skip = false } = {}) {
  if (skip) {
    return { ok: true, skipped: true, log: ['smoke: skipped (--skip-smoke)'] };
  }
  const mainBundle = path.join(desktopRoot, 'dist-electron', 'main.cjs');
  const distIndex = path.join(vendorRoot, 'dist', 'index.html');
  /** @type {string[]} */
  const log = [];
  if (!fs.existsSync(mainBundle)) {
    return { ok: false, skipped: false, log: ['MISSING: dist-electron/main.cjs — run desktop:bundle'] };
  }
  if (!fs.existsSync(distIndex)) {
    return { ok: false, skipped: false, log: ['MISSING: vendor/dist — run desktop:build'] };
  }
  log.push('running smoke-staged-asar.mjs (port 5199, live :5175 untouched)…');
  const r = spawnSync(
    process.execPath,
    ['--import', 'tsx', path.join(desktopRoot, 'scripts', 'smoke-staged-asar.mjs')],
    {
      cwd: desktopRoot,
      env: {
        ...process.env,
        TJ_DESKTOP_API_PORT: process.env.TJ_DESKTOP_API_PORT || '5199',
        TJ_SMOKE_CDP_PORT: process.env.TJ_SMOKE_CDP_PORT || '9333',
      },
      stdio: 'inherit',
      shell: false,
    },
  );
  if (r.status !== 0) {
    log.push(`smoke FAILED exit=${r.status}`);
    return { ok: false, skipped: false, log };
  }
  log.push('smoke OK');
  return { ok: true, skipped: false, log };
}

/**
 * Dist check: assets exist + package version; no feature-string markers.
 * @param {string} [distAssetsDir]
 * @returns {{ ok: boolean; missing: string[]; log: string[] }}
 */
export function verifyVendorDist(distAssetsDir = path.join(vendorRoot, 'dist', 'assets')) {
  /** @type {string[]} */
  const log = [];
  /** @type {string[]} */
  const missing = [];
  if (!fs.existsSync(distAssetsDir)) {
    return { ok: false, missing: ['vendor/dist/assets'], log: ['MISSING: vendor/dist/assets'] };
  }
  const files = fs.readdirSync(distAssetsDir);
  const jsFiles = files.filter((name) => name.endsWith('.js'));
  const cssFiles = files.filter((name) => name.endsWith('.css'));
  if (jsFiles.length === 0) {
    missing.push('no JS assets in vendor/dist/assets');
    log.push('MISSING: *.js in vendor/dist/assets');
  } else {
    log.push(`ok: ${jsFiles.length} JS asset(s)`);
  }
  if (cssFiles.length === 0) {
    missing.push('no CSS assets in vendor/dist/assets');
    log.push('MISSING: *.css in vendor/dist/assets');
  } else {
    log.push(`ok: ${cssFiles.length} CSS asset(s)`);
  }

  const distIndex = path.join(path.dirname(distAssetsDir), 'index.html');
  if (!fs.existsSync(distIndex)) {
    missing.push('vendor/dist/index.html');
    log.push('MISSING: vendor/dist/index.html');
  } else {
    assertNoBakedBootstrap(distIndex, 'vendor/dist/index.html', missing, log);
  }

  // Journal root dist (npm run build) must also stay free of baked secrets.
  const journalDistIndex = path.join(journalRoot, 'dist', 'index.html');
  if (fs.existsSync(journalDistIndex)) {
    assertNoBakedBootstrap(journalDistIndex, 'dist/index.html', missing, log);
  }

  const vendorPkgPath = path.join(vendorRoot, 'package.json');
  const rootPkgPath = path.join(journalRoot, 'package.json');
  if (fs.existsSync(vendorPkgPath) && fs.existsSync(rootPkgPath)) {
    const rootVersion = JSON.parse(fs.readFileSync(rootPkgPath, 'utf8')).version;
    const vendorVersion = JSON.parse(fs.readFileSync(vendorPkgPath, 'utf8')).version;
    if (rootVersion !== vendorVersion) {
      missing.push(`dist package version drift (${vendorVersion} ≠ ${rootVersion})`);
      log.push(`MISMATCH: vendor package.json ${vendorVersion}`);
    } else {
      log.push(`ok: dist package version ${vendorVersion}`);
    }
  }

  const bundledCss = cssFiles
    .map((name) => fs.readFileSync(path.join(distAssetsDir, name), 'utf8'))
    .join('\n');
  if (bundledCss.includes('100vh - 6.5rem') || bundledCss.includes('100vh-6.5rem')) {
    missing.push('multi-charts 100vh CSS leak');
    log.push('BAD: CSS still forces multi-charts to 100vh');
  }

  return { ok: missing.length === 0, missing, log };
}

/** @deprecated empty — feature markers replaced by sha256 sync manifest */
export const REQUIRED_VENDOR_FILES = [];
/** @deprecated */
export const REQUIRED_DIST_MARKERS = [];

/** CLI: node scripts/verify-desktop-build.mjs [source|dist|smoke|e2e|all] [--skip-smoke] [--skip-e2e] */
const argv = process.argv.slice(2);
const skipSmoke = argv.includes('--skip-smoke');
const skipE2e = argv.includes('--skip-e2e');
const mode = argv.find((a) => !a.startsWith('-')) ?? 'all';
const isCli = Boolean(process.argv[1]?.replace(/\\/g, '/').endsWith('verify-desktop-build.mjs'));

function runJournalE2e() {
  /** @type {string[]} */
  const log = [];
  if (skipE2e) {
    return { ok: true, skipped: true, log: ['e2e: skipped (--skip-e2e)'] };
  }
  log.push('running npm run e2e (Playwright Chromium, temp TJ_APP_DIR)…');
  const r = spawnSync('npm', ['run', 'e2e'], {
    cwd: journalRoot,
    env: { ...process.env },
    stdio: 'inherit',
    // Windows needs a shell to resolve npm.cmd; exit=null otherwise.
    shell: process.platform === 'win32',
  });
  if (r.error) {
    log.push(`e2e FAILED spawn: ${r.error.message}`);
    return { ok: false, skipped: false, log };
  }
  if (r.status !== 0) {
    log.push(`e2e FAILED exit=${r.status}`);
    return { ok: false, skipped: false, log };
  }
  log.push('e2e OK');
  return { ok: true, skipped: false, log };
}

if (isCli) {
  let failed = false;
  if (mode === 'source' || mode === 'all') {
    const src = verifyVendorSource(vendorRoot, journalRoot, desktopRoot);
    for (const line of src.log) console.log(line);
    if (!src.ok) {
      console.error('\nVendor source incomplete:\n - ' + src.missing.join('\n - '));
      failed = true;
    } else {
      console.log(`\nVendor source OK (${src.filesChecked} files hashed)`);
    }
  }
  if (mode === 'dist' || mode === 'all') {
    const dist = verifyVendorDist();
    for (const line of dist.log) console.log(line);
    if (!dist.ok) {
      console.error('\nVendor dist incomplete:\n - ' + dist.missing.join('\n - '));
      failed = true;
    } else {
      console.log('\nVendor dist OK');
    }
    const packedAsar = path.join(desktopRoot, 'release', 'app.asar');
    if (fs.existsSync(packedAsar)) {
      const asar = verifyAsarDistElectronBundle(packedAsar);
      for (const line of asar.log) console.log(line);
      if (!asar.ok) {
        console.error('\napp.asar dist-electron incomplete:\n - ' + asar.missing.join('\n - '));
        failed = true;
      } else {
        console.log('\napp.asar dist-electron OK');
      }
    }
  }
  if (mode === 'e2e' || mode === 'all') {
    if (failed && mode === 'all') {
      console.error('\nSkipping e2e because earlier verify steps failed');
    } else {
      const e2e = runJournalE2e();
      for (const line of e2e.log) console.log(line);
      if (!e2e.ok) {
        console.error('\nPlaywright e2e FAILED');
        failed = true;
      } else if (!e2e.skipped) {
        console.log('\nPlaywright e2e OK');
      }
    }
  }
  if (mode === 'smoke' || mode === 'all') {
    if (failed) {
      console.error('\nSkipping smoke because source/dist/e2e checks failed');
    } else {
      const smoke = runStagedAsarSmoke({ skip: skipSmoke });
      for (const line of smoke.log) console.log(line);
      if (!smoke.ok) {
        console.error('\nStaged asar smoke FAILED — deploy forbidden');
        failed = true;
      } else if (!smoke.skipped) {
        console.log('\nStaged asar smoke OK');
      }
    }
  }
  if (failed) process.exit(1);
}

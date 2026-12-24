/**
 * Fail if app version drifts across package.json / sources.
 * Source of truth: root package.json `version`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));
}

function fail(msg) {
  console.error(`[check:versions] ${msg}`);
  process.exit(1);
}

const rootPkg = readJson('package.json');
const expected = rootPkg.version;
if (!/^\d+\.\d+\.\d+/.test(expected)) {
  fail(`invalid root version: ${expected}`);
}

const desktopPkg = readJson('desktop/package.json');
if (desktopPkg.version !== expected) {
  fail(`desktop/package.json version ${desktopPkg.version} !== ${expected} (run desktop:sync)`);
}

const vendorPkgPath = path.join(root, 'desktop/vendor/package.json');
if (fs.existsSync(vendorPkgPath)) {
  const vendorPkg = JSON.parse(fs.readFileSync(vendorPkgPath, 'utf8'));
  if (vendorPkg.version !== expected) {
    fail(`desktop/vendor/package.json version ${vendorPkg.version} !== ${expected} (run desktop:sync)`);
  }
}

const appMeta = fs.readFileSync(path.join(root, 'src/appMeta.ts'), 'utf8');
if (/APP_VERSION\s*=\s*['"`]\d+\.\d+\.\d+/.test(appMeta)) {
  fail('src/appMeta.ts must not hardcode APP_VERSION — use __APP_VERSION__');
}

const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
if (/ver\s+\d+\.\d+\.\d+/.test(indexHtml)) {
  fail('index.html must use %VITE_APP_VERSION%, not a hardcoded ver X.Y.Z');
}
if (!indexHtml.includes('%VITE_APP_VERSION%')) {
  fail('index.html missing %VITE_APP_VERSION% placeholder');
}

const repack = fs.readFileSync(path.join(root, 'desktop/scripts/repack-app-asar.mjs'), 'utf8');
if (/version:\s*['"`]\d+\.\d+\.\d+['"`]/.test(repack)) {
  fail('repack-app-asar.mjs must read version from desktop/package.json');
}

for (const locale of ['src/i18n/locales/ru.ts', 'src/i18n/locales/en.ts']) {
  const text = fs.readFileSync(path.join(root, locale), 'utf8');
  if (/subtitle:\s*['"`]ver\s+\d+\.\d+\.\d+/.test(text)) {
    fail(`${locale} must build subtitle from APP_VERSION_LABEL, not a literal`);
  }
}

// No leftover Pro-line app versions (3.x) outside CHANGELOG / lockfiles — only when git repo present.
const gitDir = path.join(root, '.git');
if (fs.existsSync(gitDir)) {
  let grepOut = '';
  try {
    grepOut = execFileSync(
      'git',
      [
        'grep',
        '-nE',
        String.raw`3\.[0-9]+\.[0-9]+`,
        '--',
        '.',
        ':!CHANGELOG.md',
        ':!*lock*',
        ':!node_modules',
        ':!desktop/node_modules',
        ':!desktop/vendor',
      ],
      { cwd: root, encoding: 'utf8' },
    );
  } catch (err) {
    if (err && typeof err === 'object' && 'status' in err && err.status === 1) {
      grepOut = '';
    } else {
      throw err;
    }
  }
  if (grepOut.trim()) {
    fail(`found leftover 3.x version literals outside CHANGELOG/locks:\n${grepOut}`);
  }
}

console.log(`[check:versions] ok — app version ${expected}`);

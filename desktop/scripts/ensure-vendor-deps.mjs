import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const repoRoot = path.resolve(desktopRoot, '..');
export const vendorRoot = path.join(desktopRoot, 'vendor');
export const stampPath = path.join(vendorRoot, 'node_modules', '.tj-vendor-deps.sha256');

export function vendorStamp(vendorPackageJson = path.join(vendorRoot, 'package.json'), rootLock = path.join(repoRoot, 'package-lock.json')) {
  if (!fs.existsSync(vendorPackageJson) || !fs.existsSync(rootLock)) return '';
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(vendorPackageJson));
  hash.update(fs.readFileSync(rootLock));
  return hash.digest('hex');
}

export function decideVendorDepsAction(stampMatches, viteExists) {
  return stampMatches && viteExists ? 'up_to_date' : 'install';
}

export function ensureVendorDeps(options = {}) {
  const vendorPackage = path.join(vendorRoot, 'package.json');
  if (!fs.existsSync(vendorPackage)) {
    throw new Error('[ensure-vendor-deps] vendor/package.json missing — run desktop:sync first');
  }
  const desired = vendorStamp(vendorPackage, path.join(repoRoot, 'package-lock.json'));
  const vitePackage = path.join(vendorRoot, 'node_modules', 'vite', 'package.json');
  const current = fs.existsSync(stampPath) ? fs.readFileSync(stampPath, 'utf8').trim() : '';
  const action = decideVendorDepsAction(desired === current, fs.existsSync(vitePackage));
  if (action === 'up_to_date') return { action, desired };

  fs.copyFileSync(path.join(repoRoot, 'package-lock.json'), path.join(vendorRoot, 'package-lock.json'));
  execFileSync('npm', ['ci', '--no-audit', '--no-fund'], {
    cwd: vendorRoot,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  fs.mkdirSync(path.dirname(stampPath), { recursive: true });
  fs.writeFileSync(stampPath, `${desired}\n`, 'utf8');
  return { action: 'installed', desired };
}

function runEnsureVendorDeps() {
  try {
    const result = ensureVendorDeps();
    console.log(`[ensure-vendor-deps] ${result.action === 'up_to_date' ? 'up to date' : 'installed'}`);
    const require = createRequire(path.join(vendorRoot, 'package.json'));
    const vitePath = require.resolve('vite/package.json');
    const relativeVitePath = path.relative(path.join(vendorRoot, 'node_modules'), vitePath);
    if (relativeVitePath.startsWith('..') || path.isAbsolute(relativeVitePath)) {
      throw new Error('vite resolved outside vendor/node_modules');
    }
    const vite = require('vite/package.json');
    const ts = require('typescript/package.json');
    const pluginPackage = path.join(vendorRoot, 'node_modules', '@vitejs', 'plugin-react', 'package.json');
    const plugin = JSON.parse(fs.readFileSync(pluginPackage, 'utf8'));
    console.log(`[ensure-vendor-deps] vite=${vite.version} typescript=${ts.version} plugin-react=${plugin.version}`);
  } catch (err) {
    const code = err && typeof err === 'object' ? err.code : '';
    const message = code === 'EPERM' || code === 'EBUSY'
      ? `vendor dependencies are locked or access was denied (${code}); close processes using desktop/vendor/node_modules and retry`
      : err instanceof Error ? err.message : String(err);
    console.error(`[ensure-vendor-deps] ${message}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  runEnsureVendorDeps();
}

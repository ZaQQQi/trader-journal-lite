import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vendorRoot = path.join(desktopRoot, 'vendor');

/**
 * P1-3: no code rewriting. Assert vendor sources use env-driven paths
 * (TJ_APP_DIR / TJ_TOKEN_FILE) so desktop does not need fragile patches.
 *
 * @param {string} [root]
 * @returns {{ ok: boolean; error?: string; log: string[] }}
 */
export function assertVendorDesktopReady(root = vendorRoot) {
  /** @type {string[]} */
  const log = [];
  if (!fs.existsSync(root)) {
    return { ok: false, error: `vendor missing: ${root}`, log };
  }

  const appDataPaths = path.join(root, 'server', 'appDataPaths.ts');
  const localApiSecurity = path.join(root, 'server', 'localApiSecurity.ts');

  if (!fs.existsSync(appDataPaths)) {
    return { ok: false, error: 'vendor/server/appDataPaths.ts missing', log };
  }
  if (!fs.existsSync(localApiSecurity)) {
    return { ok: false, error: 'vendor/server/localApiSecurity.ts missing', log };
  }

  const pathsSrc = fs.readFileSync(appDataPaths, 'utf8');
  const securitySrc = fs.readFileSync(localApiSecurity, 'utf8');

  /** @type {string[]} */
  const missing = [];

  for (const needle of [
    'TJ_APP_DIR',
    'TJ_TOKEN_FILE',
    'getApiTokenFilePath',
    'applyDesktopDataEnvDefaults',
    'isDesktopAppDataMode',
  ]) {
    if (!pathsSrc.includes(needle)) {
      missing.push(`appDataPaths.ts must define/use ${needle}`);
    }
  }

  if (!securitySrc.includes('getApiTokenFilePath')) {
    missing.push("localApiSecurity.ts must use getApiTokenFilePath() for TOKEN_FILE");
  }
  if (securitySrc.includes("path.join(DATA_DIR, '.api-token')")) {
    missing.push(
      "localApiSecurity.ts must not hardcode TOKEN_FILE under DATA_DIR (desktop token lives in TJ_APP_DIR)",
    );
  }

  if (missing.length > 0) {
    for (const line of missing) log.push(`ASSERT FAIL: ${line}`);
    return {
      ok: false,
      error: `Desktop vendor asserts failed:\n - ${missing.join('\n - ')}`,
      log,
    };
  }

  log.push('ok: appDataPaths env (TJ_APP_DIR / TJ_TOKEN_FILE)');
  log.push('ok: localApiSecurity TOKEN_FILE via getApiTokenFilePath');
  return { ok: true, log };
}

/** @deprecated name kept for callers — asserts only, does not patch. */
export function patchVendorForDesktop(root = vendorRoot) {
  const result = assertVendorDesktopReady(root);
  for (const line of result.log) console.log(line);
  if (!result.ok) {
    throw new Error(result.error ?? 'Vendor desktop asserts failed');
  }
}

if (process.argv[1] && path.basename(process.argv[1]) === 'patch-vendor-desktop.mjs') {
  patchVendorForDesktop();
}

import { runDesktopVendorSync } from './syncCore.mjs';

const result = runDesktopVendorSync();

for (const line of result.log) {
  console.log(line);
}

if (!result.ok) {
  console.error(result.error ?? 'Sync failed');
  process.exit(1);
}

console.log('\nPreserved in vendor/: node_modules, data (if present)');

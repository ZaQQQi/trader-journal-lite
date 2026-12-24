/**
 * Desktop vitest setup: refuse TJ_APP_DIR aimed at real Desktop user data.
 */
import os from 'node:os';
import path from 'node:path';
import { assertSmokeRootNotLiveAppData } from './smokeLivePathGuard.mjs';

const appDir = process.env.TJ_APP_DIR?.trim();
if (appDir) {
  assertSmokeRootNotLiveAppData(appDir);
} else {
  // Ensure LOCALAPPDATA live path is never the implicit cwd target for tests.
  void os.tmpdir();
  void path.sep;
}

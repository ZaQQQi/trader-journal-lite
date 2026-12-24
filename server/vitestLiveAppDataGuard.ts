/**
 * Vitest setup: refuse TJ_APP_DIR aimed at the real Desktop user data.
 * Tests must use temp dirs / mocks — never %LOCALAPPDATA%\TraderJournal.
 */
import os from 'node:os';
import path from 'node:path';

const appDir = process.env.TJ_APP_DIR?.trim();
if (appDir) {
  const live = path.resolve(
    path.join(process.env.LOCALAPPDATA || process.env.APPDATA || '', 'TraderJournal'),
  );
  const resolved = path.resolve(appDir);
  const liveNorm = live.toLowerCase();
  const resolvedNorm = resolved.toLowerCase();
  if (
    resolvedNorm === liveNorm ||
    resolvedNorm === path.join(liveNorm, 'app-data') ||
    resolvedNorm.startsWith(`${liveNorm}${path.sep}`)
  ) {
    throw new Error(
      `[vitest] Refusing TJ_APP_DIR=${resolved} — equals/inside live Desktop data (${live}). Use os.tmpdir().`,
    );
  }
  const tmp = path.resolve(os.tmpdir()).toLowerCase();
  if (!resolvedNorm.startsWith(tmp) && !resolvedNorm.includes(`${path.sep}tj-`)) {
    // Soft warning path: still throw — tests must stay under tmp.
    throw new Error(
      `[vitest] Refusing TJ_APP_DIR=${resolved} — must be under os.tmpdir() (${os.tmpdir()}).`,
    );
  }
}

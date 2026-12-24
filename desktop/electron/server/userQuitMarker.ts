import fs from 'node:fs';
import path from 'node:path';

export type UserQuitSource = 'tray-exit' | 'close-dialog-quit' | 'close-behavior-quit';

export const USER_QUIT_MARKER_BASENAME = 'user-quit.json';

export function userQuitMarkerPath(appDir: string): string {
  return path.join(appDir, 'observation', 'backup', USER_QUIT_MARKER_BASENAME);
}

export function writeUserQuitMarker(
  appDir: string,
  source: UserQuitSource,
  version: string,
  now = new Date(),
): string {
  const filePath = userQuitMarkerPath(appDir);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify({
    at: now.toISOString(),
    source,
    version,
  }), 'utf8');
  fs.renameSync(tempPath, filePath);
  return filePath;
}

export function clearUserQuitMarkerForOrdinaryStartup(
  appDir: string,
  isOrdinaryStartup: boolean,
): void {
  if (!isOrdinaryStartup) return;
  const filePath = userQuitMarkerPath(appDir);
  try {
    fs.unlinkSync(filePath);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return;
    throw error;
  }
}

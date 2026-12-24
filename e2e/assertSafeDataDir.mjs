/**
 * Fail hard if TJ_APP_DIR / data path points at live user or repo journal data.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const journalRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function norm(p) {
  return path.resolve(p).replaceAll('/', '\\').toLowerCase();
}

export function assertSafeE2eDataDir(appDir) {
  if (!appDir || !String(appDir).trim()) {
    throw new Error('E2E: TJ_APP_DIR must be set to a temporary directory');
  }
  const resolved = path.resolve(appDir);
  const n = norm(resolved);

  const liveApp =
    process.env.LOCALAPPDATA &&
    norm(path.join(process.env.LOCALAPPDATA, 'TraderJournal'));
  const liveAppData =
    process.env.LOCALAPPDATA &&
    norm(path.join(process.env.LOCALAPPDATA, 'TraderJournal', 'app-data'));
  const repoData = norm(path.join(journalRoot, 'data'));
  const bekap = norm('D:\\Progect\\BekapDeskopWeb');

  if (liveApp && (n === liveApp || n.startsWith(liveApp + '\\'))) {
    throw new Error(`E2E refused live TraderJournal path: ${resolved}`);
  }
  if (liveAppData && (n === liveAppData || n.startsWith(liveAppData + '\\'))) {
    throw new Error(`E2E refused live app-data path: ${resolved}`);
  }
  if (n === repoData || n.startsWith(repoData + '\\')) {
    throw new Error(`E2E refused repo data/ path: ${resolved}`);
  }
  if (n === bekap || n.startsWith(bekap + '\\')) {
    throw new Error(`E2E refused BekapDeskopWeb path: ${resolved}`);
  }

  const tmpRoot = norm(os.tmpdir());
  if (!n.startsWith(tmpRoot + '\\') && !n.startsWith(tmpRoot + '/')) {
    // Allow CI custom temp roots under the e2e folder inside tmp only.
    if (!n.includes('\\tj-e2e-') && !n.includes('/tj-e2e-')) {
      throw new Error(`E2E data dir must be under os.tmpdir(): ${resolved}`);
    }
  }

  fs.mkdirSync(resolved, { recursive: true });
  return resolved;
}

export function assertForbiddenPorts(port) {
  const n = Number(port);
  if (n === 5173 || n === 5175) {
    throw new Error(`E2E must not use port ${n} (reserved for live WEB/Desktop)`);
  }
}

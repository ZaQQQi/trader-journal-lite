import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import { getLogsDir } from './desktopStorage.ts';
import {
  buildLifecycleRecord,
  hasCleanExitForPid,
  shouldWriteMainAlive,
} from './mainLifecycleLogCore.ts';

export const MAIN_LIFECYCLE_BASENAME = 'main-lifecycle.log';
export const MAIN_LIFECYCLE_MAX_BYTES = 512 * 1024;
export const MAIN_LIFECYCLE_MAX_FILES = 3;
export const MAIN_ALIVE_BASENAME = 'main-alive.json';

export type LifecycleFields = Record<string, string | number | boolean | null>;

export { shouldWriteMainAlive };

function truncate(value: unknown): string {
  return String(value ?? '').replace(/[\r\n]+/g, ' ').slice(0, 200);
}

export function sanitizeLifecycleFields(fields: LifecycleFields): LifecycleFields {
  const out: LifecycleFields = {};
  for (const [key, value] of Object.entries(fields)) {
    if (typeof value === 'string') out[key] = truncate(value);
    else if (typeof value === 'number' && Number.isFinite(value)) out[key] = value;
    else if (typeof value === 'boolean') out[key] = value;
    else if (value === null) out[key] = null;
  }
  return out;
}

export function rotateMainLifecycleLog(
  logsDir: string,
  maxBytes = MAIN_LIFECYCLE_MAX_BYTES,
  maxFiles = MAIN_LIFECYCLE_MAX_FILES,
): void {
  const live = path.join(logsDir, MAIN_LIFECYCLE_BASENAME);
  let size = 0;
  try {
    size = fs.statSync(live).size;
  } catch {
    return;
  }
  if (size < maxBytes) return;

  try {
    const oldest = path.join(logsDir, `${MAIN_LIFECYCLE_BASENAME}.${maxFiles}`);
    if (fs.existsSync(oldest)) fs.unlinkSync(oldest);
    for (let i = maxFiles - 1; i >= 1; i -= 1) {
      const from = path.join(logsDir, `${MAIN_LIFECYCLE_BASENAME}.${i}`);
      const to = path.join(logsDir, `${MAIN_LIFECYCLE_BASENAME}.${i + 1}`);
      if (fs.existsSync(from)) fs.renameSync(from, to);
    }
    fs.renameSync(live, path.join(logsDir, `${MAIN_LIFECYCLE_BASENAME}.1`));
  } catch {
    /* best-effort rotation */
  }
}

export function mainLifecyclePath(logsDir: string = getLogsDir()): string {
  return path.join(logsDir, MAIN_LIFECYCLE_BASENAME);
}

export function logMainLifecycle(
  event: string,
  fields: LifecycleFields = {},
  logsDir = getLogsDir(),
): string {
  try {
    fs.mkdirSync(logsDir, { recursive: true });
    rotateMainLifecycleLog(logsDir);
    const line = buildLifecycleRecord(fields, {
      ts: new Date().toISOString(),
      pid: process.pid,
      version: app.getVersion(),
      event,
    });
    const filePath = path.join(logsDir, MAIN_LIFECYCLE_BASENAME);
    fs.appendFileSync(filePath, `${JSON.stringify(line)}\n`, 'utf8');
    return filePath;
  } catch {
    return '';
  }
}

export function writeMainAlive(
  quitSource: string | null = null,
  logsDir = getLogsDir(),
): void {
  try {
    fs.mkdirSync(logsDir, { recursive: true });
    const filePath = path.join(logsDir, MAIN_ALIVE_BASENAME);
    const tmp = `${filePath}.${process.pid}.tmp`;
    const data = {
      pid: process.pid,
      version: app.getVersion(),
      ts: new Date().toISOString(),
      quitSource,
    };
    fs.writeFileSync(tmp, JSON.stringify(data), 'utf8');
    fs.renameSync(tmp, filePath);
  } catch {
    /* lifecycle logging must never break the app */
  }
}

export function detectPreviousRunUnclean(logsDir = getLogsDir(), nowMs = Date.now()): void {
  try {
    const filePath = path.join(logsDir, MAIN_ALIVE_BASENAME);
    if (!fs.existsSync(filePath)) return;
    const previous = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
      pid?: number;
      version?: string;
      ts?: string;
      quitSource?: string | null;
    };
    if (!previous.pid || previous.pid === process.pid) return;
    if (previous.quitSource) return;

    const lifecyclePath = path.join(logsDir, MAIN_LIFECYCLE_BASENAME);
    let cleanExitSeen = false;
    if (fs.existsSync(lifecyclePath)) {
      const lines = fs.readFileSync(lifecyclePath, 'utf8').split(/\r?\n/).slice(-200);
      cleanExitSeen = hasCleanExitForPid(lines, previous.pid);
    }
    if (!cleanExitSeen) {
      logMainLifecycle('previous-run-unclean', {
        prevPid: previous.pid,
        lastAliveAt: truncate(previous.ts),
        version: truncate(previous.version),
      }, logsDir);
    }
  } catch {
    /* ignore detector failures */
  }
}

export function truncateLifecycleText(value: unknown): string {
  return truncate(value);
}

import fs from 'node:fs';
import path from 'node:path';
import { getLogsDir } from './desktopStorage.ts';

export const CRASH_LOG_BASENAME = 'main.log';
export const CRASH_LOG_MAX_BYTES = 1 * 1024 * 1024;
export const CRASH_LOG_MAX_FILES = 5;

export function crashLogPath(logsDir = getLogsDir()): string {
  return path.join(logsDir, CRASH_LOG_BASENAME);
}

function rotatedPath(logsDir: string, index: number): string {
  return path.join(logsDir, `${CRASH_LOG_BASENAME}.${index}`);
}

/** Rotate main.log → main.log.1 … keep at most CRASH_LOG_MAX_FILES files. */
export function rotateCrashLogsIfNeeded(
  logsDir = getLogsDir(),
  maxBytes = CRASH_LOG_MAX_BYTES,
): void {
  const live = path.join(logsDir, CRASH_LOG_BASENAME);
  if (!fs.existsSync(live)) return;
  let size = 0;
  try {
    size = fs.statSync(live).size;
  } catch {
    return;
  }
  if (size < maxBytes) return;

  const oldest = rotatedPath(logsDir, CRASH_LOG_MAX_FILES - 1);
  try {
    if (fs.existsSync(oldest)) fs.unlinkSync(oldest);
  } catch {
    /* ignore */
  }
  for (let i = CRASH_LOG_MAX_FILES - 2; i >= 1; i -= 1) {
    const from = rotatedPath(logsDir, i);
    const to = rotatedPath(logsDir, i + 1);
    if (!fs.existsSync(from)) continue;
    try {
      fs.renameSync(from, to);
    } catch {
      /* ignore */
    }
  }
  try {
    fs.renameSync(live, rotatedPath(logsDir, 1));
  } catch {
    /* ignore */
  }
}

export function formatCrashLogLine(kind: string, error: unknown): string {
  const ts = new Date().toISOString();
  let detail: string;
  if (error instanceof Error) {
    detail = `${error.name}: ${error.message}${error.stack ? `\n${error.stack}` : ''}`;
  } else if (typeof error === 'string') {
    detail = error;
  } else {
    try {
      detail = JSON.stringify(error);
    } catch {
      detail = String(error);
    }
  }
  return `[${ts}] ${kind}\n${detail}\n\n`;
}

export function appendCrashLog(
  kind: string,
  error: unknown,
  logsDir = getLogsDir(),
): string {
  fs.mkdirSync(logsDir, { recursive: true });
  rotateCrashLogsIfNeeded(logsDir);
  const filePath = path.join(logsDir, CRASH_LOG_BASENAME);
  fs.appendFileSync(filePath, formatCrashLogLine(kind, error), 'utf8');
  return filePath;
}

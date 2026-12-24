import fs from 'node:fs';
import path from 'node:path';

export type LifecycleFields = Record<string, string | number | boolean | null>;

export function shouldWriteMainAlive(
  observationBackupRequest: unknown,
  gotSingleInstanceLock: boolean,
): boolean {
  return !observationBackupRequest && gotSingleInstanceLock;
}

export function buildLifecycleRecord(
  fields: LifecycleFields,
  system: { ts: string; pid: number; version: string; event: string },
): LifecycleFields {
  const cleanFields = sanitizeLifecycleFields(fields);
  for (const key of ['ts', 'pid', 'version', 'event']) delete cleanFields[key];
  return { ...cleanFields, ...system };
}

export function hasCleanExitForPid(lines: string[], pid: number): boolean {
  return lines.some((line) => {
    try {
      const row = JSON.parse(line) as { pid?: number; event?: string };
      return row.pid === pid && (row.event === 'process-exit' || row.event === 'quit');
    } catch {
      return false;
    }
  });
}

export function sanitizeLifecycleFields(fields: LifecycleFields): LifecycleFields {
  const out: LifecycleFields = {};
  for (const [key, value] of Object.entries(fields)) {
    if (typeof value === 'string') out[key] = value.replace(/[\r\n]+/g, ' ').slice(0, 200);
    else if (typeof value === 'number' && Number.isFinite(value)) out[key] = value;
    else if (typeof value === 'boolean') out[key] = value;
    else if (value === null) out[key] = null;
  }
  return out;
}

export function rotateLifecycleFile(
  logsDir: string,
  basename: string,
  maxBytes: number,
  maxFiles: number,
): void {
  const live = path.join(logsDir, basename);
  let size = 0;
  try {
    size = fs.statSync(live).size;
  } catch {
    return;
  }
  if (size < maxBytes) return;
  try {
    const oldest = path.join(logsDir, `${basename}.${maxFiles}`);
    if (fs.existsSync(oldest)) fs.unlinkSync(oldest);
    for (let i = maxFiles - 1; i >= 1; i -= 1) {
      const from = path.join(logsDir, `${basename}.${i}`);
      const to = path.join(logsDir, `${basename}.${i + 1}`);
      if (fs.existsSync(from)) fs.renameSync(from, to);
    }
    fs.renameSync(live, path.join(logsDir, `${basename}.1`));
  } catch {
    /* best-effort */
  }
}

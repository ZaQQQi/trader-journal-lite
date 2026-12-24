import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/** Number of rolling generations kept beside the live file (`path.bak1` … `path.bakN`). */
export const GENERATION_BACKUP_COUNT = 3;

export function generationBackupPath(filePath: string, generation: number): string {
  if (generation < 1 || generation > GENERATION_BACKUP_COUNT) {
    throw new Error(`backup generation must be 1..${GENERATION_BACKUP_COUNT}`);
  }
  return `${filePath}.bak${generation}`;
}

function unlinkQuiet(filePath: string): void {
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    /* ignore */
  }
}

/**
 * Shift `.bak1`→`.bak2`→`.bak3`, then copy the live file to `.bak1`.
 * Keeps the live path in place so a failed replace cannot orphan data.
 * Call only when `filePath` already exists.
 */
export function rotateGenerationBackups(filePath: string): void {
  const oldest = generationBackupPath(filePath, GENERATION_BACKUP_COUNT);
  unlinkQuiet(oldest);
  for (let gen = GENERATION_BACKUP_COUNT - 1; gen >= 1; gen -= 1) {
    const from = generationBackupPath(filePath, gen);
    const to = generationBackupPath(filePath, gen + 1);
    if (!fs.existsSync(from)) continue;
    try {
      fs.renameSync(from, to);
    } catch {
      try {
        fs.copyFileSync(from, to);
        unlinkQuiet(from);
      } catch {
        /* ignore */
      }
    }
  }
  fs.copyFileSync(filePath, generationBackupPath(filePath, 1));
}

/**
 * Write user data safely: temp file + fsync + rename.
 * Before replacing an existing file, keep up to three generations (`.bak1`…`.bak3`).
 */
export function writeFileAtomic(filePath: string, data: string | Buffer): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpName = `${path.basename(filePath)}.tmp-${process.pid}-${crypto.randomBytes(6).toString('hex')}`;
  const tmpPath = path.join(dir, tmpName);

  const fd = fs.openSync(tmpPath, 'w');
  try {
    fs.writeFileSync(fd, data);
    fs.fsyncSync(fd);
  } catch (err) {
    try {
      fs.closeSync(fd);
    } catch {
      /* ignore */
    }
    unlinkQuiet(tmpPath);
    throw err;
  }
  fs.closeSync(fd);

  try {
    if (fs.existsSync(filePath)) {
      rotateGenerationBackups(filePath);
    }
    replacePrimaryFromTemp(filePath, tmpPath);
  } catch (err) {
    unlinkQuiet(tmpPath);
    // Last resort: if primary vanished but bak1 exists, copy it back.
    restorePrimaryFromBak1IfMissing(filePath);
    throw err;
  }
}

/**
 * Move tmp → primary. On Windows, rename cannot overwrite: move primary aside,
 * then promote tmp. If promotion fails, always put primary back so the live
 * path is never left missing (only .bak* remaining).
 */
function replacePrimaryFromTemp(filePath: string, tmpPath: string): void {
  try {
    fs.renameSync(tmpPath, filePath);
    return;
  } catch (renameErr) {
    if (!fs.existsSync(filePath)) throw renameErr;
  }

  const aside = `${filePath}.replace-aside-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
  fs.renameSync(filePath, aside);

  try {
    fs.renameSync(tmpPath, filePath);
    unlinkQuiet(aside);
  } catch (secondErr) {
    try {
      if (!fs.existsSync(filePath) && fs.existsSync(aside)) {
        fs.renameSync(aside, filePath);
      }
    } catch {
      /* keep secondErr; outer catch may restore from bak1 */
    }
    // Never delete aside while primary is still missing — that was the orphan bug.
    if (fs.existsSync(filePath)) unlinkQuiet(aside);
    throw secondErr;
  }
}

function restorePrimaryFromBak1IfMissing(filePath: string): void {
  if (fs.existsSync(filePath)) return;
  const bak1 = generationBackupPath(filePath, 1);
  if (!fs.existsSync(bak1)) return;
  try {
    fs.copyFileSync(bak1, filePath);
    console.warn(
      `[atomicFile] restored missing ${path.basename(filePath)} from ${path.basename(bak1)} after failed write`,
    );
  } catch {
    /* ignore */
  }
}

export type TextFileSource = 'primary' | 'bak1' | 'bak2' | 'bak3';

export type TextFileReadResult = {
  raw: string;
  source: TextFileSource;
  sourcePath: string;
};

function sourceLabel(filePath: string, candidate: string): TextFileSource {
  if (candidate === filePath) return 'primary';
  for (let gen = 1; gen <= GENERATION_BACKUP_COUNT; gen += 1) {
    if (candidate === generationBackupPath(filePath, gen)) {
      return `bak${gen}` as TextFileSource;
    }
  }
  return 'primary';
}

/**
 * Read UTF-8 text; if primary is missing/unreadable, try `.bak1`…`.bak3`.
 * When recovering from a backup, restore the primary path so later open()/sync
 * callers do not see ENOENT (smoke flake / missing telegram-bots.json).
 */
export function readTextFileWithBackup(filePath: string): TextFileReadResult | null {
  const candidates = [
    filePath,
    ...Array.from({ length: GENERATION_BACKUP_COUNT }, (_, i) =>
      generationBackupPath(filePath, i + 1),
    ),
  ];
  for (const candidate of candidates) {
    try {
      if (!fs.existsSync(candidate)) continue;
      const raw = fs.readFileSync(candidate, 'utf8');
      const source = sourceLabel(filePath, candidate);
      if (source !== 'primary') {
        try {
          if (!fs.existsSync(filePath)) {
            fs.copyFileSync(candidate, filePath);
            console.warn(
              `[atomicFile] restored missing ${path.basename(filePath)} from ${path.basename(candidate)}`,
            );
          } else {
            console.warn(
              `[atomicFile] recovered corrupt ${path.basename(filePath)} from ${path.basename(candidate)} (primary left in place)`,
            );
          }
        } catch {
          console.warn(
            `[atomicFile] recovered ${path.basename(filePath)} from ${path.basename(candidate)} (could not restore primary)`,
          );
        }
      }
      return { raw, source, sourcePath: candidate };
    } catch {
      /* try next */
    }
  }
  return null;
}

/**
 * Parse JSON from primary or generation backups. Invalid JSON on primary falls through to bak.
 * Restores primary from bak when the live path is missing.
 */
export function readJsonFileWithBackup(filePath: string): {
  value: unknown;
  raw: string;
  source: TextFileSource;
} | null {
  const candidates = [
    filePath,
    ...Array.from({ length: GENERATION_BACKUP_COUNT }, (_, i) =>
      generationBackupPath(filePath, i + 1),
    ),
  ];
  for (const candidate of candidates) {
    try {
      if (!fs.existsSync(candidate)) continue;
      const raw = fs.readFileSync(candidate, 'utf8');
      const value = JSON.parse(raw) as unknown;
      const source = sourceLabel(filePath, candidate);
      if (source !== 'primary') {
        try {
          if (!fs.existsSync(filePath)) {
            fs.copyFileSync(candidate, filePath);
            console.warn(
              `[atomicFile] restored missing ${path.basename(filePath)} from ${path.basename(candidate)}`,
            );
          } else {
            console.warn(
              `[atomicFile] recovered corrupt JSON ${path.basename(filePath)} from ${path.basename(candidate)} (primary left in place)`,
            );
          }
        } catch {
          console.warn(
            `[atomicFile] recovered JSON ${path.basename(filePath)} from ${path.basename(candidate)} (could not restore primary)`,
          );
        }
      }
      return { value, raw, source };
    } catch {
      /* try next generation */
    }
  }
  return null;
}

/** Copy `.bak1`… onto missing primary files under a data directory (smoke after robocopy). */
export function repairMissingPrimariesFromBackups(dir: string): string[] {
  const restored: string[] = [];
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return restored;
  const names = new Set(fs.readdirSync(dir));
  for (const name of names) {
    const bakMatch = name.match(/^(.*)\.bak([123])$/);
    if (!bakMatch) continue;
    const primaryName = bakMatch[1]!;
    const primaryPath = path.join(dir, primaryName);
    if (fs.existsSync(primaryPath)) continue;
    // Prefer lowest generation that exists (.bak1 first).
    let chosen: string | null = null;
    for (let gen = 1; gen <= GENERATION_BACKUP_COUNT; gen += 1) {
      const bak = path.join(dir, `${primaryName}.bak${gen}`);
      if (fs.existsSync(bak)) {
        chosen = bak;
        break;
      }
    }
    if (!chosen) continue;
    try {
      fs.copyFileSync(chosen, primaryPath);
      restored.push(primaryName);
    } catch {
      /* ignore */
    }
  }
  return restored;
}

/** True when parsed JSON is `[]` or `{}` (no own keys). */
export function isEmptyJsonValue(value: unknown): boolean {
  if (Array.isArray(value)) return value.length === 0;
  if (value && typeof value === 'object') return Object.keys(value as object).length === 0;
  return false;
}

/** Existing on-disk file has non-whitespace content. */
export function fileHasNonEmptyContent(filePath: string): boolean {
  try {
    if (!fs.existsSync(filePath)) return false;
    const raw = fs.readFileSync(filePath, 'utf8');
    return raw.trim().length > 0;
  } catch {
    return false;
  }
}

/** @vitest-environment node */
import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  GENERATION_BACKUP_COUNT,
  generationBackupPath,
  readJsonFileWithBackup,
  writeFileAtomic,
} from './atomicFile.ts';

function makeTempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'atomic-file-'));
}

describe('writeFileAtomic', () => {
  let dir: string;

  afterEach(() => {
    vi.restoreAllMocks();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps the original when rename fails after tmp write', () => {
    dir = makeTempDir();
    const filePath = path.join(dir, 'trades.json');
    fs.writeFileSync(filePath, '["original"]', 'utf8');

    const realRename = fs.renameSync.bind(fs);
    vi.spyOn(fs, 'renameSync').mockImplementation(((from: fs.PathLike, to: fs.PathLike) => {
      const fromStr = String(from);
      const toStr = String(to);
      if (toStr === filePath && fromStr.includes('.tmp-')) {
        throw new Error('simulated crash between tmp and rename');
      }
      return realRename(from, to);
    }) as typeof fs.renameSync);

    expect(() => writeFileAtomic(filePath, '["new"]')).toThrow(/simulated crash/);
    // Primary must never be left missing — only .bak* was the telegram-bots orphan bug.
    expect(fs.existsSync(filePath)).toBe(true);
    expect(fs.readFileSync(filePath, 'utf8')).toBe('["original"]');
    expect(fs.readFileSync(generationBackupPath(filePath, 1), 'utf8')).toBe('["original"]');
    const recovered = readJsonFileWithBackup(filePath);
    expect(recovered?.value).toEqual(['original']);
    expect(fs.readdirSync(dir).some((n) => n.includes('.tmp-'))).toBe(false);
  });

  it('restores primary from bak1 if aside restore also fails', () => {
    dir = makeTempDir();
    const filePath = path.join(dir, 'telegram-bots.json');
    fs.writeFileSync(filePath, '["live"]', 'utf8');

    const realRename = fs.renameSync.bind(fs);
    let tmpPromotes = 0;
    vi.spyOn(fs, 'renameSync').mockImplementation(((from: fs.PathLike, to: fs.PathLike) => {
      const fromStr = String(from);
      const toStr = String(to);
      if (toStr === filePath && fromStr.includes('.tmp-')) {
        tmpPromotes += 1;
        throw new Error('tmp promote failed');
      }
      // Simulate aside→primary restore failing after primary was moved aside.
      if (fromStr.includes('.replace-aside-') && toStr === filePath) {
        throw new Error('aside restore failed');
      }
      return realRename(from, to);
    }) as typeof fs.renameSync);

    expect(() => writeFileAtomic(filePath, '["new"]')).toThrow(/tmp promote failed/);
    expect(tmpPromotes).toBeGreaterThanOrEqual(1);
    expect(fs.existsSync(filePath)).toBe(true);
    expect(fs.readFileSync(filePath, 'utf8')).toBe('["live"]');
  });

  it('restores missing primary when reading from bak', () => {
    dir = makeTempDir();
    const filePath = path.join(dir, 'telegram-bots.json');
    fs.writeFileSync(generationBackupPath(filePath, 1), '["from-bak"]', 'utf8');
    expect(fs.existsSync(filePath)).toBe(false);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const result = readJsonFileWithBackup(filePath);
    expect(result?.value).toEqual(['from-bak']);
    expect(fs.readFileSync(filePath, 'utf8')).toBe('["from-bak"]');
    expect(warn).toHaveBeenCalled();
  });

  it('rotates three generations of backups', () => {
    dir = makeTempDir();
    const filePath = path.join(dir, 'data.json');
    writeFileAtomic(filePath, '"v1"');
    writeFileAtomic(filePath, '"v2"');
    writeFileAtomic(filePath, '"v3"');
    writeFileAtomic(filePath, '"v4"');

    expect(fs.readFileSync(filePath, 'utf8')).toBe('"v4"');
    expect(fs.readFileSync(generationBackupPath(filePath, 1), 'utf8')).toBe('"v3"');
    expect(fs.readFileSync(generationBackupPath(filePath, 2), 'utf8')).toBe('"v2"');
    expect(fs.readFileSync(generationBackupPath(filePath, 3), 'utf8')).toBe('"v1"');
    expect(GENERATION_BACKUP_COUNT).toBe(3);

    writeFileAtomic(filePath, '"v5"');
    expect(fs.readFileSync(generationBackupPath(filePath, 1), 'utf8')).toBe('"v4"');
    expect(fs.readFileSync(generationBackupPath(filePath, 3), 'utf8')).toBe('"v2"');
    expect(fs.existsSync(path.join(dir, 'data.json.bak4'))).toBe(false);
  });

  it('reads valid JSON from .bak when primary is corrupt', () => {
    dir = makeTempDir();
    const filePath = path.join(dir, 'broken.json');
    fs.writeFileSync(filePath, '{not-json', 'utf8');
    fs.writeFileSync(generationBackupPath(filePath, 1), '["from-bak1"]', 'utf8');

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const result = readJsonFileWithBackup(filePath);
    expect(result).not.toBeNull();
    expect(result!.source).toBe('bak1');
    expect(result!.value).toEqual(['from-bak1']);
    expect(fs.readFileSync(filePath, 'utf8')).toBe('{not-json');
    expect(warn).toHaveBeenCalled();
  });
});

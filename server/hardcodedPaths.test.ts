/** @vitest-environment node */
/**
 * Guard: no machine-specific absolute paths (E:\Project, D:\Progect, C:\Users\...)
 * in application sources. Env templates like %LOCALAPPDATA%\TraderJournal\... are OK.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SCAN_GLOBS = ['src', 'server', 'electron', 'scripts', 'desktop/electron'];
const EXT_RE = /\.(ts|tsx|js|jsx|ps1|bat|html)$/i;

/** Drive-letter absolute paths that look like project/user roots (not http:// or file:// URL hosts alone). */
const HARDCODED_ABS =
  /(?:^|[^a-zA-Z0-9])(?:[A-Za-z]:[\\/](?:Progect|Project|Users|Users\\[^\\\s"']+|Desktop ver)[\\/][^"'`\s]*)/;

const LEGACY_LITERALS = [
  'E:\\ExampleBackup\\RezervCopy',
  'E:/ExampleBackup/RezervCopy',
  'D:\\ExampleProject\\BackupAll',
  'D:/ExampleProject/OtherApp/desktop/vendor/dist',
  'D:\\ExampleProject\\Desktop ver\\',
];

function walk(dir: string, out: string[]): void {
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name === 'vendor' || name === 'release') {
      continue;
    }
    const full = path.join(dir, name);
    let stat: fs.Stats;
    try {
      stat = fs.statSync(full);
    } catch {
      continue;
    }
    if (stat.isDirectory()) walk(full, out);
    else if (EXT_RE.test(name)) out.push(full);
  }
}

describe('no hardcoded absolute project paths', () => {
  it('src/server/electron/scripts/desktop/electron have no drive-letter project paths', () => {
    const files: string[] = [];
    for (const rel of SCAN_GLOBS) walk(path.join(ROOT, rel), files);

    const offenders: string[] = [];
    for (const file of files) {
      // Allow this test file to mention patterns as documentation.
      if (file.replace(/\\/g, '/').endsWith('/server/hardcodedPaths.test.ts')) continue;
      const text = fs.readFileSync(file, 'utf8');
      for (const lit of LEGACY_LITERALS) {
        if (text.includes(lit)) {
          offenders.push(`${path.relative(ROOT, file)}: literal ${lit}`);
        }
      }
      if (HARDCODED_ABS.test(text)) {
        const m = text.match(HARDCODED_ABS);
        offenders.push(`${path.relative(ROOT, file)}: ${m?.[0]?.trim() ?? 'match'}`);
      }
    }

    expect(offenders, offenders.join('\n')).toEqual([]);
  });
});

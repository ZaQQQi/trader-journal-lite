import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function sourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const file = path.join(directory, name);
    if (statSync(file).isDirectory()) return sourceFiles(file);
    return file.endsWith('.ts') && !file.endsWith('.d.ts') ? [file] : [];
  });
}

describe('Node strip-types compatibility', () => {
  it('does not use TypeScript parameter properties in runtime-loaded server or script files', () => {
    const parameterProperty = new RegExp(
      'constructor\\s*\\(([^)]*\\b(?:public|private|protected|readonly)\\s+[A-Za-z_$][\\w$]*)',
    );
    const roots = [path.join(repositoryRoot, 'server'), path.join(repositoryRoot, 'scripts')];
    const matches = roots
      .flatMap(sourceFiles)
      .flatMap((file) => {
        const source = readFileSync(file, 'utf8');
        return parameterProperty.test(source) ? [path.relative(repositoryRoot, file)] : [];
      });

    expect(matches).toEqual([]);
  });
});

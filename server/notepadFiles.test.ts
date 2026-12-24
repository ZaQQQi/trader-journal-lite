/** @vitest-environment node */
import { describe, expect, it } from 'vitest';
import { contentDispositionHeader } from './notepadFiles.ts';

describe('contentDispositionHeader', () => {
  it('encodes cyrillic screenshot names without raw unicode', () => {
    const header = contentDispositionHeader('Снимок экрана 2026-09-13 190614.png');
    expect(header).not.toMatch(/[^\x20-\x7E]/);
    expect(header).toContain("filename*=UTF-8''");
    expect(header).toContain('inline;');
  });

  it('strips quotes and control chars from fallback', () => {
    const header = contentDispositionHeader('a"b\nc.png');
    expect(header).not.toContain('\n');
    expect(header).toMatch(/filename="[^"]+"/);
  });
});

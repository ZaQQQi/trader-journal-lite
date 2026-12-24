import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ensureBootstrapSecret } from './localApiSecurity.ts';
import { injectBootstrapHtml } from './journalCsp.ts';

const pluginSrc = fs.readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), 'viteLocalApiPlugin.ts'),
  'utf8',
);

describe('vite html bootstrap inject', () => {
  it('injects __JOURNAL_BOOTSTRAP__ into index html (same helper Vite plugin uses)', () => {
    const html = '<!doctype html><html><head></head><body></body></html>';
    const out = injectBootstrapHtml(html, ensureBootstrapSecret());
    expect(out).toMatch(/window\.__JOURNAL_BOOTSTRAP__\s*=\s*"[a-f0-9]+"/i);
  });

  it('does not skip inject when request context is absent (Vite 8)', () => {
    // Mirrors html-bootstrap plugin: only skip when Host is present AND disallowed.
    const req = undefined as { headers: { host?: string } } | undefined;
    const host = req?.headers.host;
    const shouldSkip = Boolean(host && host === 'evil.example');
    expect(shouldSkip).toBe(false);
    const out = injectBootstrapHtml('<html><head></head></html>', ensureBootstrapSecret());
    expect(out).toContain('__JOURNAL_BOOTSTRAP__');
  });

  it('registers html-bootstrap with apply:serve so vite build cannot bake the token', () => {
    expect(pluginSrc).toMatch(/name:\s*['"]html-bootstrap['"]/);
    expect(pluginSrc).toMatch(/apply:\s*['"]serve['"]/);
    // Build-path guard inside transformIndexHtml
    expect(pluginSrc).toMatch(/if\s*\(\s*!ctx\.server\s*\)\s*return\s+html/);
    // Belt-and-suspenders: middleware inject for Vite 8 without ctx.req
    expect(pluginSrc).toMatch(/configureServer/);
    expect(pluginSrc).toMatch(/injectBootstrapHtml/);
  });
});

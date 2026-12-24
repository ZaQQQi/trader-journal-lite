/** @vitest-environment node */
import { describe, expect, it } from 'vitest';
import {
  applyNonceToInlineScripts,
  buildContentSecurityPolicy,
  createScriptNonce,
  injectBootstrapHtml,
  scriptSrcContainsUnsafeInline,
} from './journalCsp.ts';

const SAMPLE_HTML = `<!doctype html><html><head></head><body>
<script type="module" src="/assets/index.js"></script>
<script>
  window.setTimeout(function () {}, 10000);
</script>
</body></html>`;

describe('production CSP script nonce', () => {
  it('prod CSP has nonce- and no unsafe-inline in script-src; nonce matches HTML', () => {
    const nonce = createScriptNonce();
    const bootstrap = 'test-bootstrap-secret';
    const html = injectBootstrapHtml(SAMPLE_HTML, bootstrap, { nonce });
    const csp = buildContentSecurityPolicy(5179, {
      scriptNonce: nonce,
      allowUnsafeInlineScripts: false,
    });

    expect(csp).toContain(`'nonce-${nonce}'`);
    expect(scriptSrcContainsUnsafeInline(csp)).toBe(false);
    expect(csp).toMatch(/script-src[^;]*'nonce-/);
    // style-src may still use unsafe-inline (React/Tailwind) — that is intentional.
    expect(csp).toMatch(/style-src[^;]*'unsafe-inline'/);

    expect(html).toContain(`nonce="${nonce}"`);
    expect(html).toContain(`window.__JOURNAL_BOOTSTRAP__=${JSON.stringify(bootstrap)}`);

    const inlineOpenTags = [...html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>/gi)];
    expect(inlineOpenTags.length).toBeGreaterThanOrEqual(2);
    for (const match of inlineOpenTags) {
      expect(match[0]).toContain(`nonce="${nonce}"`);
    }

    // External module script keeps src and needs no nonce attribute.
    expect(html).toMatch(/<script type="module" src="\/assets\/index\.js">/);
  });

  it('dev mode may keep unsafe-inline without a nonce', () => {
    const csp = buildContentSecurityPolicy(5173, { allowUnsafeInlineScripts: true });
    expect(scriptSrcContainsUnsafeInline(csp)).toBe(true);
    expect(csp).not.toMatch(/script-src[^;]*'nonce-/);
  });

  it('applyNonceToInlineScripts is idempotent for the same nonce', () => {
    const nonce = createScriptNonce();
    const once = applyNonceToInlineScripts(SAMPLE_HTML, nonce);
    const twice = applyNonceToInlineScripts(once, nonce);
    expect(twice).toBe(once);
  });
});

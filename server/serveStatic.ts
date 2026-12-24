import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  applySecurityHeaders,
  assertAllowedHost,
  ensureBootstrapSecret,
  getJournalListenPort,
  isAllowedHost,
} from './localApiSecurity.ts';
import { createScriptNonce, injectBootstrapHtml } from './journalCsp.ts';
import { resolveSafePathUnderRoot, tryDecodeURIComponent } from './staticPathSafety.ts';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

/** Paths that must never be served from a production dist server. */
export function isBlockedDevAssetPath(pathname: string): boolean {
  const p = pathname.toLowerCase();
  if (p === '/@vite' || p.startsWith('/@vite/') || p.startsWith('/@fs/') || p.startsWith('/@id/')) {
    return true;
  }
  if (p === '/src' || p.startsWith('/src/')) return true;
  if (p.endsWith('.map')) return true;
  if (p.includes('/node_modules/')) return true;
  return false;
}

/** Prepare production HTML: bootstrap + nonce on every inline script; CSP without unsafe-inline. */
export function prepareProdHtml(html: string, bootstrap: string, nonce: string): string {
  return injectBootstrapHtml(html, bootstrap, { nonce });
}

export function resolveDistSafePath(root: string, urlPath: string): string | null {
  return resolveSafePathUnderRoot(root, urlPath);
}

export type DistStaticHandlerOptions = {
  /** When true (default), reject Vite/HMR and /src paths with 404. */
  blockDevAssets?: boolean;
};

export function createDistStaticHandler(
  distDir: string,
  bootstrap: string,
  options: DistStaticHandlerOptions = {},
): (req: IncomingMessage, res: ServerResponse) => boolean {
  const root = path.resolve(distDir);
  const indexPath = path.join(root, 'index.html');
  const blockDevAssets = options.blockDevAssets !== false;
  let indexTemplate: string | null = null;

  function loadIndexTemplate(): string {
    if (!indexTemplate) {
      indexTemplate = fs.readFileSync(indexPath, 'utf8');
    }
    return indexTemplate;
  }

  function sendHtml(res: ServerResponse, rawHtml: string, method: string | undefined): void {
    const nonce = createScriptNonce();
    const secret = bootstrap || ensureBootstrapSecret();
    applySecurityHeaders(res, getJournalListenPort(), {
      scriptNonce: nonce,
      allowUnsafeInlineScripts: false,
    });
    const html = prepareProdHtml(rawHtml, secret, nonce);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    // Bootstrap is per-process; cached HTML with a stale secret → client-token 401 / blank UI.
    res.setHeader('Cache-Control', 'no-store');
    res.end(method === 'HEAD' ? undefined : html);
  }

  return (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return false;

    if (!assertAllowedHost(req, res)) return true;

    const allowInject = isAllowedHost(req);

    let pathname: string;
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      const decoded = tryDecodeURIComponent(url.pathname);
      if (!decoded.ok) {
        res.statusCode = 400;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end('Bad Request');
        return true;
      }
      pathname = decoded.value;
    } catch {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Bad Request');
      return true;
    }

    if (blockDevAssets && isBlockedDevAssetPath(pathname)) {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Not found');
      return true;
    }

    if (pathname === '/') pathname = '/index.html';

    const filePath = resolveSafePathUnderRoot(root, pathname);
    if (!filePath) {
      res.statusCode = 403;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Forbidden');
      return true;
    }

    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath).toLowerCase();
      if (ext === '.html') {
        if (!allowInject) {
          applySecurityHeaders(res, getJournalListenPort(), { allowUnsafeInlineScripts: false });
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.end(req.method === 'HEAD' ? undefined : fs.readFileSync(filePath, 'utf8'));
          return true;
        }
        sendHtml(res, fs.readFileSync(filePath, 'utf8'), req.method);
        return true;
      }
      applySecurityHeaders(res, getJournalListenPort(), { allowUnsafeInlineScripts: false });
      res.setHeader('Content-Type', MIME[ext] ?? 'application/octet-stream');
      if (req.method === 'HEAD') {
        res.end();
        return true;
      }
      fs.createReadStream(filePath).pipe(res);
      return true;
    }

    if (!fs.existsSync(indexPath)) {
      res.statusCode = 404;
      res.end('Build not found. Run: npm run build');
      return true;
    }

    if (!allowInject) {
      applySecurityHeaders(res, getJournalListenPort(), { allowUnsafeInlineScripts: false });
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end(req.method === 'HEAD' ? undefined : loadIndexTemplate());
      return true;
    }

    sendHtml(res, loadIndexTemplate(), req.method);
    return true;
  };
}

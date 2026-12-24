import http from 'node:http';
import path from 'node:path';
// Must use vendor copies — serveDist imports localApiSecurity/journalCsp from vendor/.
import { setJournalListenPort } from '../desktop/vendor/server/localApiSecurity.ts';
import { createDistStaticHandler } from '../desktop/electron/server/serveDist.ts';
import { scriptSrcContainsUnsafeInline } from '../desktop/vendor/server/journalCsp.ts';

const root = process.cwd();
const port = Number(process.env.PORT || 5199);

setJournalListenPort(port);
const handler = createDistStaticHandler(path.join(root, 'dist'), 'prod-bootstrap-test');
const server = http.createServer((req, res) => {
  if (!handler(req, res)) {
    res.statusCode = 404;
    res.end('not found');
  }
});

server.listen(port, '127.0.0.1', async () => {
  // Avoid setting Host manually (undici forbids it); URL host must match listen port.
  const res = await fetch(`http://127.0.0.1:${port}/`);
  const csp = res.headers.get('content-security-policy') ?? '';
  const html = await res.text();
  const nonceMatch = /'nonce-([^']+)'/.exec(csp);
  const htmlNonce = /<script[^>]*\bnonce="([^"]+)"/.exec(html)?.[1] ?? null;
  const report = {
    status: res.status,
    hasNonceInCsp: Boolean(nonceMatch),
    scriptSrcUnsafeInline: scriptSrcContainsUnsafeInline(csp),
    nonceMatchesHtml: Boolean(nonceMatch && htmlNonce && nonceMatch[1] === htmlNonce),
    hasBootstrap: html.includes('__JOURNAL_BOOTSTRAP__'),
    nonce: nonceMatch?.[1] ?? null,
  };
  console.log(JSON.stringify(report, null, 2));
  if (
    res.status !== 200 ||
    !nonceMatch ||
    scriptSrcContainsUnsafeInline(csp) ||
    nonceMatch[1] !== htmlNonce
  ) {
    server.close();
    process.exit(1);
  }
  if (process.env.CHECK_ONLY === '1') {
    server.close();
    process.exit(0);
  }
  console.log(`ready http://127.0.0.1:${port}/`);
});

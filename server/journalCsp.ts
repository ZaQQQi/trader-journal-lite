import crypto from 'node:crypto';

/**
 * Browser-facing hosts used by the journal UI (fetch / WebSocket / iframe).
 * Kept explicit — never use '*' in CSP.
 */
export const JOURNAL_CSP_FRAME_HOSTS = [
  'https://s.tradingview.com',
  'https://www.tradingview.com',
  'https://liquidate.fun',
  'https://hyperscan.online',
] as const;

export const JOURNAL_CSP_SCRIPT_HOSTS = [
  'https://s.tradingview.com',
  'https://www.tradingview.com',
] as const;

export const JOURNAL_CSP_STYLE_HOSTS = [
  'https://s.tradingview.com',
  'https://www.tradingview.com',
] as const;

/**
 * EVM JSON-RPC origins used by AAVE (viem in the renderer).
 * Keep in sync with `src/aaveMarkets.ts` → `rpcUrls` (see journalCsp.aaveRpc.test.ts).
 */
export const JOURNAL_CSP_AAVE_RPC_HOSTS = [
  'https://ethereum-rpc.publicnode.com',
  'https://cloudflare-eth.com',
  'https://rpc.ankr.com',
  'https://arbitrum-one-rpc.publicnode.com',
  'https://1rpc.io',
  'https://arb1.arbitrum.io',
  'https://mainnet.base.org',
  'https://base-rpc.publicnode.com',
] as const;

/**
 * liquidate.fun embed: SPA talks same-origin only
 * (`https://liquidate.fun/api/*`, `wss://liquidate.fun/ws`).
 * Listed in connect-src so parent CSP cannot block those endpoints
 * if a runtime (Electron) applies the journal policy to the iframe.
 */
export const JOURNAL_CSP_LIQUIDATE_CONNECT_HOSTS = [
  'https://liquidate.fun',
  'wss://liquidate.fun',
] as const;

/** Direct browser connect targets (not proxied via /api). */
export const JOURNAL_CSP_CONNECT_HOSTS = [
  'https://api.bybit.com',
  'wss://stream.bybit.com',
  'https://fapi.binance.com',
  'wss://fstream.binance.com',
  'https://api.hyperliquid.xyz',
  'https://fapi.asterdex.com',
  'https://tapi.asterdex.com',
  'https://mainnet.zklighter.elliot.ai',
  'https://omni.apex.exchange',
  'https://edgex-prod-v2.edgex.exchange',
  'https://api.coingecko.com',
  'https://api.gopluslabs.io',
  'https://coins.llama.fi',
  ...JOURNAL_CSP_LIQUIDATE_CONNECT_HOSTS,
  ...JOURNAL_CSP_AAVE_RPC_HOSTS,
] as const;

export const JOURNAL_CSP_IMG_HOSTS = [
  'https://s.tradingview.com',
  'https://www.tradingview.com',
  'https://eth.blockscout.com',
  'https://base.blockscout.com',
  'https://arbitrum.blockscout.com',
  'https://polygon.blockscout.com',
  'https://optimism.blockscout.com',
  'https://gnosis.blockscout.com',
  'https://rootstock.blockscout.com',
  'https://unichain.blockscout.com',
  'https://megaeth.blockscout.com',
] as const;

export type CspBuildOptions = {
  /** Per-response nonce for inline scripts (production HTML). */
  scriptNonce?: string;
  /**
   * Vite dev injects HMR / preamble scripts that cannot receive a per-request nonce.
   * Never enable for Desktop / prod dist serving.
   */
  allowUnsafeInlineScripts?: boolean;
};

/** True while Vite configureServer / preview is active. */
let cspDevMode = false;

export function setCspDevMode(enabled: boolean): void {
  cspDevMode = enabled;
}

export function isCspDevMode(): boolean {
  return cspDevMode;
}

export function createScriptNonce(): string {
  return crypto.randomBytes(16).toString('base64');
}

/** Add `nonce` to every inline `<script>` (no `src=`). Leaves module/src scripts alone. */
export function applyNonceToInlineScripts(html: string, nonce: string): string {
  return html.replace(/<script\b([^>]*)>/gi, (full, rawAttrs: string) => {
    const attrs = rawAttrs ?? '';
    if (/\bsrc\s*=/i.test(attrs)) return full;
    if (/\bnonce\s*=/i.test(attrs)) {
      return `<script${attrs.replace(/\bnonce\s*=\s*(["']).*?\1/i, `nonce="${nonce}"`)}>`;
    }
    return `<script nonce="${nonce}"${attrs}>`;
  });
}

export function injectBootstrapHtml(
  html: string,
  bootstrap: string,
  options?: { nonce?: string },
): string {
  const nonce = options?.nonce;
  // Always strip any prior bootstrap (including a polluted dist/index.html on disk).
  // Skipping when the marker exists left a stale secret baked into vendor/dist and
  // made /api/client-token 401 forever after the next process start (black screen).
  let next = html.replace(
    /<script\b[^>]*>\s*window\.__JOURNAL_BOOTSTRAP__\s*=\s*(?:["'].*?["']|[^;]*);?\s*<\/script>/gi,
    '',
  );
  const nonceAttr = nonce ? ` nonce="${nonce}"` : '';
  const script = `<script${nonceAttr}>window.__JOURNAL_BOOTSTRAP__=${JSON.stringify(bootstrap)};</script>`;
  next = next.includes('</head>') ? next.replace('</head>', `${script}</head>`) : `${script}${next}`;
  return nonce ? applyNonceToInlineScripts(next, nonce) : next;
}

export function buildContentSecurityPolicy(
  listenPort: number,
  options: CspBuildOptions = {},
): string {
  const allowUnsafeInlineScripts =
    options.allowUnsafeInlineScripts ?? cspDevMode;
  const loopbackConnect = [
    `'self'`,
    `http://127.0.0.1:${listenPort}`,
    `http://localhost:${listenPort}`,
    `http://[::1]:${listenPort}`,
    `ws://127.0.0.1:${listenPort}`,
    `ws://localhost:${listenPort}`,
    `ws://[::1]:${listenPort}`,
  ];

  const scriptSrc = [`'self'`];
  if (allowUnsafeInlineScripts) {
    // Vite-only: HMR client and transform preamble use inline scripts without nonces.
    scriptSrc.push(`'unsafe-inline'`);
  } else if (options.scriptNonce) {
    scriptSrc.push(`'nonce-${options.scriptNonce}'`);
  }
  scriptSrc.push(...JOURNAL_CSP_SCRIPT_HOSTS);

  const directives: string[] = [
    `default-src 'self'`,
    `base-uri 'self'`,
    `object-src 'none'`,
    `frame-ancestors 'none'`,
    `form-action 'self'`,
    `script-src ${scriptSrc.join(' ')}`,
    // React / Tailwind / splash CSS use inline <style> and style="" attributes.
    `style-src 'self' 'unsafe-inline' ${JOURNAL_CSP_STYLE_HOSTS.join(' ')}`,
    `img-src 'self' data: blob: ${JOURNAL_CSP_IMG_HOSTS.join(' ')}`,
    `font-src 'self' data:`,
    `worker-src 'self' blob:`,
    `media-src 'self' blob:`,
    `frame-src 'self' ${JOURNAL_CSP_FRAME_HOSTS.join(' ')}`,
    `connect-src ${[...loopbackConnect, ...JOURNAL_CSP_CONNECT_HOSTS].join(' ')}`,
  ];
  return directives.join('; ');
}

/** Extract script-src token list from a CSP header value (for tests). */
export function scriptSrcContainsUnsafeInline(csp: string): boolean {
  const match = /(?:^|;)\s*script-src ([^;]+)/i.exec(csp);
  if (!match) return false;
  return /(?:^|\s)'unsafe-inline'(?:\s|$)/.test(match[1]!);
}

export function listCspHostsForReport(): string[] {
  return [
    ...JOURNAL_CSP_FRAME_HOSTS,
    ...JOURNAL_CSP_SCRIPT_HOSTS,
    ...JOURNAL_CSP_STYLE_HOSTS,
    ...JOURNAL_CSP_CONNECT_HOSTS,
    ...JOURNAL_CSP_IMG_HOSTS,
  ].filter((host, index, all) => all.indexOf(host) === index);
}

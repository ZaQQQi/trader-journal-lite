/**
 * liquidate.fun is a canvas/WebSocket SPA (`wss://liquidate.fun/ws`, `/api/*`).
 * Without `allow-same-origin` the iframe runs as an opaque origin: localStorage /
 * some APIs throw, JS never fills the main grid — only the static CSS header
 * remains (black empty field). TradingView embeds intentionally omit sandbox;
 * here we keep a narrow sandbox but must include same-origin for the SPA to boot.
 * Journal CSP must also list https://liquidate.fun + wss://liquidate.fun in
 * connect-src (see server/journalCsp.ts) so parent policy cannot block live feeds.
 */
export const LIQUIDATE_FUN_IFRAME_SANDBOX = [
  'allow-scripts',
  'allow-same-origin',
  'allow-forms',
  'allow-popups',
  'allow-popups-to-escape-sandbox',
].join(' ');

/** Feature policy for heatmap / fullscreen — not used by TradingView embeds. */
export const LIQUIDATE_FUN_IFRAME_ALLOW = 'fullscreen; webgl; clipboard-write';

/**
 * SectionLayoutHost / view wrappers must pass height down the flex column.
 * Without this the iframe collapses to the UA default (~150px): liquidate’s
 * header still paints (price/OI) while the heatmap + side panels sit on the
 * journal’s black shell — looks like a “black field”.
 */
export const LIQUIDATE_FUN_LAYOUT_FILL_CLASS =
  'flex h-full min-h-0 flex-1 flex-col';

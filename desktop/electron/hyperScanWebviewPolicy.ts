import type { WebPreferences } from 'electron';

export const HYPERSCAN_ORIGIN = 'https://hyperscan.online';
export const HYPERSCAN_PARTITION = 'persist:hyperscan';

const FORBIDDEN_WEB_PREFS = [
  'allowpopups',
  'disablewebsecurity',
  'enableBlinkFeatures',
  'blinkFeatures',
] as const;

export function isHyperScanOrigin(url: string): boolean {
  try {
    return new URL(url).origin === HYPERSCAN_ORIGIN;
  } catch {
    return false;
  }
}

/** In-guest navigation stays on hyperscan.online (any path on that origin). */
export function isAllowedHyperScanNavigation(url: string): boolean {
  return isHyperScanOrigin(url);
}

type WebviewAttachParams = {
  src?: string;
  partition?: string;
  allowpopups?: boolean;
  disablewebsecurity?: boolean;
  enableBlinkFeatures?: string;
  blinkFeatures?: string;
  preload?: string;
  preloadURL?: string;
};

export function sanitizeWebviewAttach(
  webPreferences: WebPreferences,
  params: WebviewAttachParams,
  guestPreloadPath: string,
): { allow: boolean } {
  if (!params.src || !isHyperScanOrigin(params.src)) {
    return { allow: false };
  }

  params.partition = HYPERSCAN_PARTITION;
  for (const key of FORBIDDEN_WEB_PREFS) {
    delete (params as Record<string, unknown>)[key];
  }
  delete params.preload;
  delete params.preloadURL;

  webPreferences.preload = guestPreloadPath;
  delete (webPreferences as { preloadURL?: string }).preloadURL;
  webPreferences.partition = HYPERSCAN_PARTITION;
  webPreferences.nodeIntegration = false;
  webPreferences.contextIsolation = true;
  webPreferences.sandbox = true;
  webPreferences.webSecurity = true;
  webPreferences.allowRunningInsecureContent = false;
  webPreferences.webviewTag = false;
  webPreferences.nodeIntegrationInSubFrames = false;
  delete (webPreferences as { enableRemoteModule?: boolean }).enableRemoteModule;

  return { allow: true };
}
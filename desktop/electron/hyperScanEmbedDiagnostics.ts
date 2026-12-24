import type { BrowserWindow, Session, WebContents } from 'electron';
import type { LifecycleFields } from './server/mainLifecycleLog.ts';

export const HYPERSCAN_EMBED_HOST = 'hyperscan.online';

export function isHyperScanEmbedHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === HYPERSCAN_EMBED_HOST || h === `www.${HYPERSCAN_EMBED_HOST}`;
}

export function isHyperScanEmbedUrl(rawUrl: string): boolean {
  try {
    return isHyperScanEmbedHost(new URL(rawUrl).hostname);
  } catch {
    return false;
  }
}

/** Origin + pathname only (no query, hash, secrets). */
export function hyperScanUrlForLifecycleLog(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    if (!isHyperScanEmbedHost(u.hostname)) return null;
    return `${u.protocol}//${u.hostname}${u.pathname}`;
  } catch {
    return null;
  }
}

type LifecycleLog = (event: string, fields: LifecycleFields) => void;

function attachFrameLoadFailures(wc: WebContents, log: LifecycleLog): void {
  const onFail = (
    eventName: string,
    errorCode: number,
    errorDescription: string,
    validatedURL: string,
    isMainFrame: boolean,
  ) => {
    if (isMainFrame) return;
    const url = hyperScanUrlForLifecycleLog(validatedURL);
    if (!url) return;
    log(eventName, {
      errorCode,
      errorDescription: String(errorDescription).slice(0, 120),
      isMainFrame: false,
      url,
    });
  };

  wc.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    onFail('hyperscan-embed-did-fail-load', errorCode, errorDescription, validatedURL, isMainFrame);
  });

  wc.on(
    'did-fail-provisional-load',
    (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      onFail(
        'hyperscan-embed-did-fail-provisional-load',
        errorCode,
        errorDescription,
        validatedURL,
        isMainFrame,
      );
    },
  );

  wc.on('did-frame-finish-load', (_event, isMainFrame, frameProcessId, frameRoutingId) => {
    if (isMainFrame) return;
    log('hyperscan-embed-did-frame-finish-load', {
      isMainFrame: false,
      frameProcessId,
      frameRoutingId,
    });
  });
}

function attachWebRequestObserver(partSession: Session, log: LifecycleLog): void {
  const filter = {
    urls: [`https://${HYPERSCAN_EMBED_HOST}/*`, `https://www.${HYPERSCAN_EMBED_HOST}/*`],
  };

  partSession.webRequest.onCompleted(filter, (details) => {
    const url = hyperScanUrlForLifecycleLog(details.url);
    if (!url) return;
    log('hyperscan-embed-request-completed', {
      statusCode: details.statusCode,
      resourceType: details.resourceType,
      url,
    });
  });

  partSession.webRequest.onHeadersReceived(filter, (details, callback) => {
    const url = hyperScanUrlForLifecycleLog(details.url);
    if (url) {
      log('hyperscan-embed-headers-received', {
        statusCode: details.statusCode,
        resourceType: details.resourceType,
        url,
      });
    }
    callback({ cancel: false, responseHeaders: details.responseHeaders });
  });
}

export function attachHyperScanEmbedDiagnostics(win: BrowserWindow, log: LifecycleLog): void {
  const partSession = win.webContents.session;

  log('hyperscan-embed-session-user-agent', {
    userAgent: partSession.getUserAgent().slice(0, 240),
  });

  attachFrameLoadFailures(win.webContents, log);
  attachWebRequestObserver(partSession, log);
}
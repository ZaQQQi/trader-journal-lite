import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DESKTOP_DEV_UI_PORT, DESKTOP_FIXED_HOST, DESKTOP_FIXED_PORT } from '../paths.ts';

const DEV_UI_PORT = DESKTOP_DEV_UI_PORT;

export type NavigationGuardOptions = {
  /** Packaged Electron build — never allow Vite dev UI port. */
  isPackaged?: boolean;
  uiPort?: number;
  apiPort?: number;
  /**
   * Absolute directories that may be loaded via file: (e.g. resources/app.asar, dist UI).
   * Required for any file: allowance; empty/missing → all file: denied.
   */
  allowedFileRoots?: string[];
};

/** True when `candidate` is `root` or a path under it (after resolve; no `..` escape). */
export function isPathInsideRoot(candidate: string, root: string): boolean {
  const resolvedFile = path.resolve(candidate);
  const resolvedRoot = path.resolve(root);
  if (resolvedFile === resolvedRoot) return true;
  const prefix = resolvedRoot.endsWith(path.sep) ? resolvedRoot : `${resolvedRoot}${path.sep}`;
  return resolvedFile.startsWith(prefix);
}

function fileUrlToPathSafe(url: URL): string | null {
  try {
    // Reject obvious traversal before resolve.
    if (url.pathname.includes('..') || url.href.includes('..')) return null;
    return fileURLToPath(url);
  } catch {
    return null;
  }
}

/**
 * In-app navigations we allow inside BrowserWindow (local UI / blank / migrate).
 * Everything else must not load in the Electron shell.
 */
export function isAllowedInAppNavigation(
  url: string,
  opts: NavigationGuardOptions = {},
): boolean {
  const isPackaged = opts.isPackaged === true;
  const apiPort = opts.apiPort ?? DESKTOP_FIXED_PORT;
  const uiPort = opts.uiPort ?? (isPackaged ? apiPort : DEV_UI_PORT);

  try {
    const parsed = new URL(url);

    if (parsed.protocol === 'about:') {
      return parsed.pathname === 'blank' || url.startsWith('about:blank');
    }
    if (parsed.protocol === 'blob:') return true;
    // data: in top-level navigation is a common XSS/exfil vector — deny.
    if (parsed.protocol === 'data:') return false;

    if (parsed.protocol === 'file:') {
      const roots = opts.allowedFileRoots ?? [];
      if (roots.length === 0) return false;
      const filePath = fileUrlToPathSafe(parsed);
      if (!filePath) return false;
      const resolved = path.resolve(filePath);
      return roots.some((root) => isPathInsideRoot(resolved, root));
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;

    const host = parsed.hostname;
    if (
      host !== '127.0.0.1' &&
      host !== 'localhost' &&
      host !== DESKTOP_FIXED_HOST &&
      host !== '[::1]'
    ) {
      return false;
    }

    const port = parsed.port
      ? Number(parsed.port)
      : parsed.protocol === 'https:'
        ? 443
        : 80;

    // Packaged: only the real UI/API port (Lite default 5179). Dev Vite UI is denied.
    if (isPackaged) {
      if (port === DEV_UI_PORT) return false;
      return port === apiPort || port === uiPort;
    }

    // Dev: allow fixed API + Vite UI port + packaged origin on DESKTOP_FIXED_PORT.
    return port === apiPort || port === uiPort || port === DESKTOP_FIXED_PORT || port === DEV_UI_PORT;
  } catch {
    return false;
  }
}

export function isSafeExternalHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isMultiChartsPopupUrl(url: string): boolean {
  try {
    return new URL(url).searchParams.has('multiChartsWindow');
  } catch {
    return false;
  }
}

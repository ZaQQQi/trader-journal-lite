import path from 'node:path';

/**
 * Resolve `urlPath` under `root` using path.relative.
 * Returns null when the result escapes the root (path traversal).
 */
export function resolveSafePathUnderRoot(root: string, urlPath: string): string | null {
  const trimmed = urlPath.replace(/^\/+/, '');
  const resolved = path.resolve(root, trimmed);
  const relative = path.relative(root, resolved);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    return null;
  }
  return resolved;
}

/** decodeURIComponent with boolean failure instead of throw. */
export function tryDecodeURIComponent(value: string): { ok: true; value: string } | { ok: false } {
  try {
    return { ok: true, value: decodeURIComponent(value) };
  } catch {
    return { ok: false };
  }
}

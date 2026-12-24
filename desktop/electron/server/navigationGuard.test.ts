import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  isAllowedInAppNavigation,
  isMultiChartsPopupUrl,
  isPathInsideRoot,
  isSafeExternalHttpUrl,
} from './navigationGuard.ts';

describe('navigationGuard', () => {
  it('denies data: top-level navigation; allows about:blank and blob:', () => {
    expect(isAllowedInAppNavigation('data:text/html,<h1>x</h1>')).toBe(false);
    expect(isAllowedInAppNavigation('data:text/html;base64,PGgxPg==')).toBe(false);
    expect(isAllowedInAppNavigation('about:blank')).toBe(true);
    expect(isAllowedInAppNavigation('blob:http://127.0.0.1:5179/abc')).toBe(true);
  });

  it('allows file: only under allowed app roots', () => {
    // Repo-relative fixture root (no machine-specific drive letters).
    const appRoot = path.resolve(process.cwd(), 'desktop/vendor/dist');
    const inside = path.join(appRoot, 'index.html');
    const insideUrl = `file:///${inside.replace(/\\/g, '/')}`;
    const outsideRoot = path.join(os.tmpdir(), 'tj-nav-outside', 'hosts');
    const outsideUrl = `file:///${outsideRoot.replace(/\\/g, '/')}`;

    expect(
      isAllowedInAppNavigation(insideUrl, { allowedFileRoots: [appRoot], isPackaged: true }),
    ).toBe(true);

    expect(
      isAllowedInAppNavigation(outsideUrl, {
        allowedFileRoots: [appRoot],
        isPackaged: true,
      }),
    ).toBe(false);

    expect(
      isAllowedInAppNavigation(insideUrl, { allowedFileRoots: [], isPackaged: true }),
    ).toBe(false);

    expect(
      isAllowedInAppNavigation(
        `file:///${path.join(appRoot, '..', '..', 'Windows', 'notepad.exe').replace(/\\/g, '/')}`,
        { allowedFileRoots: [appRoot], isPackaged: true },
      ),
    ).toBe(false);
  });

  it('denies Vite dev UI port when packaged; allows it in dev', () => {
    expect(isAllowedInAppNavigation('http://127.0.0.1:5188/', { isPackaged: true })).toBe(false);
    expect(isAllowedInAppNavigation('http://127.0.0.1:5188/', { isPackaged: false })).toBe(true);
    expect(isAllowedInAppNavigation('http://127.0.0.1:5179/?launcher=1', { isPackaged: true })).toBe(
      true,
    );
  });

  it('only treats http(s) as safe external targets', () => {
    expect(isSafeExternalHttpUrl('https://tradingview.com/x')).toBe(true);
    expect(isSafeExternalHttpUrl('http://example.com')).toBe(true);
    expect(isSafeExternalHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeExternalHttpUrl('file:///etc/passwd')).toBe(false);
  });

  it('denies hyperscan.online as in-app navigation (packaged and dev)', () => {
    expect(isAllowedInAppNavigation('https://hyperscan.online/', { isPackaged: true })).toBe(false);
    expect(isAllowedInAppNavigation('https://hyperscan.online/', { isPackaged: false })).toBe(false);
  });

  it('allows hyperscan.online as safe external http(s)', () => {
    expect(isSafeExternalHttpUrl('https://hyperscan.online/')).toBe(true);
  });

  it('detects multi-charts popup urls', () => {
    expect(isMultiChartsPopupUrl('http://127.0.0.1:5179/?multiChartsWindow=1')).toBe(true);
    expect(isMultiChartsPopupUrl('http://127.0.0.1:5179/')).toBe(false);
  });

  it('isPathInsideRoot rejects escape via sibling paths', () => {
    const root = path.resolve('/app/resources/app.asar');
    expect(isPathInsideRoot(path.join(root, 'index.html'), root)).toBe(true);
    expect(isPathInsideRoot(path.resolve('/app/resources/other'), root)).toBe(false);
  });
});

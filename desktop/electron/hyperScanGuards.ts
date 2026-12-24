import type { WebContents } from 'electron';
import { shell } from 'electron';
import { isSafeExternalHttpUrl } from './server/navigationGuard.ts';
import { isAllowedHyperScanNavigation } from './hyperScanWebviewPolicy.ts';

export function openHyperScanExternal(url: string): void {
  if (!isSafeExternalHttpUrl(url)) return;
  void shell.openExternal(url);
}

export function applyHyperScanGuards(contents: WebContents): void {
  const guardNavigate = (url: string, prevent: () => void) => {
    if (isAllowedHyperScanNavigation(url)) return;
    prevent();
    openHyperScanExternal(url);
  };

  contents.on('will-navigate', (event, url) => {
    guardNavigate(url, () => event.preventDefault());
  });

  contents.on('will-redirect', (event, url) => {
    guardNavigate(url, () => event.preventDefault());
  });

  contents.setWindowOpenHandler(({ url }) => {
    openHyperScanExternal(url);
    return { action: 'deny' };
  });
}
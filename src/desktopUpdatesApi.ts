import { apiGet, apiMutate } from '@/apiClient';
import { isElectronDesktop } from '@/windowControls';

export type DesktopUpdateClientState = {
  status:
    | 'disabled'
    | 'idle'
    | 'checking'
    | 'available'
    | 'not-available'
    | 'downloading'
    | 'downloaded'
    | 'error'
    | string;
  currentVersion: string;
  availableVersion?: string;
  percent?: number;
  error?: string;
  checkEnabled: boolean;
  updaterActive: boolean;
  lastCheckedAt?: string;
  backupPath?: string;
};

const DISABLED: DesktopUpdateClientState = {
  status: 'disabled',
  currentVersion: '',
  checkEnabled: true,
  updaterActive: false,
};

async function parseState(res: Response): Promise<DesktopUpdateClientState> {
  try {
    const data = (await res.json()) as DesktopUpdateClientState;
    if (!data || typeof data !== 'object') return DISABLED;
    return {
      ...DISABLED,
      ...data,
      checkEnabled: data.checkEnabled !== false,
      updaterActive: Boolean(data.updaterActive),
    };
  } catch {
    return DISABLED;
  }
}

/** WEB / non-Electron: no-op. Packaged Desktop exposes /api/desktop-updates. */
export async function fetchDesktopUpdateState(): Promise<DesktopUpdateClientState> {
  if (!isElectronDesktop()) return DISABLED;
  try {
    const res = await apiGet('/api/desktop-updates');
    if (!res.ok) return DISABLED;
    return parseState(res);
  } catch {
    return DISABLED;
  }
}

export async function setDesktopUpdateCheckEnabled(
  checkEnabled: boolean,
): Promise<DesktopUpdateClientState> {
  if (!isElectronDesktop()) return DISABLED;
  try {
    const res = await apiMutate(
      '/api/desktop-updates/settings',
      JSON.stringify({ checkEnabled }),
    );
    return parseState(res);
  } catch {
    return DISABLED;
  }
}

export async function checkDesktopUpdates(): Promise<DesktopUpdateClientState> {
  if (!isElectronDesktop()) return DISABLED;
  try {
    const res = await apiMutate('/api/desktop-updates/check', '{}');
    return parseState(res);
  } catch {
    return DISABLED;
  }
}

export async function downloadDesktopUpdate(): Promise<DesktopUpdateClientState> {
  if (!isElectronDesktop()) return DISABLED;
  try {
    const res = await apiMutate('/api/desktop-updates/download', '{}');
    return parseState(res);
  } catch {
    return DISABLED;
  }
}

export async function installDesktopUpdate(): Promise<DesktopUpdateClientState> {
  if (!isElectronDesktop()) return DISABLED;
  try {
    const res = await apiMutate('/api/desktop-updates/install', '{}');
    return parseState(res);
  } catch {
    return DISABLED;
  }
}

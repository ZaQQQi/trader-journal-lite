import type { IpcMain, IpcMainEvent, WebContents } from 'electron';
import { BrowserWindow, dialog } from 'electron';
import { isHyperScanOrigin } from './hyperScanWebviewPolicy.ts';
import type { HyperScanCredentialStoreDeps } from './hyperScanCredentialStore.ts';
import { createHyperScanCredentialStore } from './hyperScanCredentialStore.ts';
import { openHyperScanWindow, type HyperScanWindowDeps } from './hyperScanWindow.ts';

const PENDING_TTL_MS = 2 * 60 * 1000;

type PendingLogin = {
  email: string;
  password: string;
  guestId: number;
  expiresAt: number;
  timer: ReturnType<typeof setTimeout>;
};

type GuestRecord = {
  hostId: number;
  formDetected: boolean;
};

export type HyperScanAuthIpcDeps = {
  ipcMain: IpcMain;
  safeStorage: HyperScanCredentialStoreDeps['safeStorage'];
  fs: HyperScanCredentialStoreDeps['fs'];
  credentialsPath: string;
  now: () => number;
  getMainWindow: () => BrowserWindow | null;
  isRendererSenderAllowed: (sender: WebContents) => boolean;
  isGuestSenderAllowed: (event: IpcMainEvent) => boolean;
  windowDeps: HyperScanWindowDeps;
  logIgnored?: (reason: string) => void;
};

export function registerHyperScanAuthIpc(deps: HyperScanAuthIpcDeps): {
  registerGuest: (guest: WebContents, host: WebContents) => void;
  unregisterGuest: (guest: WebContents) => void;
  markGuestActive: (guest: WebContents) => void;
  attachHyperScanSession: (session: Electron.Session) => void;
  notifyHostState: () => void;
} {
  const store = createHyperScanCredentialStore({
    safeStorage: deps.safeStorage,
    fs: deps.fs,
    filePath: deps.credentialsPath,
    now: deps.now,
  });

  const guests = new Map<number, GuestRecord>();
  const guestHosts = new Map<number, WebContents>();
  const guestToHost = new Map<number, WebContents>();
  let lastActiveGuestId: number | null = null;
  let pending: PendingLogin | null = null;
  let dialogOpen = false;

  const clearPending = () => {
    if (!pending) return;
    clearTimeout(pending.timer);
    pending = null;
  };

  const buildState = () => {
    const st = store.status();
    const formDetected =
      lastActiveGuestId != null ? Boolean(guests.get(lastActiveGuestId)?.formDetected) : false;
    return {
      supported: store.isAvailable(),
      saved: st.saved,
      emailMasked: st.emailMasked,
      autofill: st.autofill,
      formDetected,
    };
  };

  const notifyHostState = () => {
    const state = buildState();
    const win = deps.getMainWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send('hyperscan:state-changed', state);
    }
  };

  const sendFillToGuest = (guest: WebContents): boolean => {
    const creds = store.read();
    if (!creds) return false;
    const record = guests.get(guest.id);
    if (!record?.formDetected) return false;
    if (!isHyperScanOrigin(guest.getURL())) return false;
    guest.send('hyperscan:fill', { email: creds.email, password: creds.password });
    return true;
  };

  const maybeAutofill = (guest: WebContents) => {
    const st = store.status();
    if (!st.saved || !st.autofill) return;
    if (!guests.get(guest.id)?.formDetected) return;
    sendFillToGuest(guest);
  };

  const registerGuest = (guest: WebContents, host: WebContents) => {
    guests.set(guest.id, { hostId: host.id, formDetected: false });
    guestHosts.set(guest.id, guest);
    guestToHost.set(guest.id, host);
    lastActiveGuestId = guest.id;

    guest.on('destroyed', () => {
      if (lastActiveGuestId === guest.id) lastActiveGuestId = null;
      guests.delete(guest.id);
      guestHosts.delete(guest.id);
      guestToHost.delete(guest.id);
      if (pending?.guestId === guest.id) {
        clearPending();
        notifyHostState();
      }
    });
  };

  const unregisterGuest = (guest: WebContents) => {
    guests.delete(guest.id);
    guestHosts.delete(guest.id);
    guestToHost.delete(guest.id);
    if (lastActiveGuestId === guest.id) lastActiveGuestId = null;
    if (pending?.guestId === guest.id) {
      clearPending();
      notifyHostState();
    }
  };

  const markGuestActive = (guest: WebContents) => {
    if (guests.has(guest.id)) lastActiveGuestId = guest.id;
  };

  const resolveTargetGuest = (): WebContents | null => {
    if (lastActiveGuestId != null) {
      const guest = guestHosts.get(lastActiveGuestId);
      if (guest && !guest.isDestroyed()) return guest;
    }
    for (const guest of guestHosts.values()) {
      if (!guest.isDestroyed()) return guest;
    }
    return null;
  };

  const credentialsMatchSaved = (email: string, password: string): boolean => {
    const saved = store.read();
    if (!saved) return false;
    return saved.email === email.trim() && saved.password === password;
  };

  const showSaveDialog = async (
    parent: BrowserWindow | null,
    mode: 'save' | 'update',
    payload: { email: string; password: string },
    guestId: number,
  ) => {
    if (dialogOpen) return;
    dialogOpen = true;
    try {
      const result = await dialog.showMessageBox(parent ?? undefined, {
        type: 'question',
        buttons: mode === 'update' ? ['Обновить', 'Не сейчас'] : ['Сохранить', 'Не сейчас'],
        defaultId: 1,
        cancelId: 1,
        title: 'HyperScan',
        message:
          mode === 'update'
            ? 'Обновить сохранённые логин и пароль HyperScan в журнале?'
            : 'Сохранить логин и пароль HyperScan в журнале?',
      });
      if (result.response === 0) {
        const ok = store.save(payload);
        if (!ok) {
          await dialog.showMessageBox(parent ?? undefined, {
            type: 'warning',
            buttons: ['OK'],
            title: 'HyperScan',
            message: 'Шифрование недоступно, учётка не сохранена.',
          });
        }
      }
    } finally {
      dialogOpen = false;
      if (pending?.guestId === guestId) clearPending();
      notifyHostState();
    }
  };

  const queueLoginSubmit = (guest: WebContents, email: string, password: string) => {
    clearPending();
    const expiresAt = deps.now() + PENDING_TTL_MS;
    const timer = setTimeout(() => {
      if (pending?.guestId === guest.id) {
        clearPending();
        notifyHostState();
      }
    }, PENDING_TTL_MS);
    pending = { email, password, guestId: guest.id, expiresAt, timer };

    if (credentialsMatchSaved(email, password)) {
      clearPending();
      return;
    }

    const st = store.status();
    const mode = st.saved ? 'update' : 'save';
    const hostContents = guestToHost.get(guest.id) ?? deps.getMainWindow()?.webContents ?? null;
    const parentWindow =
      hostContents && !hostContents.isDestroyed()
        ? BrowserWindow.fromWebContents(hostContents)
        : deps.getMainWindow();

    void showSaveDialog(parentWindow, mode, { email: email.trim(), password }, guest.id);
  };

  deps.ipcMain.handle('hyperscan:state', (event) => {
    if (!deps.isRendererSenderAllowed(event.sender)) {
      deps.logIgnored?.('hyperscan:state');
      return { supported: false, saved: false, autofill: false, formDetected: false };
    }
    return buildState();
  });

  deps.ipcMain.handle('hyperscan:fill', (event) => {
    if (!deps.isRendererSenderAllowed(event.sender)) {
      deps.logIgnored?.('hyperscan:fill');
      return { ok: false };
    }
    const guest = resolveTargetGuest();
    if (!guest || !isHyperScanOrigin(guest.getURL())) return { ok: false };
    if (!guests.get(guest.id)?.formDetected) return { ok: false };
    return { ok: sendFillToGuest(guest) };
  });

  deps.ipcMain.handle('hyperscan:forget', (event) => {
    if (!deps.isRendererSenderAllowed(event.sender)) {
      deps.logIgnored?.('hyperscan:forget');
      return { ok: false };
    }
    store.forget();
    notifyHostState();
    return { ok: true };
  });

  deps.ipcMain.handle('hyperscan:set-autofill', (event, enabled: unknown) => {
    if (!deps.isRendererSenderAllowed(event.sender)) {
      deps.logIgnored?.('hyperscan:set-autofill');
      return { ok: false };
    }
    const ok = store.setAutofill(Boolean(enabled));
    notifyHostState();
    return { ok };
  });

  deps.ipcMain.handle('hyperscan:open-window', (event) => {
    if (!deps.isRendererSenderAllowed(event.sender)) {
      deps.logIgnored?.('hyperscan:open-window');
      return { ok: false };
    }
    const opened = openHyperScanWindow(deps.windowDeps);
    return { ok: opened != null };
  });

  deps.ipcMain.on('hyperscan:form-detected', (event, payload: { present?: boolean }) => {
    if (!deps.isGuestSenderAllowed(event)) {
      deps.logIgnored?.('hyperscan:form-detected');
      return;
    }
    const guest = event.sender;
    if (!guests.has(guest.id)) return;
    const present = Boolean(payload?.present);
    const prev = guests.get(guest.id)?.formDetected ?? false;
    guests.set(guest.id, { ...guests.get(guest.id)!, formDetected: present });
    lastActiveGuestId = guest.id;
    if (prev !== present) notifyHostState();
    if (present) maybeAutofill(guest);
  });

  deps.ipcMain.on('hyperscan:login-submit', (event, payload: { email?: string; password?: string }) => {
    if (!deps.isGuestSenderAllowed(event)) {
      deps.logIgnored?.('hyperscan:login-submit');
      return;
    }
    const email = typeof payload?.email === 'string' ? payload.email : '';
    const password = typeof payload?.password === 'string' ? payload.password : '';
    if (!email || !password) return;
    queueLoginSubmit(event.sender, email, password);
  });

  const attachHyperScanSession = (partSession: Electron.Session) => {
    partSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
    partSession.setPermissionCheckHandler(() => false);
  };

  const hasGuest = (guest: WebContents) => guests.has(guest.id);

  return {
    registerGuest,
    unregisterGuest,
    markGuestActive,
    attachHyperScanSession,
    notifyHostState,
    hasGuest,
  };
}
import { bootstrapApiToken, getApiToken } from '@/apiClient';
import { loadPreferences } from '@/preferencesStorage';

export function isLauncherAppWindow(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.has('launcher') || window.matchMedia('(display-mode: standalone)').matches;
  } catch {
    return false;
  }
}

/** Desktop Setup / Electron — не Chrome launcher на :5173. */
export function isElectronDesktop(): boolean {
  try {
    return typeof navigator !== 'undefined' && /Electron/i.test(navigator.userAgent);
  } catch {
    return false;
  }
}

/** Chrome --app launcher или Electron — есть нативное управление размером окна. */
export function supportsWindowBoundsUi(): boolean {
  return isElectronDesktop() || isLauncherAppWindow();
}

function postLauncherCommand(url: string, body: string): void {
  const token = getApiToken();
  fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { 'X-Journal-Token': token } : {}),
    },
    body,
    keepalive: true,
  }).catch(() => {});
}

export function requestWindowControl(action: 'minimize' | 'maximize' | 'restore' | 'capture'): void {
  if (!supportsWindowBoundsUi()) return;
  postLauncherCommand(
    '/api/window-control',
    JSON.stringify({
      action,
      title: document.title,
    }),
  );
}

function isLikelyMaximized(): boolean {
  try {
    const wGap = Math.abs(window.outerWidth - window.screen.availWidth);
    const hGap = Math.abs(window.outerHeight - window.screen.availHeight);
    return wGap <= 24 && hGap <= 24;
  } catch {
    return false;
  }
}

export function collectWindowBounds() {
  const width = Math.round(window.outerWidth || window.innerWidth || 0);
  const height = Math.round(window.outerHeight || window.innerHeight || 0);
  const x = Math.round(Number.isFinite(window.screenX) ? window.screenX : window.screenLeft || 0);
  const y = Math.round(Number.isFinite(window.screenY) ? window.screenY : window.screenTop || 0);
  return {
    width,
    height,
    x,
    y,
    maximized: isLikelyMaximized(),
  };
}

/** Отсекаем мусор при закрытии/сворачивании окна (иначе затирается нормальный размер). */
export function isSaneWindowBounds(bounds: {
  width: number;
  height: number;
  x: number;
  y: number;
  maximized?: boolean;
}): boolean {
  if (bounds.maximized) return true;
  if (!Number.isFinite(bounds.width) || !Number.isFinite(bounds.height)) return false;
  if (bounds.width < 1000 || bounds.height < 650) return false;
  if (bounds.x < -800 || bounds.y < -200) return false;
  if (bounds.x > 6000 || bounds.y > 3000) return false;
  return true;
}

/** Явно сохранить текущий размер окна через WinAPI / Electron (кнопка в настройках). */
export async function saveCurrentWindowBounds(): Promise<{
  ok: boolean;
  width?: number;
  height?: number;
}> {
  if (!supportsWindowBoundsUi()) return { ok: false };
  const token = getApiToken();
  try {
    const res = await fetch('/api/window-control', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'X-Journal-Token': token } : {}),
      },
      body: JSON.stringify({ action: 'capture', title: document.title || 'Торговый журнал' }),
    });
    if (!res.ok) return { ok: false };
    await new Promise((r) => setTimeout(r, 500));
    const check = await fetch('/api/window-bounds', {
      headers: { ...(token ? { 'X-Journal-Token': token } : {}) },
    });
    if (!check.ok) return { ok: true };
    const data = (await check.json()) as { width?: number; height?: number };
    if (typeof data.width === 'number' && typeof data.height === 'number') {
      return { ok: true, width: data.width, height: data.height };
    }
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export type CloseBehaviorMode = 'ask' | 'tray' | 'quit';

/** Поведение крестика в Electron: спросить / в трей / выйти. */
export async function loadCloseBehavior(): Promise<CloseBehaviorMode> {
  if (!isElectronDesktop()) return 'ask';
  const token = getApiToken();
  try {
    const res = await fetch('/api/close-behavior', {
      headers: { ...(token ? { 'X-Journal-Token': token } : {}) },
    });
    if (!res.ok) return 'ask';
    const data = (await res.json()) as { mode?: string };
    if (data.mode === 'tray' || data.mode === 'quit' || data.mode === 'ask') return data.mode;
  } catch {
    /* ignore */
  }
  return 'ask';
}

export async function saveCloseBehavior(mode: CloseBehaviorMode): Promise<boolean> {
  if (!isElectronDesktop()) return false;
  const token = getApiToken();
  try {
    const res = await fetch('/api/close-behavior', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'X-Journal-Token': token } : {}),
      },
      body: JSON.stringify({ mode }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Восстановить сохранённый размер после старта.
 * Electron уже применяет bounds при создании окна — повторный restore даёт «прыжки».
 */
export function requestWindowBoundsRestore(): void {
  if (isElectronDesktop()) return;
  if (!isLauncherAppWindow()) return;
  const prefs = loadPreferences();
  if (prefs.rememberWindowSize === false) return;

  const apply = () => requestWindowControl('restore');
  window.setTimeout(apply, 600);
  window.setTimeout(apply, 1800);
}

/**
 * Автосохранение после ручного resize.
 * Через native capture (JS screenX/Y на Windows часто врёт → окно «прыгает»).
 * Electron уже пишет bounds в main process — renderer не дублируем.
 */
export function setupWindowBoundsPersistence(): void {
  if (isElectronDesktop()) return;
  if (!isLauncherAppWindow()) return;

  let timer: number | null = null;
  let readyToSave = false;
  window.setTimeout(() => {
    readyToSave = true;
  }, 2500);

  const saveIfSane = () => {
    if (!readyToSave) return;
    try {
      if (loadPreferences().rememberWindowSize === false) return;
    } catch {
      return;
    }
    const bounds = collectWindowBounds();
    if (!isSaneWindowBounds(bounds)) return;
    requestWindowControl('capture');
  };

  const schedule = () => {
    if (!readyToSave) return;
    if (timer != null) window.clearTimeout(timer);
    timer = window.setTimeout(saveIfSane, 600);
  };

  window.addEventListener('resize', schedule);
}

async function postLocalLauncherUi(url: string): Promise<boolean> {
  if (!isElectronDesktop()) return false;
  try {
    await bootstrapApiToken();
    const token = getApiToken();
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'X-Journal-Token': token } : {}),
      },
      body: '{}',
    });
    return res.ok;
  } catch {
    return false;
  }
}

export function armLauncherChartsOnlyHide(): void {
  if (!isElectronDesktop()) return;
  void postLocalLauncherUi('/api/launcher-charts-only-arm');
}

export function disarmLauncherChartsOnlyHide(): void {
  if (!isElectronDesktop()) return;
  void postLocalLauncherUi('/api/launcher-charts-only-disarm');
}

export async function hideLauncherMainWindowAsync(): Promise<boolean> {
  return postLocalLauncherUi('/api/launcher-hide-main');
}

export function showLauncherMainWindow(): void {
  if (!isElectronDesktop()) return;
  void showLauncherMainWindowAsync();
}

export async function showLauncherMainWindowAsync(): Promise<boolean> {
  return postLocalLauncherUi('/api/launcher-show-main');
}

export async function openLauncherMainJournalAsync(): Promise<boolean> {
  return postLocalLauncherUi('/api/launcher-open-journal');
}

const TUCKED_BOUNDS_KEY = 'trade-journal:tucked-main-bounds:v1';
let mainWindowTucked = false;

/** Chrome launcher: убрать пустое main-окно за экран, сессия/PIN остаются в памяти. */
export function tuckMainLauncherWindow(): void {
  if (isElectronDesktop() || mainWindowTucked) return;
  try {
    sessionStorage.setItem(
      TUCKED_BOUNDS_KEY,
      JSON.stringify({
        width: window.outerWidth,
        height: window.outerHeight,
        x: window.screenX,
        y: window.screenY,
      }),
    );
    window.resizeTo(1, 1);
    window.moveTo(-24000, -24000);
    mainWindowTucked = true;
  } catch {
    /* ignore */
  }
}

export function restoreMainLauncherWindow(): void {
  if (isElectronDesktop()) return;
  try {
    const raw = sessionStorage.getItem(TUCKED_BOUNDS_KEY);
    if (raw) {
      const bounds = JSON.parse(raw) as {
        width?: number;
        height?: number;
        x?: number;
        y?: number;
      };
      const width = Math.max(900, Number(bounds.width) || 1280);
      const height = Math.max(640, Number(bounds.height) || 800);
      const x = Number.isFinite(Number(bounds.x)) ? Number(bounds.x) : 40;
      const y = Number.isFinite(Number(bounds.y)) ? Number(bounds.y) : 40;
      window.resizeTo(width, height);
      window.moveTo(x, y);
      sessionStorage.removeItem(TUCKED_BOUNDS_KEY);
    }
    mainWindowTucked = false;
  } catch {
    /* ignore */
  }
}

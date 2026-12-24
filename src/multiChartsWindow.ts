import { armLauncherChartsOnlyHide, disarmLauncherChartsOnlyHide, isElectronDesktop, isLauncherAppWindow, openLauncherMainJournalAsync } from '@/windowControls';
import { signalOpenFullJournal } from '@/journalCrossWindow';

const WINDOW_NAME = 'trader-journal-multi-charts';
const WINDOW_EVENT = 'multi-charts-window-changed';
const DETACHED_KEY = 'trade-journal:multi-charts-detached';
const DETACHED_TTL_MS = 5000;
const PENDING_CHARTS_ONLY_KEY = 'trade-journal:pending-charts-only';

export type AuthEntryMode = 'none' | 'app' | 'charts-only';

let authEntryInFlight = false;
let authEntryCompleted: AuthEntryMode = 'none';

const POPUP_FEATURES = [
  'popup=yes',
  'width=1600',
  'height=920',
  'menubar=no',
  'toolbar=no',
  'location=no',
  'status=no',
  'resizable=yes',
  'scrollbars=yes',
].join(',');

let popupRef: Window | null = null;
let pollTimer: number | null = null;
let pollDesired = false;
let pollVisibilityAttached = false;
let lastKnownOpen = false;

function notifyWindowState(): void {
  window.dispatchEvent(new CustomEvent(WINDOW_EVENT));
}

function stopPolling(): void {
  if (pollTimer == null) return;
  window.clearInterval(pollTimer);
  pollTimer = null;
}

function attachPollVisibility(): void {
  if (pollVisibilityAttached || typeof document === 'undefined') return;
  pollVisibilityAttached = true;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopPolling();
      return;
    }
    if (pollDesired) startPolling();
  });
}

function readDetachedHeartbeat(): number {
  try {
    const raw = localStorage.getItem(DETACHED_KEY);
    const ts = raw ? Number(raw) : 0;
    return Number.isFinite(ts) ? ts : 0;
  } catch {
    return 0;
  }
}

function isDetachedHeartbeatFresh(): boolean {
  const ts = readDetachedHeartbeat();
  return ts > 0 && Date.now() - ts < DETACHED_TTL_MS;
}

function syncOpenState(): boolean {
  const open = (popupRef != null && !popupRef.closed) || isDetachedHeartbeatFresh();

  if (!open) popupRef = null;

  if (open !== lastKnownOpen) {
    lastKnownOpen = open;
    notifyWindowState();
  }

  return open;
}

function startPolling(): void {
  attachPollVisibility();
  pollDesired = true;
  stopPolling();
  if (typeof document !== 'undefined' && document.hidden) return;
  pollTimer = window.setInterval(() => {
    syncOpenState();
  }, 400);
}

function reopenDetachedWindow(): Window | null {
  const next = window.open(buildMultiChartsWindowUrl(), WINDOW_NAME, POPUP_FEATURES);
  if (!next || next.closed) return null;
  popupRef = next;
  return next;
}

export function isMultiChartsWindow(): boolean {
  return new URLSearchParams(window.location.search).has('multiChartsWindow');
}

export function isChartsOnlyLaunchRequested(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.has('chartsOnly')) return true;
    return sessionStorage.getItem(PENDING_CHARTS_ONLY_KEY) === '1';
  } catch {
    return false;
  }
}

export function requestChartsOnlyAfterLogin(): void {
  try {
    sessionStorage.setItem(PENDING_CHARTS_ONLY_KEY, '1');
    const url = new URL(window.location.href);
    if (!url.searchParams.has('chartsOnly')) {
      url.searchParams.set('chartsOnly', '1');
      window.history.replaceState(null, '', url);
    }
    if (isElectronDesktop()) armLauncherChartsOnlyHide();
  } catch {
    /* ignore */
  }
}

export function clearChartsOnlyUrlParam(): void {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('chartsOnly')) return;
    url.searchParams.delete('chartsOnly');
    window.history.replaceState(null, '', url);
  } catch {
    /* ignore */
  }
}

export function ensureChartsOnlyUrlParam(): void {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('chartsOnly')) return;
    url.searchParams.set('chartsOnly', '1');
    window.history.replaceState(null, '', url);
  } catch {
    /* ignore */
  }
}

export function clearChartsOnlyLaunchRequest(): void {
  try {
    sessionStorage.removeItem(PENDING_CHARTS_ONLY_KEY);
  } catch {
    /* ignore */
  }
}

export function getAuthEntryCompleted(): AuthEntryMode {
  return authEntryCompleted;
}

export function markAuthEntryCompleted(mode: Exclude<AuthEntryMode, 'none'>): void {
  authEntryCompleted = mode;
}

export function resetAuthEntryCompleted(): void {
  authEntryCompleted = 'none';
}

export async function runAuthEntryGuarded<T>(fn: () => Promise<T>): Promise<T | undefined> {
  if (authEntryInFlight || authEntryCompleted !== 'none') return undefined;
  authEntryInFlight = true;
  try {
    return await fn();
  } finally {
    authEntryInFlight = false;
  }
}

export function isMultiChartsPopupOpen(): boolean {
  return syncOpenState();
}

export function registerMultiChartsDetachedWindow(): void {
  try {
    localStorage.setItem(DETACHED_KEY, String(Date.now()));
  } catch {
    /* ignore */
  }
  lastKnownOpen = true;
  notifyWindowState();
}

export function touchMultiChartsDetachedWindow(): void {
  if (!isMultiChartsWindow()) return;
  try {
    localStorage.setItem(DETACHED_KEY, String(Date.now()));
  } catch {
    /* ignore */
  }
}

export function unregisterMultiChartsDetachedWindow(): void {
  try {
    localStorage.removeItem(DETACHED_KEY);
  } catch {
    /* ignore */
  }
  if (popupRef && !popupRef.closed) {
    /* keep ref while popup still exists */
  } else {
    popupRef = null;
  }
  lastKnownOpen = false;
  notifyWindowState();
}

/** Закрыть режим отдельного окна и снова показать графики в основном приложении. */
export function dismissDetachedMultiCharts(): void {
  if (popupRef && !popupRef.closed) {
    popupRef.close();
  }
  popupRef = null;
  unregisterMultiChartsDetachedWindow();
}

export function subscribeMultiChartsPopup(onChange: () => void): () => void {
  const handler = () => onChange();
  const onStorage = (event: StorageEvent) => {
    if (event.key === DETACHED_KEY) onChange();
  };

  window.addEventListener(WINDOW_EVENT, handler);
  window.addEventListener('storage', onStorage);
  syncOpenState();
  startPolling();

  return () => {
    window.removeEventListener(WINDOW_EVENT, handler);
    window.removeEventListener('storage', onStorage);
    pollDesired = false;
    stopPolling();
  };
}

export function buildMainJournalUrl(): string {
  const params = new URLSearchParams(window.location.search);
  params.delete('multiChartsWindow');
  params.delete('chartsOnly');
  if (isLauncherAppWindow() && !params.has('launcher')) {
    params.set('launcher', '1');
  }
  const qs = params.toString();
  const path = window.location.pathname || '/';
  return qs ? `${window.location.origin}${path}?${qs}` : `${window.location.origin}${path}`;
}

export async function openFullJournalFromCharts(): Promise<void> {
  clearChartsOnlyLaunchRequest();
  clearChartsOnlyUrlParam();
  disarmLauncherChartsOnlyHide();
  markAuthEntryCompleted('app');

  signalOpenFullJournal();

  if (isElectronDesktop()) {
    await openLauncherMainJournalAsync();
  }
}

export function buildMultiChartsWindowUrl(): string {
  const params = new URLSearchParams(window.location.search);
  params.set('multiChartsWindow', '1');
  if (isChartsOnlyLaunchRequested()) {
    params.set('chartsOnly', '1');
  }
  if (isLauncherAppWindow() && !params.has('launcher')) {
    params.set('launcher', '1');
  }
  const path = window.location.pathname || '/';
  return `${window.location.origin}${path}?${params.toString()}`;
}

export function openMultiChartsWindow(): Window | null {
  if (popupRef && !popupRef.closed) {
    popupRef.focus();
    registerMultiChartsDetachedWindow();
    return popupRef;
  }

  if (isDetachedHeartbeatFresh()) {
    const existing = reopenDetachedWindow();
    if (existing) {
      existing.focus();
      registerMultiChartsDetachedWindow();
      startPolling();
      return existing;
    }
    unregisterMultiChartsDetachedWindow();
  }

  registerMultiChartsDetachedWindow();
  popupRef = reopenDetachedWindow();
  if (popupRef) {
    startPolling();
  } else {
    unregisterMultiChartsDetachedWindow();
  }
  return popupRef;
}

export function focusMultiChartsWindow(): void {
  if (popupRef && !popupRef.closed) {
    popupRef.focus();
    return;
  }

  if (!isDetachedHeartbeatFresh()) return;

  const existing = reopenDetachedWindow();
  if (existing) {
    existing.focus();
    return;
  }

  unregisterMultiChartsDetachedWindow();
}

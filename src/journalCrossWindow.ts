/** Сигнал окну журнала перейти в полный режим без перезагрузки (PIN остаётся). */
export const JOURNAL_ENTER_APP_MESSAGE = 'journal:enter-app' as const;
export const JOURNAL_ENTER_APP_EVENT = 'journal:enter-app';
export const JOURNAL_BROADCAST_CHANNEL = 'trader-journal-main';

export function postEnterAppToJournalWindow(target: Window): boolean {
  try {
    target.postMessage({ type: JOURNAL_ENTER_APP_MESSAGE }, window.location.origin);
    return true;
  } catch {
    return false;
  }
}

export function broadcastEnterAppRequest(): void {
  try {
    const channel = new BroadcastChannel(JOURNAL_BROADCAST_CHANNEL);
    channel.postMessage({ type: JOURNAL_ENTER_APP_MESSAGE });
    channel.close();
  } catch {
    /* BroadcastChannel unavailable */
  }
}

export function dispatchEnterAppLocally(): void {
  window.dispatchEvent(new CustomEvent(JOURNAL_ENTER_APP_EVENT));
}

export function subscribeEnterAppRequest(onEnter: () => void): () => void {
  const onMessage = (event: MessageEvent) => {
    if (event.origin !== window.location.origin) return;
    if (event.data?.type !== JOURNAL_ENTER_APP_MESSAGE) return;
    onEnter();
  };
  const onEnterApp = () => onEnter();

  let channel: BroadcastChannel | null = null;
  try {
    channel = new BroadcastChannel(JOURNAL_BROADCAST_CHANNEL);
    channel.onmessage = (event) => {
      if (event.data?.type === JOURNAL_ENTER_APP_MESSAGE) onEnter();
    };
  } catch {
    /* ignore */
  }

  window.addEventListener('message', onMessage);
  window.addEventListener(JOURNAL_ENTER_APP_EVENT, onEnterApp);

  return () => {
    window.removeEventListener('message', onMessage);
    window.removeEventListener(JOURNAL_ENTER_APP_EVENT, onEnterApp);
    channel?.close();
  };
}

export function signalOpenFullJournal(): void {
  if (window.opener && !window.opener.closed) {
    postEnterAppToJournalWindow(window.opener);
    try {
      window.opener.focus();
    } catch {
      /* ignore */
    }
  }
  broadcastEnterAppRequest();
}

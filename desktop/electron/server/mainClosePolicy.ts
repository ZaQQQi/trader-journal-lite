export type CloseBehaviorMode = 'ask' | 'tray' | 'quit';

export function resolveCloseBehaviorAction(mode: CloseBehaviorMode): 'dialog' | 'tray' | 'quit' {
  if (mode === 'tray') return 'tray';
  if (mode === 'quit') return 'quit';
  return 'dialog';
}

export function safeWindowTitle(windowLike: { isDestroyed: () => boolean; getTitle: () => string }): string {
  try {
    return windowLike.isDestroyed() ? '' : windowLike.getTitle();
  } catch {
    return '';
  }
}

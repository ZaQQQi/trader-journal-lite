export type SingleInstanceOutcome =
  | { action: 'continue' }
  | { action: 'exit'; exitCode: 0; event: 'second-instance-exit' };

export function resolveSingleInstanceOutcome(lockAcquired: boolean): SingleInstanceOutcome {
  return lockAcquired
    ? { action: 'continue' }
    : { action: 'exit', exitCode: 0, event: 'second-instance-exit' };
}

export function shouldReadWindowState(isDestroyed: boolean): boolean {
  return !isDestroyed;
}

/** Lite: observation engine removed — no-op stubs for desktop main bundle. */
export function resetObservationTickGate(): void {}

export function startObservationWorkerLoop(): () => void {
  return () => {};
}

export function stopObservationWorkerLoop(): void {}
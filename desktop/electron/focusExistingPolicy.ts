/**
 * Tray / second-instance focus: reload only when there is no live main window.
 * Reloading an existing window clears the in-memory profile session → PIN gate
 * and races preference flushes (Gold mosaic looked “reset” after unlock).
 */
export function shouldReloadAppOnFocusExisting(mainWindowAlive: boolean): boolean {
  return !mainWindowAlive;
}

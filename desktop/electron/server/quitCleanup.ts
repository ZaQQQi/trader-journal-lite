export interface QuitWindow {
  isDestroyed(): boolean;
  readonly webContents: {
    isDestroyed(): boolean;
    executeJavaScript(code: string, userGesture?: boolean): Promise<unknown>;
  };
}

function isDestroyedObjectError(error: unknown): boolean {
  return error instanceof Error && /object has been destroyed/i.test(error.message);
}

export async function flushRendererPreferencesForQuit(
  win: QuitWindow | null,
  timeoutMs = 2_500,
): Promise<void> {
  if (!win) return;
  try {
    if (win.isDestroyed()) return;
    const contents = win.webContents;
    if (contents.isDestroyed()) return;
    await Promise.race([
      contents.executeJavaScript(
        `(async()=>{try{if(typeof window.__tjFlushPreferences==='function')await window.__tjFlushPreferences();}catch(e){}})()`,
        true,
      ),
      new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  } catch (error) {
    if (!isDestroyedObjectError(error)) throw error;
  }
}

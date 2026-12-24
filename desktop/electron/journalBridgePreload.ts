import { contextBridge, ipcRenderer } from 'electron';
import type { TradesWidgetSnapshot, TradesWidgetState } from '../../src/tradesWidgetProtocol.ts';

type HyperScanState = {
  supported: boolean;
  saved: boolean;
  emailMasked?: string;
  autofill: boolean;
  formDetected: boolean;
};

type StateChangedPayload = Omit<HyperScanState, never>;

contextBridge.exposeInMainWorld('traderJournalDesktop', {
  tradesWidget: Object.freeze({
    open: () => ipcRenderer.send('trades-widget:open'),
    close: () => ipcRenderer.send('trades-widget:close'),
    focusJournal: () => ipcRenderer.send('trades-widget:focus-journal'),
    refresh: () => ipcRenderer.send('trades-widget:refresh'),
    setAlwaysOnTop: (value: boolean) => ipcRenderer.send('trades-widget:always-on-top', value),
    setCollapsed: (value: boolean) => ipcRenderer.send('trades-widget:collapsed', value),
    startIconDrag: () => ipcRenderer.send('trades-widget:start-icon-drag'),
    moveIcon: () => ipcRenderer.send('trades-widget:move-icon'),
    endIconDrag: () => ipcRenderer.send('trades-widget:end-icon-drag'),
    setAutoOpen: (value: boolean) => ipcRenderer.send('trades-widget:auto-open', value),
    setUnlocked: (value: boolean) => ipcRenderer.send('trades-widget:unlocked', value),
    publish: (snapshot: TradesWidgetSnapshot) => ipcRenderer.send('trades-widget:snapshot', snapshot),
    getState: (): Promise<TradesWidgetState> => ipcRenderer.invoke('trades-widget:state'),
    onState: (callback: (state: TradesWidgetState) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, state: TradesWidgetState) => callback(state);
      ipcRenderer.on('trades-widget:state-changed', listener);
      return () => ipcRenderer.removeListener('trades-widget:state-changed', listener);
    },
    onRefresh: (callback: () => void) => {
      const listener = () => callback();
      ipcRenderer.on('trades-widget:refresh-requested', listener);
      return () => ipcRenderer.removeListener('trades-widget:refresh-requested', listener);
    },
  }),
  hyperscan: Object.freeze({
    getState: (): Promise<HyperScanState> => ipcRenderer.invoke('hyperscan:state'),
    onStateChanged: (callback: (state: StateChangedPayload) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: StateChangedPayload) => {
        callback(payload);
      };
      ipcRenderer.on('hyperscan:state-changed', listener);
      return () => {
        ipcRenderer.removeListener('hyperscan:state-changed', listener);
      };
    },
    fill: (): Promise<{ ok: boolean }> => ipcRenderer.invoke('hyperscan:fill'),
    forget: (): Promise<{ ok: boolean }> => ipcRenderer.invoke('hyperscan:forget'),
    setAutofill: (enabled: boolean): Promise<{ ok: boolean }> =>
      ipcRenderer.invoke('hyperscan:set-autofill', enabled),
    openWindow: (): Promise<{ ok: boolean }> => ipcRenderer.invoke('hyperscan:open-window'),
  }),
});
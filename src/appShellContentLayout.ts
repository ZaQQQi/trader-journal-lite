/** Views that fill the shell height (internal scroll) instead of app-main-scroll overflow. */
export type AppShellFillHeightView = 'multiCharts' | 'liquidateFun' | 'analysis';

export function isAppShellFillHeightView(view: string): view is AppShellFillHeightView {
  return view === 'multiCharts' || view === 'liquidateFun' || view === 'analysis';
}

export function appMainScrollClassName(view: string): string {
  const base = 'min-h-0 min-w-0 flex-1';
  return isAppShellFillHeightView(view)
    ? `${base} flex flex-col overflow-hidden`
    : `${base} overflow-y-auto`;
}

export function appContentPaneClassName(view: string): string {
  const base = 'app-content-pane mx-auto w-full';
  if (view === 'liquidateFun') {
    return `${base} flex max-w-none min-h-0 flex-1 flex-col p-0`;
  }
  if (view === 'multiCharts') {
    return `${base} flex max-w-none min-h-0 flex-1 flex-col px-2 py-2 sm:px-3`;
  }
  if (view === 'analysis') {
    return `${base} flex max-w-none min-h-0 flex-1 flex-col px-2 py-2 sm:px-3`;
  }
  return `${base} max-w-[2400px] px-4 py-5 sm:px-5 sm:py-6 lg:px-6`;
}
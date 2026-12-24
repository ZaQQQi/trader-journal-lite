import { Component, type ErrorInfo, type ReactNode } from 'react';
import { hideAppSplash } from '@/splashScreen';

type Props = {
  children: ReactNode;
};

type State = {
  error: Error | null;
};

/**
 * Root boundary: any uncaught render error after login (or on the gate) must
 * show a visible recovery screen — never a blank/black window.
 */
export class AppErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[AppErrorBoundary]', error, info.componentStack);
    hideAppSplash();
  }

  private handleReload = (): void => {
    this.setState({ error: null });
    try {
      window.location.reload();
    } catch {
      /* ignore */
    }
  };

  render(): ReactNode {
    if (!this.state.error) return this.props.children;

    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-ink-950 px-6 py-16 text-center text-ink-100">
        <p className="text-lg font-medium text-ink-100">Не удалось открыть журнал</p>
        <p className="max-w-md text-sm text-ink-400">
          Произошла ошибка после входа. Данные на диске не удалялись — перезагрузите окно или
          восстановите профиль из backup.
        </p>
        <p className="max-w-lg break-words font-mono text-xs text-ink-500">
          {this.state.error.message || String(this.state.error)}
        </p>
        <button
          type="button"
          onClick={this.handleReload}
          className="fluent-focus rounded-lg border border-ink-700 bg-ink-900 px-4 py-2 text-sm text-ink-100 hover:border-accent/40"
        >
          Перезагрузить
        </button>
      </div>
    );
  }
}

import { Component, type ErrorInfo, type ReactNode } from 'react';

const CHUNK_RELOAD_KEY = 'tj-view-chunk-reload';

function isChunkLoadError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return /Failed to fetch dynamically imported module|Loading chunk [\w-]+ failed|Importing a module script failed|error loading dynamically imported module/i.test(
    msg,
  );
}

type Props = {
  label?: string;
  children: ReactNode;
};

type State = {
  error: Error | null;
};

/**
 * Catches render/load failures of a lazy section so the shell stays alive.
 * Chunk-load errors trigger a single automatic full reload.
 */
export class ViewErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ViewErrorBoundary]', this.props.label ?? 'view', error, info.componentStack);
    if (!isChunkLoadError(error)) return;
    try {
      if (sessionStorage.getItem(CHUNK_RELOAD_KEY) === '1') return;
      sessionStorage.setItem(CHUNK_RELOAD_KEY, '1');
      window.location.reload();
    } catch {
      /* ignore storage failures */
    }
  }

  componentDidMount(): void {
    try {
      // Successful mount of a view after a chunk reload — allow future auto-reloads.
      sessionStorage.removeItem(CHUNK_RELOAD_KEY);
    } catch {
      /* ignore */
    }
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
      <div className="flex min-h-[12rem] flex-col items-center justify-center gap-3 px-4 py-16 text-center">
        <p className="text-sm text-ink-200">Раздел не загрузился</p>
        {this.props.label ? <p className="app-hint-sm">{this.props.label}</p> : null}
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

/** Test helper */
export function isChunkLoadErrorForTests(error: unknown): boolean {
  return isChunkLoadError(error);
}

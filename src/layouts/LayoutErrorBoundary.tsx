import { Component, type ErrorInfo, type ReactNode } from 'react';

type Props = {
  children: ReactNode;
  fallback: ReactNode;
  title: string;
  hint: string;
  resetKey?: string;
};

type State = {
  error: Error | null;
};

/**
 * Catches a layout render failure and rolls the section back to classic
 * without taking down the whole shell.
 */
export class LayoutErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[LayoutErrorBoundary]', error, info.componentStack);
  }

  componentDidUpdate(prevProps: Props): void {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <div data-testid="layout-error-fallback" className="space-y-3">
        <div
          className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-ink-100"
          role="alert"
        >
          <p className="font-medium">{this.props.title}</p>
          <p className="mt-0.5 text-xs text-ink-400">{this.props.hint}</p>
        </div>
        {this.props.fallback}
      </div>
    );
  }
}

// A screen that throws while drawing shows its error here instead of blanking the whole window; the
// error (with where it happened) goes to app.log. React only offers this as a class.
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ErrorState } from './states.tsx';

type State = { readonly error: Error | null };

export class ScreenBoundary extends Component<{ readonly children: ReactNode }, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // biome-ignore lint/suspicious/noConsole: the main process writes the window's errors to app.log
    console.error(`Screen crashed: ${error.stack ?? error.message}\n${info.componentStack ?? ''}`);
  }

  override render(): ReactNode {
    const { error } = this.state;
    if (!error) {
      return this.props.children;
    }
    return (
      <div className="p-10">
        <ErrorState
          title="This screen ran into a problem"
          onRetry={() => this.setState({ error: null })}
        >
          {error.message}
        </ErrorState>
      </div>
    );
  }
}

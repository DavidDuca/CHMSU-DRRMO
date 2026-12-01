import { Component, ErrorInfo, ReactNode } from 'react';
import { Button } from './Button';

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('UI error:', error, info.componentStack); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex min-h-screen items-center justify-center bg-brand-dark p-6">
        <div className="glass-strong max-w-md p-8 text-center" role="alert">
          <h1 className="text-xl font-bold text-ink">Something went wrong</h1>
          <p className="mt-2 text-sm text-ink-muted">The page hit an unexpected error. Reloading usually fixes it.</p>
          <Button className="mt-5" onClick={() => window.location.reload()}>Reload page</Button>
        </div>
      </div>
    );
  }
}

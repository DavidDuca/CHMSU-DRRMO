import { ReactNode } from 'react';
import { AlertTriangle, Inbox, Loader2, RefreshCw } from 'lucide-react';
import { Button } from './Button';
import { ApiClientError } from '../services/api';
import { cn } from '../utils/cn';

export function Spinner({ label = 'Loading…', className }: { label?: string; className?: string }) {
  return (
    <div role="status" className={cn('flex items-center justify-center gap-2 py-10 text-sm text-ink-muted', className)}>
      <Loader2 className="h-5 w-5 animate-spin text-brand" aria-hidden />
      <span>{label}</span>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-xl bg-ink/10', className)} aria-hidden />;
}

export function EmptyState({ title, description, icon, action }: { title: string; description?: string; icon?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">{icon ?? <Inbox className="h-6 w-6" aria-hidden />}</div>
      <h3 className="text-base font-semibold text-ink">{title}</h3>
      {description && <p className="max-w-sm text-sm text-ink-muted">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry, title = 'Something went wrong' }: { error: unknown; onRetry?: () => void; title?: string }) {
  const message = error instanceof ApiClientError ? error.message : (error as Error)?.message || 'Please try again.';
  return (
    <div role="alert" className="flex flex-col items-center gap-2 px-6 py-10 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600"><AlertTriangle className="h-6 w-6" aria-hidden /></div>
      <h3 className="text-base font-semibold text-ink">{title}</h3>
      <p className="max-w-sm text-sm text-ink-muted">{message}</p>
      {onRetry && <Button variant="secondary" size="sm" onClick={onRetry} className="mt-2"><RefreshCw className="h-3.5 w-3.5" aria-hidden /> Try again</Button>}
    </div>
  );
}

export function Alert({ kind = 'info', title, children, className }: { kind?: 'info' | 'warning' | 'error' | 'success'; title?: string; children: ReactNode; className?: string }) {
  const styles = {
    info: 'border-accent-blue/30 bg-blue-50/90 text-blue-950',
    warning: 'border-accent-orange/40 bg-orange-50/95 text-orange-950',
    error: 'border-red-300 bg-red-50/95 text-red-900',
    success: 'border-brand/30 bg-brand-soft text-brand-dark',
  }[kind];
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={cn('rounded-2xl border px-4 py-3 text-sm', styles, className)}>
      {title && <p className="mb-0.5 font-semibold">{title}</p>}
      <div className="leading-relaxed">{children}</div>
    </div>
  );
}

/** Renders loading / error / empty / content in one place so every list has all four states. */
export function QueryBoundary({ isLoading, isError, error, refetch, isEmpty, empty, children, loadingLabel }: {
  isLoading: boolean; isError: boolean; error: unknown; refetch?: () => void; isEmpty?: boolean; empty?: ReactNode; children: ReactNode; loadingLabel?: string;
}) {
  if (isLoading) return <Spinner label={loadingLabel} />;
  if (isError) return <ErrorState error={error} onRetry={refetch} />;
  if (isEmpty) return <>{empty}</>;
  return <>{children}</>;
}

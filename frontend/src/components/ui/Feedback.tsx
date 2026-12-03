import { AlertTriangle, Inbox, Loader2, RefreshCw } from 'lucide-react';
import { ReactNode } from 'react';
import type { ApiErrorShape } from '../../types';
import { cx } from '../../utils/format';

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cx('h-4 w-4 animate-spin', className)} aria-label="Loading" />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('skeleton', className)} />;
}

export function PageLoader({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-4" role="status" aria-label="Loading content">
      <Skeleton className="h-8 w-56" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24" />)}</div>
      {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="h-14" />)}
    </div>
  );
}

export function EmptyState({ title, message, action, icon }: { title: string; message?: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-surface-2 text-faint">{icon ?? <Inbox className="h-5 w-5" />}</div>
      <p className="text-sm font-semibold">{title}</p>
      {message && <p className="mt-1 max-w-sm text-xs text-muted">{message}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: ApiErrorShape | { message: string }; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-bad/10 text-bad"><AlertTriangle className="h-5 w-5" /></div>
      <p className="text-sm font-semibold">We couldn’t load this</p>
      <p className="mt-1 max-w-sm text-xs text-muted">{error.message}</p>
      {onRetry && <button className="btn btn-secondary btn-sm mt-4" onClick={onRetry}><RefreshCw className="h-3.5 w-3.5" />Try again</button>}
    </div>
  );
}

export function InlineError({ message }: { message?: string | null }) {
  if (!message) return null;
  return <p role="alert" className="mt-1 text-xs text-bad">{message}</p>;
}

export function Banner({ tone = 'info', children, className }: { tone?: 'info' | 'warn' | 'bad' | 'ok'; children: ReactNode; className?: string }) {
  const map = { info: 'border-brand/30 bg-brand-soft text-brand-ink', warn: 'border-warn/30 bg-warn/10 text-ink', bad: 'border-bad/30 bg-bad/10 text-ink', ok: 'border-ok/30 bg-ok/10 text-ink' };
  return <div role={tone === 'bad' ? 'alert' : undefined} className={cx('rounded-lg border px-3 py-2 text-xs leading-relaxed', map[tone], className)}>{children}</div>;
}

import { ReactNode } from 'react';
import { cn } from '../utils/cn';

export function Card({ children, className, strong }: { children: ReactNode; className?: string; strong?: boolean }) {
  return <section className={cn(strong ? 'glass-strong' : 'glass', 'p-4 sm:p-5', className)}>{children}</section>;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white drop-shadow-sm sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 max-w-2xl text-sm text-white/85">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1">
      <h2 className="min-w-0 break-words text-base font-semibold text-ink">{children}</h2>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

const TONES = {
  green: 'bg-brand-soft text-brand',
  blue: 'bg-blue-50 text-accent-blue',
  orange: 'bg-orange-50 text-accent-orange',
  red: 'bg-red-50 text-red-600',
  slate: 'bg-slate-100 text-slate-600',
};

export function StatCard({ label, value, icon, tone = 'green', hint }: { label: string; value: number | string; icon: ReactNode; tone?: keyof typeof TONES; hint?: string }) {
  return (
    <div className="glass flex items-center gap-3 p-4">
      <div className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl', TONES[tone])}>{icon}</div>
      <div className="min-w-0">
        <p className="text-2xl font-bold leading-none text-ink">{value}</p>
        <p className="mt-1 text-xs font-medium leading-snug text-ink-muted">{label}</p>
        {hint && <p className="text-[11px] leading-snug text-ink-muted/80">{hint}</p>}
      </div>
    </div>
  );
}

export function DefList({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map((i) => (
        <div key={i.label} className="min-w-0">
          <dt className="text-xs font-medium uppercase tracking-wide text-ink-muted">{i.label}</dt>
          <dd className="mt-0.5 break-words text-sm font-medium text-ink">{i.value ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Badges shown in a page header sit on the campus photo, so they get a readable glass backing. */
export function BadgeRow({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-white/85 p-2 shadow-sm backdrop-blur">{children}</div>;
}

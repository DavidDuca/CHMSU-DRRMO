import { ArrowUpCircle, CheckCircle2, Clock, FileCheck2, FileSearch, FileText, HelpCircle, Lock, MessageSquare, ShieldAlert, XCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import type { TimelineItem } from '../types/api';
import { formatDateTime } from '../utils/format';
import { SEVERITY_LABEL, STATUS_LABEL } from '../utils/constants';
import { cn } from '../utils/cn';

const EVENTS: Record<string, { label: string; Icon: typeof Clock; tone: string }> = {
  submitted: { label: 'Report submitted', Icon: FileText, tone: 'bg-slate-100 text-slate-600' },
  under_review: { label: 'Placed under review', Icon: FileSearch, tone: 'bg-blue-50 text-accent-blue' },
  info_requested: { label: 'More information requested', Icon: HelpCircle, tone: 'bg-amber-100 text-amber-800' },
  info_provided: { label: 'Information provided', Icon: MessageSquare, tone: 'bg-blue-50 text-accent-blue' },
  verified: { label: 'Verified as a valid hazard', Icon: FileCheck2, tone: 'bg-brand-soft text-brand' },
  rejected: { label: 'Rejected', Icon: XCircle, tone: 'bg-red-50 text-red-600' },
  published: { label: 'Published to the campus feed', Icon: ArrowUpCircle, tone: 'bg-brand-soft text-brand' },
  withdrawn: { label: 'Withdrawn from the campus feed', Icon: XCircle, tone: 'bg-slate-100 text-slate-600' },
  in_progress: { label: 'Response in progress', Icon: Clock, tone: 'bg-orange-50 text-accent-orange' },
  resolved: { label: 'Resolved', Icon: CheckCircle2, tone: 'bg-emerald-100 text-emerald-700' },
  closed: { label: 'Closed', Icon: Lock, tone: 'bg-slate-200 text-slate-700' },
};

export function describe(item: TimelineItem): { title: string; Icon: typeof Clock; tone: string } {
  if (item.type === 'severity') {
    const to = SEVERITY_LABEL[item.severity!];
    return {
      title: item.previousSeverity ? `Severity changed from ${SEVERITY_LABEL[item.previousSeverity]} to ${to}` : `Severity set to ${to}`,
      Icon: ShieldAlert,
      tone: 'bg-orange-50 text-sev-high',
    };
  }
  const e = EVENTS[item.event ?? item.status ?? ''];
  if (e) return { title: e.label, Icon: e.Icon, tone: e.tone };
  return { title: `Status: ${STATUS_LABEL[item.status!] ?? item.status}`, Icon: Clock, tone: 'bg-slate-100 text-slate-600' };
}

export function Timeline({ items, empty }: { items: TimelineItem[]; empty?: ReactNode }) {
  if (items.length === 0) return <>{empty ?? <p className="text-sm text-ink-muted">No activity yet.</p>}</>;
  return (
    <ol className="relative space-y-5" aria-label="Report history">
      {items.map((item, i) => {
        const { title, Icon, tone } = describe(item);
        return (
          <li key={`${item.at}-${i}`} className="relative flex gap-3">
            {i < items.length - 1 && <span className="absolute left-[19px] top-10 h-[calc(100%-1rem)] w-px bg-ink/10" aria-hidden />}
            <span className={cn('z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full ring-4 ring-white/70', tone)}><Icon className="h-4 w-4" aria-hidden /></span>
            <div className="min-w-0 flex-1 pt-1">
              <p className="text-sm font-semibold text-ink">{title}</p>
              <p className="text-xs text-ink-muted">{formatDateTime(item.at)}{item.by?.name ? ` · ${item.by.name}` : ''}</p>
              {item.remarks && item.remarks.trim().toLowerCase() !== title.toLowerCase() && <p className="mt-1.5 whitespace-pre-wrap rounded-xl bg-white/70 px-3 py-2 text-sm text-ink ring-1 ring-black/5">{item.remarks}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

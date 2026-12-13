import { AlertOctagon, AlertTriangle, ArrowUpCircle, CheckCircle2, CircleDot, Clock, FileCheck2, FileClock, FileSearch, Info, Lock, ShieldAlert, XCircle } from 'lucide-react';
import { cn } from '../utils/cn';
import { REPORT_STATUSES, ReportStatus, SEVERITY_LABEL, STATUS_LABEL, Severity } from '../utils/constants';
import type { PublicationStatus, ReviewOutcome, VerificationStatus } from '../types/api';

const chip = 'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset';

/** Severity is always colored AND labeled (and icon-shaped), never color alone. */
const SEV: Record<Severity, { cls: string; Icon: typeof Info }> = {
  low: { cls: 'bg-sev-low/10 text-sev-low ring-sev-low/30', Icon: Info },
  moderate: { cls: 'bg-sev-moderate/15 text-yellow-800 ring-sev-moderate/40', Icon: AlertTriangle },
  high: { cls: 'bg-sev-high/10 text-sev-high ring-sev-high/30', Icon: ShieldAlert },
  critical: { cls: 'bg-sev-critical/10 text-sev-critical ring-sev-critical/35', Icon: AlertOctagon },
};

export function SeverityBadge({ severity, className }: { severity: Severity | null | undefined; className?: string }) {
  if (!severity) return <span className={cn(chip, 'bg-ink/5 text-ink-muted ring-ink/10', className)}><CircleDot className="h-3 w-3" aria-hidden />Unrated</span>;
  const { cls, Icon } = SEV[severity];
  return <span className={cn(chip, cls, className)}><Icon className="h-3 w-3" aria-hidden />{SEVERITY_LABEL[severity]}</span>;
}

const STATUS: Record<ReportStatus, { cls: string; Icon: typeof Info }> = {
  submitted: { cls: 'bg-ink/5 text-ink ring-ink/15', Icon: FileClock },
  under_review: { cls: 'bg-accent-blue/10 text-accent-blue ring-accent-blue/30', Icon: FileSearch },
  verified: { cls: 'bg-brand/10 text-brand-dark ring-brand/30', Icon: FileCheck2 },
  in_progress: { cls: 'bg-accent-orange/15 text-orange-800 ring-accent-orange/40', Icon: Clock },
  resolved: { cls: 'bg-emerald-100 text-emerald-800 ring-emerald-300', Icon: CheckCircle2 },
  closed: { cls: 'bg-slate-200 text-slate-700 ring-slate-300', Icon: Lock },
};

export function StatusBadge({ status, outcome, className }: { status: ReportStatus; outcome?: ReviewOutcome; className?: string }) {
  // A rejected report is stored as Closed; show it as "Rejected" so it is never mistaken for a normally closed one
  if (status === 'closed' && outcome === 'rejected') return <span className={cn(chip, 'bg-red-50 text-red-700 ring-red-200', className)}><XCircle className="h-3 w-3" aria-hidden />Rejected</span>;
  const { cls, Icon } = STATUS[status];
  return <span className={cn(chip, cls, className)}><Icon className="h-3 w-3" aria-hidden />{STATUS_LABEL[status]}</span>;
}
export const statusOptions = REPORT_STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }));

export function OutcomeBadge({ outcome }: { outcome: ReviewOutcome }) {
  if (outcome === 'info_requested') return <span className={cn(chip, 'bg-amber-100 text-amber-900 ring-amber-300')}><Info className="h-3 w-3" aria-hidden />Info requested</span>;
  return null;
}

export function PublicationBadge({ status }: { status: PublicationStatus }) {
  if (status === 'published') return <span className={cn(chip, 'bg-brand/10 text-brand-dark ring-brand/30')}><ArrowUpCircle className="h-3 w-3" aria-hidden />Published</span>;
  if (status === 'withdrawn') return <span className={cn(chip, 'bg-slate-100 text-slate-600 ring-slate-300')}>Withdrawn</span>;
  return <span className={cn(chip, 'bg-ink/5 text-ink-muted ring-ink/10')}>Unpublished</span>;
}

import { USER_STATUS_LABEL, UserStatusKey } from '../utils/userStatus';

const USER_STATUS_STYLE: Record<UserStatusKey, string> = {
  pending: 'bg-amber-100 text-amber-900 ring-amber-300',
  declined: 'bg-red-50 text-red-700 ring-red-200',
  active: 'bg-emerald-100 text-emerald-800 ring-emerald-300',
  suspended: 'bg-orange-100 text-orange-900 ring-orange-300',
  deactivated: 'bg-slate-200 text-slate-700 ring-slate-300',
  deleted: 'bg-slate-800 text-white ring-slate-800',
};
export function UserStatusBadge({ status }: { status: UserStatusKey }) {
  return <span className={cn(chip, USER_STATUS_STYLE[status])}>{USER_STATUS_LABEL[status]}</span>;
}

export function VerificationBadge({ status }: { status: VerificationStatus }) {
  if (status === 'verified') return <span className={cn(chip, 'bg-emerald-100 text-emerald-800 ring-emerald-300')}><CheckCircle2 className="h-3 w-3" aria-hidden />Verified</span>;
  if (status === 'rejected') return <span className={cn(chip, 'bg-red-50 text-red-700 ring-red-200')}><XCircle className="h-3 w-3" aria-hidden />Rejected</span>;
  return <span className={cn(chip, 'bg-amber-100 text-amber-900 ring-amber-300')}><Clock className="h-3 w-3" aria-hidden />Pending</span>;
}

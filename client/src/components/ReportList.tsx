import { Link, useNavigate } from 'react-router-dom';
import { CalendarClock, MapPin, MessageCircleQuestion, Tag } from 'lucide-react';
import { OutcomeBadge, SeverityBadge, StatusBadge } from './Badges';
import type { OwnerReport, PublicHazard, StaffReport } from '../types/api';
import { formatDateTime, locationText, timeAgo } from '../utils/format';
import { cn } from '../utils/cn';
import type { Severity } from '../utils/constants';

const SEV_BORDER: Record<Severity | 'none', string> = { low: 'border-l-sev-low', moderate: 'border-l-sev-moderate', high: 'border-l-sev-high', critical: 'border-l-sev-critical', none: 'border-l-ink/20' };

/** Student's own report card (My Reports + dashboard). */
export function OwnerReportCard({ report }: { report: OwnerReport }) {
  return (
    <Link to={`/student/reports/${report.id}`} className={cn('glass block min-w-0 border-l-4 p-4 transition hover:-translate-y-0.5 hover:bg-white/95', SEV_BORDER[report.severity ?? 'none'])}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-mono text-xs text-ink-muted">{report.referenceNumber}</p>
          <h3 className="mt-0.5 break-words text-base font-semibold text-ink">{report.title}</h3>
        </div>
        <div className="flex flex-wrap gap-1.5"><SeverityBadge severity={report.severity} /><StatusBadge status={report.status} outcome={report.reviewOutcome} /></div>
      </div>
      <div className="mt-3 grid min-w-0 gap-1.5 text-xs text-ink-muted sm:grid-cols-2">
        <span className="flex items-center gap-1.5"><Tag className="h-3.5 w-3.5 shrink-0" aria-hidden />{report.category?.name ?? 'Uncategorized'}</span>
        <span className="flex min-w-0 items-start gap-1.5"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /><span className="min-w-0 break-words [overflow-wrap:anywhere]">{locationText(report)}</span></span>
        <span className="flex items-center gap-1.5"><CalendarClock className="h-3.5 w-3.5 shrink-0" aria-hidden />Submitted {formatDateTime(report.submittedAt)}</span>
        <span className="flex items-center gap-1.5"><CalendarClock className="h-3.5 w-3.5 shrink-0" aria-hidden />Updated {timeAgo(report.updatedAt)}</span>
      </div>
      {report.reviewOutcome === 'info_requested' && (
        <p className="mt-3 flex items-center gap-1.5 rounded-xl bg-amber-100 px-3 py-2 text-xs font-medium text-amber-900"><MessageCircleQuestion className="h-4 w-4" aria-hidden />DRRMO needs more information from you.</p>
      )}
    </Link>
  );
}

/** Read-only published hazard card (Campus Hazards feed). */
export function HazardCard({ hazard }: { hazard: PublicHazard }) {
  return (
    <Link to={`/student/hazards/${hazard.id}`} className={cn('glass block border-l-4 p-4 transition hover:-translate-y-0.5 hover:bg-white/95', SEV_BORDER[hazard.severity ?? 'none'])}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="min-w-0 break-words text-base font-semibold text-ink">{hazard.title}</h3>
        <div className="flex flex-wrap gap-1.5"><SeverityBadge severity={hazard.severity} /><StatusBadge status={hazard.status} /></div>
      </div>
      <p className="mt-2 line-clamp-2 text-sm text-ink-muted">{hazard.description}</p>
      <div className="mt-3 grid gap-1.5 text-xs text-ink-muted sm:grid-cols-2">
        <span className="flex items-center gap-1.5"><Tag className="h-3.5 w-3.5 shrink-0" aria-hidden />{hazard.category?.name ?? 'Uncategorized'}</span>
        <span className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden /><span className="truncate">{locationText(hazard)}</span></span>
        <span className="flex items-center gap-1.5"><CalendarClock className="h-3.5 w-3.5 shrink-0" aria-hidden />Verified {formatDateTime(hazard.verifiedAt)}</span>
      </div>
      {hazard.safetyAdvisory && <p className="mt-3 line-clamp-2 rounded-xl border-l-4 border-accent-orange bg-orange-50 px-3 py-2 text-xs text-orange-950"><strong>Advisory: </strong>{hazard.safetyAdvisory}</p>}
    </Link>
  );
}

/** DRRMO list: a table on wide screens and cards on small ones. */
export function StaffReportList({ reports }: { reports: StaffReport[] }) {
  const nav = useNavigate();
  return (
    <>
      <div className="glass hidden overflow-hidden md:block">
        <table className="w-full text-left text-sm">
          <thead className="bg-ink/5 text-xs uppercase tracking-wide text-ink-muted">
            <tr>{['Reference', 'Hazard', 'Location', 'Severity', 'Status', 'Submitted', 'Updated'].map((h) => <th key={h} scope="col" className="px-4 py-3 font-semibold">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-ink/10">
            {reports.map((r) => (
              <tr key={r.id} onClick={() => nav(`/admin/reports/${r.id}`)} className="cursor-pointer align-top transition hover:bg-brand-soft/60">
                <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-ink-muted">{r.referenceNumber}</td>
                <td className="max-w-xs px-4 py-3">
                  <Link to={`/admin/reports/${r.id}`} onClick={(e) => e.stopPropagation()} className="font-semibold text-ink hover:text-brand hover:underline">{r.title}</Link>
                  <p className="truncate text-xs text-ink-muted">{r.category?.name} · {r.reporter?.fullName ?? 'Unknown reporter'}</p>
                </td>
                <td className="max-w-[14rem] px-4 py-3 text-xs text-ink-muted">{locationText(r)}</td>
                <td className="px-4 py-3"><SeverityBadge severity={r.severity} /></td>
                <td className="px-4 py-3"><div className="flex flex-col items-start gap-1"><StatusBadge status={r.status} outcome={r.reviewOutcome} /><OutcomeBadge outcome={r.reviewOutcome} /></div></td>
                <td className="whitespace-nowrap px-4 py-3 text-xs text-ink-muted">{formatDateTime(r.submittedAt)}</td>
                <td className="whitespace-nowrap px-4 py-3 text-xs text-ink-muted">{timeAgo(r.updatedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="space-y-3 md:hidden">
        {reports.map((r) => (
          <li key={r.id}>
            <Link to={`/admin/reports/${r.id}`} className={cn('glass block border-l-4 p-4', SEV_BORDER[r.severity ?? 'none'])}>
              <p className="font-mono text-xs text-ink-muted">{r.referenceNumber}</p>
              <h3 className="font-semibold text-ink">{r.title}</h3>
              <p className="mt-0.5 text-xs text-ink-muted">{r.reporter?.fullName} · {locationText(r)}</p>
              <div className="mt-2 flex flex-wrap gap-1.5"><SeverityBadge severity={r.severity} /><StatusBadge status={r.status} outcome={r.reviewOutcome} /><OutcomeBadge outcome={r.reviewOutcome} /></div>
              <p className="mt-2 text-xs text-ink-muted">Submitted {formatDateTime(r.submittedAt)}</p>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, ClipboardList, FileCheck2, FilePlus2, FileSearch, FileText, Globe2, Lock, Wrench } from 'lucide-react';
import { Card, PageHeader, SectionTitle, StatCard } from '../../components/Cards';
import { EmptyState, QueryBoundary } from '../../components/Feedback';
import { OwnerReportCard } from '../../components/ReportList';
import { SeverityBadge } from '../../components/Badges';
import { reportApi } from '../../services/endpoints';
import { useAuth } from '../../context/AuthContext';
import { SEVERITIES } from '../../utils/constants';

export default function StudentDashboardPage() {
  const { user } = useAuth();
  const q = useQuery({ queryKey: ['student-dashboard'], queryFn: reportApi.dashboard });
  const d = q.data;

  return (
    <>
      <PageHeader title={`Welcome, ${user?.fullName.split(' ')[0] ?? ''}`} subtitle="Your reports and the latest verified hazards on campus."
        actions={<Link to="/student/submit" className="btn btn-accent"><FilePlus2 className="h-4 w-4" aria-hidden /> Report a hazard</Link>} />

      <QueryBoundary isLoading={q.isLoading} isError={q.isError} error={q.error} refetch={() => void q.refetch()}>
        {d && (
          <div className="space-y-6">
            <section aria-label="Your report statistics" className="grid min-w-0 grid-cols-2 gap-3 md:grid-cols-4">
              <StatCard label="Total submitted" value={d.counts.total} icon={<ClipboardList className="h-5 w-5" />} tone="green" />
              <StatCard label="Submitted" value={d.counts.submitted} icon={<FileText className="h-5 w-5" />} tone="slate" />
              <StatCard label="Under review" value={d.counts.under_review} icon={<FileSearch className="h-5 w-5" />} tone="blue" />
              <StatCard label="Verified" value={d.counts.verified} icon={<FileCheck2 className="h-5 w-5" />} tone="green" />
              <StatCard label="In progress" value={d.counts.in_progress} icon={<Wrench className="h-5 w-5" />} tone="orange" />
              <StatCard label="Resolved" value={d.counts.resolved} icon={<CheckCircle2 className="h-5 w-5" />} tone="green" />
              <StatCard label="Closed" value={d.counts.closed} icon={<Lock className="h-5 w-5" />} tone="slate" />
            </section>

            <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
              <Card className="min-w-0">
                <SectionTitle action={<Link to="/student/reports" className="text-sm font-medium text-brand hover:underline">View all</Link>}>Recent reports</SectionTitle>
                {d.recentReports.length === 0 ? (
                  <EmptyState title="You have not reported anything yet" description="Spotted a broken light, a leak, or an unsafe area? Report it so DRRMO can act." action={<Link to="/student/submit" className="btn btn-primary">Submit your first report</Link>} />
                ) : (
                  <div className="min-w-0 space-y-3">{d.recentReports.map((r) => <OwnerReportCard key={r.id} report={r} />)}</div>
                )}
              </Card>

              <Card className="min-w-0">
                <SectionTitle action={<Link to="/student/hazards" className="text-sm font-medium text-brand hover:underline">Open feed</Link>}>Campus hazard summary</SectionTitle>
                <div className="flex items-center gap-3 rounded-2xl bg-brand-soft p-4">
                  <Globe2 className="h-8 w-8 shrink-0 text-brand" aria-hidden />
                  <div className="min-w-0"><p className="text-3xl font-bold leading-none text-ink">{d.campusHazards.activeTotal}</p><p className="mt-1 break-words text-xs leading-snug text-ink-muted">verified active hazard{d.campusHazards.activeTotal === 1 ? '' : 's'} on campus</p></div>
                </div>
                <ul className="mt-4 space-y-2">
                  {[...SEVERITIES].reverse().map((s) => (
                    <li key={s} className="flex min-w-0 items-center justify-between gap-2 rounded-xl bg-white/70 px-3 py-2"><SeverityBadge severity={s} /><span className="shrink-0 text-sm font-semibold text-ink">{d.campusHazards.bySeverity[s]}</span></li>
                  ))}
                </ul>
                <p className="mt-3 text-xs text-ink-muted">Only hazards verified and published by DRRMO are counted.</p>
              </Card>
            </div>
          </div>
        )}
      </QueryBoundary>
    </>
  );
}

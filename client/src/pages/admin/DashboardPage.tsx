import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FileSearch } from 'lucide-react';
import { PageHeader } from '../../components/Cards';
import { QueryBoundary } from '../../components/Feedback';
import { AnalyticsCharts, AnalyticsStats } from '../../components/AnalyticsView';
import { EmailModeWarning } from '../../components/EmailModeWarning';
import { analyticsApi } from '../../services/endpoints';
import { useAuth } from '../../context/AuthContext';

export default function AdminDashboardPage() {
  const { user } = useAuth();
  const q = useQuery({ queryKey: ['analytics', 'overview', 'dashboard'], queryFn: () => analyticsApi.overview({ months: '12' }) });
  const pending = (q.data?.summary.submitted ?? 0) + (q.data?.summary.underReview ?? 0);
  return (
    <>
      <PageHeader title="DRRMO dashboard" subtitle={`Live figures from all reports. Signed in as ${user?.fullName}.`}
        actions={pending > 0 ? <Link to="/admin/pending" className="btn btn-accent"><FileSearch className="h-4 w-4" aria-hidden /> {pending} awaiting verification</Link> : undefined} />
      <EmailModeWarning />
      <QueryBoundary isLoading={q.isLoading} isError={q.isError} error={q.error} refetch={() => void q.refetch()}>
        {q.data && <div className="space-y-5"><AnalyticsStats data={q.data} /><AnalyticsCharts data={q.data} /></div>}
      </QueryBoundary>
    </>
  );
}

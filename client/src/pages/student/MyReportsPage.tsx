import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ClipboardList, FilePlus2 } from 'lucide-react';
import { PageHeader } from '../../components/Cards';
import { ReportFilters, FILTER_KEYS } from '../../components/ReportFilters';
import { OwnerReportCard } from '../../components/ReportList';
import { EmptyState, QueryBoundary } from '../../components/Feedback';
import { Pagination } from '../../components/Pagination';
import { useFilterParams } from '../../hooks/useFilterParams';
import { reportApi } from '../../services/endpoints';

export default function MyReportsPage() {
  const { filters, page, set, setPage, reset, activeCount } = useFilterParams(FILTER_KEYS.student);
  const params = { ...filters, page: String(page), limit: '10' };
  const q = useQuery({ queryKey: ['my-reports', params], queryFn: () => reportApi.mine(params), placeholderData: (p) => p });

  return (
    <>
      <PageHeader title="My reports" subtitle="Track every hazard you have reported." actions={<Link to="/student/submit" className="btn btn-accent"><FilePlus2 className="h-4 w-4" aria-hidden /> New report</Link>} />
      <div className="space-y-4">
        <ReportFilters variant="student" filters={filters} onChange={set} onReset={reset} activeCount={activeCount} />
        <QueryBoundary isLoading={q.isLoading} isError={q.isError} error={q.error} refetch={() => void q.refetch()} isEmpty={q.data?.items.length === 0}
          empty={<div className="glass"><EmptyState icon={<ClipboardList className="h-6 w-6" />} title={activeCount ? 'No reports match these filters' : 'No reports yet'} description={activeCount ? 'Try removing a filter or searching for something else.' : 'Your submitted reports will appear here.'} action={!activeCount ? <Link to="/student/submit" className="btn btn-primary">Submit a report</Link> : undefined} /></div>}>
          <div className="space-y-3">{q.data?.items.map((r) => <OwnerReportCard key={r.id} report={r} />)}</div>
          {q.data && <Pagination meta={q.data.meta} onPage={setPage} />}
        </QueryBoundary>
      </div>
    </>
  );
}

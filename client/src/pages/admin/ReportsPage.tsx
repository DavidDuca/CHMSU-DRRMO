import { useQuery } from '@tanstack/react-query';
import { FolderOpen } from 'lucide-react';
import { PageHeader } from '../../components/Cards';
import { ReportFilters, FILTER_KEYS } from '../../components/ReportFilters';
import { StaffReportList } from '../../components/ReportList';
import { EmptyState, QueryBoundary } from '../../components/Feedback';
import { Pagination } from '../../components/Pagination';
import { useFilterParams } from '../../hooks/useFilterParams';
import { staffApi } from '../../services/endpoints';

type View = '' | 'pending' | 'active' | 'in_progress' | 'resolved';
interface Props { view?: View; title: string; subtitle: string; emptyText: string }

/** One list page for All / Pending / Active / In Progress / Resolved: the route picks the preset view. */
export default function ReportsPage({ view = '', title, subtitle, emptyText }: Props) {
  const { filters, page, set, setPage, reset, activeCount } = useFilterParams(FILTER_KEYS.staff);
  const params = { ...filters, ...(view ? { view } : {}), page: String(page), limit: '10' };
  const q = useQuery({ queryKey: ['staff-reports', view, params], queryFn: () => staffApi.list(params), placeholderData: (p) => p });

  return (
    <>
      <PageHeader title={title} subtitle={subtitle} />
      <div className="space-y-4">
        <ReportFilters variant="staff" filters={filters} onChange={set} onReset={reset} activeCount={activeCount} hideStatus={view === 'in_progress'} />
        <QueryBoundary isLoading={q.isLoading} isError={q.isError} error={q.error} refetch={() => void q.refetch()} isEmpty={q.data?.items.length === 0}
          empty={<div className="glass"><EmptyState icon={<FolderOpen className="h-6 w-6" />} title={activeCount ? 'No reports match these filters' : 'Nothing here'} description={activeCount ? 'Try removing a filter.' : emptyText} /></div>}>
          <StaffReportList reports={q.data?.items ?? []} />
          {q.data && <Pagination meta={q.data.meta} onPage={setPage} />}
        </QueryBoundary>
      </div>
    </>
  );
}

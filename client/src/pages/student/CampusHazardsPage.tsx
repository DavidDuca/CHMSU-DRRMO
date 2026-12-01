import { useQuery } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { PageHeader } from '../../components/Cards';
import { ReportFilters, FILTER_KEYS } from '../../components/ReportFilters';
import { HazardCard } from '../../components/ReportList';
import { EmptyState, QueryBoundary } from '../../components/Feedback';
import { Pagination } from '../../components/Pagination';
import { useFilterParams } from '../../hooks/useFilterParams';
import { hazardApi } from '../../services/endpoints';

export default function CampusHazardsPage() {
  const { filters, page, set, setPage, reset, activeCount } = useFilterParams(FILTER_KEYS.public);
  const params = { ...filters, page: String(page), limit: '10' };
  const q = useQuery({ queryKey: ['hazards', params], queryFn: () => hazardApi.list(params), placeholderData: (p) => p });

  return (
    <>
      <PageHeader title="Campus hazards" subtitle="Hazards verified and published by DRRMO, including reports from other students. This list is read-only." />
      <div className="space-y-4">
        <ReportFilters variant="public" filters={filters} onChange={set} onReset={reset} activeCount={activeCount} />
        <QueryBoundary isLoading={q.isLoading} isError={q.isError} error={q.error} refetch={() => void q.refetch()} isEmpty={q.data?.items.length === 0}
          empty={<div className="glass"><EmptyState icon={<ShieldCheck className="h-6 w-6" />} title={activeCount ? 'No hazards match these filters' : 'No active hazards right now'} description={activeCount ? 'Try removing a filter.' : 'When DRRMO verifies and publishes a hazard, it will appear here and you will get an email alert.'} /></div>}>
          <div className="space-y-3">{q.data?.items.map((h) => <HazardCard key={h.id} hazard={h} />)}</div>
          {q.data && <Pagination meta={q.data.meta} onPage={setPage} />}
        </QueryBoundary>
      </div>
    </>
  );
}

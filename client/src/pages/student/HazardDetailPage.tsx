import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { BadgeRow, Card, DefList, PageHeader, SectionTitle } from '../../components/Cards';
import { QueryBoundary } from '../../components/Feedback';
import { SeverityBadge, StatusBadge } from '../../components/Badges';
import { hazardApi } from '../../services/endpoints';
import { formatDateTime } from '../../utils/format';

export default function HazardDetailPage() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: ['hazard', id], queryFn: () => hazardApi.detail(id) });
  const h = q.data?.report;
  return (
    <>
      <Link to="/student/hazards" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-white/90 hover:text-white"><ArrowLeft className="h-4 w-4" aria-hidden /> Back to campus hazards</Link>
      <QueryBoundary isLoading={q.isLoading} isError={q.isError} error={q.error} refetch={() => void q.refetch()}>
        {h && (
          <div className="space-y-5">
            <PageHeader title={h.title} subtitle={`Reference ${h.referenceNumber}`} actions={<BadgeRow><SeverityBadge severity={h.severity} /><StatusBadge status={h.status} /></BadgeRow>} />
            {h.safetyAdvisory && (
              <div className="rounded-glass border-l-8 border-accent-orange bg-orange-50/95 p-5 shadow-glass" role="note">
                <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-orange-900"><ShieldAlert className="h-5 w-5" aria-hidden /> Safety advisory</h2>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-orange-950">{h.safetyAdvisory}</p>
              </div>
            )}
            <Card strong>
              <SectionTitle>Hazard details</SectionTitle>
              <DefList items={[
                { label: 'Category', value: h.category?.name },
                { label: 'Building', value: h.building?.name },
                { label: 'Floor', value: h.floor?.name },
                { label: 'Room', value: h.room?.name },
                { label: 'Verified', value: formatDateTime(h.verifiedAt) },
                { label: 'Last updated', value: formatDateTime(h.updatedAt) },
              ]} />
              <h3 className="mb-1 mt-5 text-xs font-medium uppercase tracking-wide text-ink-muted">Description</h3>
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink">{h.description}</p>
            </Card>
          </div>
        )}
      </QueryBoundary>
    </>
  );
}

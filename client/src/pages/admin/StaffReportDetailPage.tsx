import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { BadgeRow, Card, DefList, PageHeader, SectionTitle } from '../../components/Cards';
import { QueryBoundary } from '../../components/Feedback';
import { OutcomeBadge, PublicationBadge, SeverityBadge, StatusBadge } from '../../components/Badges';
import { PhotoGallery } from '../../components/PhotoGallery';
import { Timeline } from '../../components/Timeline';
import { ReportActions } from './ReportActions';
import { staffApi } from '../../services/endpoints';
import { formatDateTime, locationText } from '../../utils/format';
import type { Photo } from '../../types/api';

export default function StaffReportDetailPage() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: ['staff-report', id], queryFn: () => staffApi.detail(id) });
  const d = q.data;
  const r = d?.report;

  return (
    <>
      <Link to="/admin/reports" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-white/90 hover:text-white"><ArrowLeft className="h-4 w-4" aria-hidden /> Back to all reports</Link>
      <QueryBoundary isLoading={q.isLoading} isError={q.isError} error={q.error} refetch={() => void q.refetch()}>
        {d && r && (
          <div className="space-y-5">
            <PageHeader title={r.title} subtitle={`Reference ${r.referenceNumber}`}
              actions={<BadgeRow><SeverityBadge severity={r.severity} /><StatusBadge status={r.status} outcome={r.reviewOutcome} /><OutcomeBadge outcome={r.reviewOutcome} /><PublicationBadge status={r.publicationStatus} /></BadgeRow>} />

            <div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
              <div className="min-w-0 space-y-5">
                <Card strong>
                  <SectionTitle>Report details</SectionTitle>
                  <DefList items={[
                    { label: 'Category', value: r.category?.name },
                    { label: 'Location', value: locationText(r) },
                    { label: 'Reporter', value: r.reporter ? <span>{r.reporter.fullName}<br /><span className="text-xs font-normal text-ink-muted">{r.reporter.email}{r.reporter.studentId ? ` · ${r.reporter.studentId}` : ''}</span></span> : 'Unknown' },
                    { label: 'Submitted (server time)', value: formatDateTime(r.submittedAt) },
                    { label: 'Submitted (reporter device)', value: r.clientTimestamp ? `${formatDateTime(r.clientTimestamp)}${r.clientTimezone ? ` · ${r.clientTimezone}` : ''}` : '—' },
                    { label: 'Last updated', value: formatDateTime(r.updatedAt) },
                    { label: 'Responsible unit', value: r.responsibleUnit?.name ?? 'Not assigned' },
                    { label: 'Assigned personnel', value: r.assignedPersonnel ?? '—' },
                    { label: 'Verified', value: formatDateTime(r.verifiedAt) },
                    { label: 'Published', value: formatDateTime(r.publishedAt) },
                    { label: 'Resolved', value: formatDateTime(r.resolvedAt) },
                    { label: 'Closed', value: formatDateTime(r.closedAt) },
                  ]} />
                  <h3 className="mb-1 mt-5 text-xs font-medium uppercase tracking-wide text-ink-muted">Description</h3>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink">{r.description}</p>
                  {r.reviewReason && <div className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-950"><strong>{r.reviewOutcome === 'rejected' ? 'Rejection reason: ' : 'Information requested: '}</strong>{r.reviewReason}</div>}
                  {r.safetyAdvisory && <div className="mt-4 rounded-xl border-l-4 border-accent-orange bg-orange-50 px-4 py-3 text-sm text-orange-950"><strong>Safety advisory: </strong>{r.safetyAdvisory}</div>}
                  {r.internalNotes && <div className="mt-4 rounded-xl bg-slate-100 px-4 py-3 text-sm text-ink"><strong>Internal notes: </strong><span className="whitespace-pre-wrap">{r.internalNotes}</span></div>}
                </Card>

                <Card strong><SectionTitle>Photo evidence</SectionTitle><PhotoGallery photos={r.photos} purged={r.photosPurged} /></Card>

                <Card strong>
                  <SectionTitle>Response actions</SectionTitle>
                  {d.responseActions.length === 0 ? <p className="text-sm text-ink-muted">No response actions recorded yet.</p> : (
                    <ul className="space-y-4">
                      {d.responseActions.map((a) => {
                        const evidence: Photo[] = a.evidence.map((e, i) => ({ id: `${a.id}-${i}`, url: e.url, kind: 'response', uploadedAt: a.createdAt }));
                        return (
                          <li key={a.id} className="rounded-2xl bg-white/70 p-4 ring-1 ring-black/5">
                            <p className="text-xs text-ink-muted">{formatDateTime(a.responseDate)} · {a.recordedBy?.name ?? 'DRRMO'}{a.responsibleUnit ? ` · ${a.responsibleUnit.name}` : ''}{a.assignedPersonnel ? ` · ${a.assignedPersonnel}` : ''}</p>
                            <p className="mt-1 text-sm font-medium text-ink">{a.description}</p>
                            {a.actionsTaken && <p className="mt-1 whitespace-pre-wrap text-sm text-ink-muted"><strong className="text-ink">Actions taken: </strong>{a.actionsTaken}</p>}
                            {a.internalNotes && <p className="mt-1 whitespace-pre-wrap text-sm text-ink-muted"><strong className="text-ink">Internal: </strong>{a.internalNotes}</p>}
                            {evidence.length > 0 && <div className="mt-3"><PhotoGallery photos={evidence} /></div>}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </Card>

                <Card strong><SectionTitle>Status and severity history</SectionTitle><Timeline items={d.timeline} /></Card>
              </div>

              <aside className="lg:sticky lg:top-6 lg:self-start" aria-label="Report actions">
                <Card strong><SectionTitle>Actions</SectionTitle><ReportActions detail={d} /></Card>
              </aside>
            </div>
          </div>
        )}
      </QueryBoundary>
    </>
  );
}

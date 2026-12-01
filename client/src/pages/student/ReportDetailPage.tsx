import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, MessageCircleQuestion } from 'lucide-react';
import { BadgeRow, Card, DefList, PageHeader, SectionTitle } from '../../components/Cards';
import { Alert, QueryBoundary } from '../../components/Feedback';
import { OutcomeBadge, PublicationBadge, SeverityBadge, StatusBadge } from '../../components/Badges';
import { PhotoGallery } from '../../components/PhotoGallery';
import { Timeline } from '../../components/Timeline';
import { ImageUploader } from '../../components/ImageUploader';
import { TextArea } from '../../components/Form';
import { Button } from '../../components/Button';
import { useUploadConfig } from '../../hooks/useLookups';
import { useToast } from '../../context/ToastContext';
import { reportApi } from '../../services/endpoints';
import { toApiError } from '../../services/api';
import { formatDateTime, locationText } from '../../utils/format';
import type { OwnerReport } from '../../types/api';

function InfoRequestForm({ report }: { report: OwnerReport }) {
  const qc = useQueryClient();
  const toast = useToast();
  const config = useUploadConfig();
  const [message, setMessage] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState(0);

  const m = useMutation({
    mutationFn: () => reportApi.answerInfo(report.id, message.trim(), photos, setProgress),
    onSuccess: (data) => { qc.setQueryData(['my-report', report.id], data); void qc.invalidateQueries({ queryKey: ['my-reports'] }); toast.success('Thanks! Your answer was sent to DRRMO.'); },
    onError: (e) => setError(toApiError(e).message),
  });

  return (
    <Card strong className="border-2 border-amber-300">
      <h2 className="flex items-center gap-2 text-base font-semibold text-amber-900"><MessageCircleQuestion className="h-5 w-5" aria-hidden /> DRRMO needs more information</h2>
      <blockquote className="mt-2 whitespace-pre-wrap rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-950">{report.reviewReason}</blockquote>
      <form className="mt-4 space-y-4" onSubmit={(e) => { e.preventDefault(); if (message.trim().length < 3) { setError('Please write your answer (at least 3 characters).'); return; } setError(''); m.mutate(); }} noValidate>
        <TextArea label="Your answer" required rows={4} value={message} onChange={(e) => setMessage(e.target.value)} disabled={m.isPending} error={error && message.trim().length < 3 ? error : undefined} />
        {config.data && <ImageUploader label="Additional photos (optional)" files={photos} onChange={setPhotos} disabled={m.isPending} rules={{ maxFiles: config.data.maxImages, maxSizeMb: config.data.maxImageSizeMb, allowedTypes: config.data.allowedTypes }} />}
        {m.isPending && <div role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded-full bg-ink/10"><div className="h-full bg-brand transition-all" style={{ width: `${progress}%` }} /></div>}
        {error && message.trim().length >= 3 && <Alert kind="error">{error}</Alert>}
        <Button type="submit" loading={m.isPending}>Send to DRRMO</Button>
      </form>
    </Card>
  );
}

export default function StudentReportDetailPage() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: ['my-report', id], queryFn: () => reportApi.detail(id) });
  const r = q.data?.report;

  return (
    <>
      <Link to="/student/reports" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-white/90 hover:text-white"><ArrowLeft className="h-4 w-4" aria-hidden /> Back to my reports</Link>
      <QueryBoundary isLoading={q.isLoading} isError={q.isError} error={q.error} refetch={() => void q.refetch()}>
        {r && q.data && (
          <div className="space-y-5">
            <PageHeader title={r.title} subtitle={`Reference ${r.referenceNumber}`} actions={<BadgeRow><SeverityBadge severity={r.severity} /><StatusBadge status={r.status} outcome={r.reviewOutcome} /><OutcomeBadge outcome={r.reviewOutcome} /></BadgeRow>} />

            {r.reviewOutcome === 'rejected' && <Alert kind="error" title="This report was not accepted"><span className="whitespace-pre-wrap">{r.reviewReason}</span></Alert>}
            {r.reviewOutcome === 'info_requested' && <InfoRequestForm report={r} />}

            <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
              <div className="space-y-5">
                <Card strong>
                  <SectionTitle>Report details</SectionTitle>
                  <DefList items={[
                    { label: 'Category', value: r.category?.name },
                    { label: 'Location', value: locationText(r) },
                    { label: 'Submitted', value: formatDateTime(r.submittedAt) },
                    { label: 'Last updated', value: formatDateTime(r.updatedAt) },
                    { label: 'Severity', value: <SeverityBadge severity={r.severity} /> },
                    { label: 'Campus feed', value: r.status === 'closed' && r.reviewOutcome === 'rejected' ? '—' : <PublicationBadge status={r.publicationStatus} /> },
                    ...(r.responsibleUnit ? [{ label: 'Responsible unit', value: r.responsibleUnit.name }] : []),
                    ...(r.verifiedAt ? [{ label: 'Verified', value: formatDateTime(r.verifiedAt) }] : []),
                    ...(r.resolvedAt ? [{ label: 'Resolved', value: formatDateTime(r.resolvedAt) }] : []),
                  ]} />
                  <h3 className="mb-1 mt-5 text-xs font-medium uppercase tracking-wide text-ink-muted">Description</h3>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink">{r.description}</p>
                </Card>
                <Card strong><SectionTitle>Photos</SectionTitle><PhotoGallery photos={r.photos} purged={r.photosPurged} /></Card>
              </div>
              <Card strong className="h-fit"><SectionTitle>Status history</SectionTitle><Timeline items={q.data.timeline} /></Card>
            </div>
          </div>
        )}
      </QueryBoundary>
    </>
  );
}

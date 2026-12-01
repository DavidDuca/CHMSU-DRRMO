import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Card, SectionTitle } from '../../../components/Cards';
import { QueryBoundary } from '../../../components/Feedback';
import { useToast } from '../../../context/ToastContext';
import { adminApi } from '../../../services/endpoints';
import { toApiError } from '../../../services/api';
import { cn } from '../../../utils/cn';

export default function AlertsSettings() {
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ['admin-settings'], queryFn: adminApi.settings });
  const m = useMutation({
    mutationFn: (v: boolean) => adminApi.updateSettings(v),
    onSuccess: (d) => { qc.setQueryData(['admin-settings'], d); toast.success('Alert settings saved.'); },
    onError: (e) => toast.error(toApiError(e).message),
  });
  const on = q.data?.escalationOnly ?? true;
  return (
    <Card>
      <SectionTitle>Campus alert rules</SectionTitle>
      <QueryBoundary isLoading={q.isLoading} isError={q.isError} error={q.error} refetch={() => void q.refetch()}>
        <div className="flex items-start justify-between gap-4 rounded-2xl bg-white/70 p-4 ring-1 ring-black/5">
          <div>
            <h3 className="text-sm font-semibold text-ink">Only email the campus when severity increases</h3>
            <p className="mt-1 text-sm text-ink-muted">When a published hazard changes severity, students are emailed only if it gets <em>worse</em>. Turn this off to also announce reductions. Publishing a new hazard and resolving one always send an alert, once each.</p>
          </div>
          <button type="button" role="switch" aria-checked={on} aria-label="Only email on severity escalation" disabled={m.isPending} onClick={() => m.mutate(!on)}
            className={cn('relative mt-1 h-6 w-11 shrink-0 rounded-full transition', on ? 'bg-brand' : 'bg-ink/25')}><span className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition', on ? 'left-[22px]' : 'left-0.5')} /></button>
        </div>
      </QueryBoundary>
    </Card>
  );
}
